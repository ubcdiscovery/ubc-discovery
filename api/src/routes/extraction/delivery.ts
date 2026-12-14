import { Elysia, t } from "elysia";
import { CloudflareAdapter } from "elysia/adapter/cloudflare-worker";
import { eq, inArray } from "drizzle-orm";
import { withDatabase } from "../../db";
import { eventListingCandidates as candidates } from "../../db/schema";
import { type ApiEnv } from "../../env";
import { requireApiCredential } from "../../http/auth";
import { ApiError } from "../../http/errors";
import { deliveriesSchema, deliverySchema, resultsSchema } from "../../schemas/candidates";
import { createServices, type ServicesFactory } from "../../services";
import { processAutoPublication } from "../../services/candidate-publication";
import { postgresErrorCode } from "../../services/event-administration";
import { captureTimedOut } from "../../services/extraction-queue";
import { SYSTEM_PROMPT, RESPONSE_SCHEMA } from "./contract";
import { candidateHostHandles } from "../../services/hosts";
import {
  settledStatus,
  uniqueDeliveries,
  lockedCandidate,
  extractionFields,
  parseExtractedDate,
  vancouverReference,
} from "./candidates";
import {
  evidenceResponse,
  extractionResultsResponse,
  terminalResponse,
  type EvidenceItemResponse,
  type ExtractionResultStatus,
} from "../../schemas/responses";

/** Evidence, result and terminal callbacks from the extraction Worker. */
export function createDeliveryRoutes(
  env: ApiEnv,
  servicesFactory: ServicesFactory = () => createServices(env),
) {
  return new Elysia({
    name: "queue-extraction-delivery",
    adapter: CloudflareAdapter,
    prefix: "/extraction",
  })
    .post(
      "/evidence",
      async ({ request, body }) => {
        uniqueDeliveries(body.candidates);
        const services = servicesFactory();
        return withDatabase(
          env,
          async (db) =>
            db.transaction(async (tx) => {
              await requireApiCredential(tx, request, "candidates:extract", services.now());
              const rows = await tx
                .select()
                .from(candidates)
                .where(
                  inArray(
                    candidates.id,
                    body.candidates.map((item) => item.candidate_id),
                  ),
                )
                .orderBy(candidates.createdAt, candidates.id);
              const byId = new Map(rows.map((item) => [item.id, item]));
              const items: EvidenceItemResponse[] = [];
              for (const delivery of body.candidates) {
                const candidate = byId.get(delivery.candidate_id);
                const { candidate_id, generation } = delivery;
                if (!candidate) {
                  items.push({ candidate_id, generation, state: "missing" });
                  continue;
                }
                const created_at = candidate.createdAt.toISOString();
                let state: Exclude<EvidenceItemResponse["state"], "missing" | "ready"> | "ready";
                if (candidate.processingGeneration !== generation) state = "stale";
                else if (candidate.processingCompletedAt || candidate.status !== "pending")
                  state = "completed";
                else if (candidate.processingError) state = "terminal";
                else if (candidate.extractedAt) state = "extracted";
                else if (
                  !candidate.captureReadyAt &&
                  !captureTimedOut(candidate, services.now(), env)
                )
                  state = "waiting";
                else state = "ready";
                if (state !== "ready") {
                  items.push({ candidate_id: candidate.id, generation, state, created_at });
                  continue;
                }
                const images = [];
                for (const key of candidate.imageKeys ?? [])
                  if (await services.storage.objectExists(key))
                    images.push({ url: await services.storage.generatePresignedDownloadUrl(key) });
                items.push({
                  candidate_id: candidate.id,
                  generation,
                  state,
                  created_at,
                  caption: candidate.description,
                  source_account: candidate.sourceAccount,
                  author_accounts: await candidateHostHandles(tx, candidate.id),
                  source_type: candidate.sourceType,
                  reference_timestamp: vancouverReference(
                    candidate.postedAt ?? candidate.createdAt,
                  ),
                  images,
                });
              }
              return {
                system_prompt: SYSTEM_PROMPT,
                schema: RESPONSE_SCHEMA,
                items,
              };
            }),
          { direct: true },
        );
      },
      {
        body: deliveriesSchema,
        response: evidenceResponse,
        detail: { tags: ["Queue Extraction"] },
      },
    )
    .post(
      "/results",
      async ({ request, body }) => {
        if (new Set(body.results.map((item) => item.candidate_id)).size !== body.results.length)
          throw new ApiError(422, "results must have unique candidate IDs");
        for (const item of body.results) {
          if (item.extraction && item.extraction.candidate_id !== item.candidate_id)
            throw new ApiError(422, "extraction candidate_id must match result candidate_id");
          if (item.extraction) {
            parseExtractedDate(item.extraction.event_date);
            parseExtractedDate(item.extraction.event_end_date);
          }
        }
        const services = servicesFactory();
        return withDatabase(
          env,
          async (db) => {
            const rows = await db.transaction(async (tx) => {
              await requireApiCredential(tx, request, "candidates:extract", services.now());
              return tx
                .select()
                .from(candidates)
                .where(
                  inArray(
                    candidates.id,
                    body.results.map((item) => item.candidate_id),
                  ),
                )
                .orderBy(candidates.createdAt, candidates.id)
                .for("update");
            });
            const byId = new Map(body.results.map((item) => [item.candidate_id, item]));
            const found = new Set(rows.map((item) => item.id));
            const outcomes: { candidate_id: string; status: ExtractionResultStatus }[] =
              body.results
                .filter((item) => !found.has(item.candidate_id))
                .map((item) => ({ candidate_id: item.candidate_id, status: "missing" as const }));
            for (const row of rows) {
              const item = byId.get(row.id)!;
              const status = await db.transaction(
                async (tx): Promise<ExtractionResultStatus | null> => {
                  const candidate = await lockedCandidate(tx, row.id);
                  if (!candidate) return "missing";
                  const settled = settledStatus(candidate, item.generation);
                  if (settled) return settled;
                  if (!candidate.extractedAt) {
                    if (!item.extraction)
                      throw new ApiError(409, `Extraction required for ${candidate.id}`);
                    if (
                      !candidate.captureReadyAt &&
                      !captureTimedOut(candidate, services.now(), env)
                    )
                      throw new ApiError(409, `Capture not ready for ${candidate.id}`);
                    await tx
                      .update(candidates)
                      .set(
                        extractionFields(
                          item.extraction,
                          body.model,
                          services.now(),
                          candidate.postedAt,
                        ),
                      )
                      .where(eq(candidates.id, candidate.id));
                  }
                  return null;
                },
              );
              if (status) {
                outcomes.push({ candidate_id: row.id, status });
                continue;
              }
              try {
                const publicationStatus = await db.transaction(
                  async (tx): Promise<ExtractionResultStatus> => {
                    const candidate = await lockedCandidate(tx, row.id);
                    if (!candidate) return "missing";
                    const settled = settledStatus(candidate, item.generation);
                    if (settled) return settled;
                    try {
                      await tx.transaction(async (savepoint) =>
                        processAutoPublication(savepoint, candidate, services),
                      );
                    } catch (error) {
                      if (
                        !(error instanceof ApiError && error.status === 422) &&
                        !postgresErrorCode(error)?.startsWith("23")
                      )
                        throw error;
                      console.warn(
                        JSON.stringify({
                          event: "auto_publication_withheld",
                          candidate_id: candidate.id,
                        }),
                      );
                    }
                    await tx
                      .update(candidates)
                      .set({ processingCompletedAt: services.now() })
                      .where(eq(candidates.id, candidate.id));
                    return "completed";
                  },
                );
                outcomes.push({ candidate_id: row.id, status: publicationStatus });
              } catch {
                console.warn(
                  JSON.stringify({ event: "queue_publication_retry", candidate_id: row.id }),
                );
                outcomes.push({ candidate_id: row.id, status: "retry" });
              }
            }
            return { results: outcomes };
          },
          { direct: true },
        );
      },
      {
        body: resultsSchema,
        response: extractionResultsResponse,
        detail: { tags: ["Queue Extraction"] },
      },
    )
    .post(
      "/terminal",
      async ({ request, body }) => {
        const services = servicesFactory();
        return withDatabase(
          env,
          async (db) =>
            db.transaction(async (tx) => {
              await requireApiCredential(tx, request, "candidates:extract", services.now());
              const candidate = await lockedCandidate(tx, body.candidate_id);
              if (
                candidate &&
                candidate.processingGeneration === body.generation &&
                !candidate.processingCompletedAt &&
                candidate.status === "pending"
              ) {
                await tx
                  .update(candidates)
                  .set({ processingError: body.error })
                  .where(eq(candidates.id, candidate.id));
              }
              return {
                candidate_id: body.candidate_id,
                status:
                  candidate && candidate.processingGeneration !== body.generation
                    ? ("stale" as const)
                    : ("terminal" as const),
              };
            }),
          { direct: true },
        );
      },
      {
        body: t.Object(
          { ...deliverySchema.properties, error: t.String({ minLength: 1, maxLength: 2000 }) },
          { additionalProperties: true },
        ),
        response: terminalResponse,
        detail: { tags: ["Queue Extraction"] },
      },
    );
}
