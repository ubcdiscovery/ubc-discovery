import { Elysia, t } from "elysia";
import { presentUpload } from "../../presenters/storage";
import { CloudflareAdapter } from "elysia/adapter/cloudflare-worker";
import { and, desc, eq, exists, ilike, or, sql } from "drizzle-orm";
import { events, eventAuditLogs as audits, type Event } from "../../db/schema";
import { integerSetting, type ApiEnv } from "../../env";
import { ApiError } from "../../http/errors";
import { presentAdminEvent, eventImageKey, withHosts } from "../../presenters/events";
import { hostMatch, hostsForEvent } from "../../services/hosts";
import { createEventSchema, updateEventSchema } from "../../schemas/events";
import { uploadFileSize } from "../../schemas/upload-size";
import type { DbTransaction } from "../../db";
import type { AuditActor } from "../../http/auth";
import type { RequestServices, ServicesFactory } from "../../services";
import {
  createCanonicalEvent,
  addEventAudit,
  eventSnapshot,
  updateCanonicalEvent,
} from "../../services/event-administration";
import {
  adminEventPageResponse,
  adminEventResponse,
  eventAuditResponse,
  uploadResponse,
} from "../../schemas/responses";
import { adminTransaction } from "./common";
export function createAdminEventRoutes(env: ApiEnv, servicesFactory: ServicesFactory) {
  return new Elysia({
    name: "admin-events",
    adapter: CloudflareAdapter,
    prefix: "/admin/events",
  })
    .get(
      "",
      ({ request, query }) =>
        adminTransaction(env, request, servicesFactory, async (tx, _actor, services) => {
          const conditions = [];
          const term = (query.q ?? "").trim();
          if (term) {
            const pattern = `%${term}%`;
            conditions.push(
              or(
                ilike(events.title, pattern),
                ilike(events.description, pattern),
                ilike(events.locationName, pattern),
                exists(hostMatch(pattern)),
              ),
            );
          }
          if (query.status === "active") conditions.push(eq(events.isArchived, false));
          if (query.status === "archived") conditions.push(eq(events.isArchived, true));
          const rows = await tx
            .select()
            .from(events)
            .where(and(...conditions))
            .orderBy(desc(events.eventDate), desc(events.createdAt))
            .offset(query.skip ?? 0)
            .limit(query.limit ?? 25);
          const [total] = await tx
            .select({ value: sql<number>`count(*)`.mapWith(Number) })
            .from(events)
            .where(and(...conditions));
          return {
            events: (await withHosts(tx, rows)).map(([event, hosts]) =>
              presentAdminEvent(event, hosts, services.storage),
            ),
            total: total!.value,
          };
        }),
      {
        query: t.Object(
          {
            q: t.Optional(t.String()),
            skip: t.Optional(t.Numeric({ minimum: 0, multipleOf: 1 })),
            limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, multipleOf: 1 })),
            status: t.Optional(
              t.Union([t.Literal("all"), t.Literal("active"), t.Literal("archived")]),
            ),
          },
          { additionalProperties: true },
        ),
        response: adminEventPageResponse,
        detail: { tags: ["Admin Events"] },
      },
    )
    .get(
      "/:event_id/audit",
      ({ request, params }) =>
        adminTransaction(env, request, servicesFactory, async (tx) => {
          const [event] = await tx
            .select({ id: events.id })
            .from(events)
            .where(eq(events.id, params.event_id));
          if (!event) throw new ApiError(404, "Event not found");
          const rows = await tx
            .select()
            .from(audits)
            .where(eq(audits.eventId, event.id))
            .orderBy(audits.createdAt, audits.id);
          return {
            entries: rows.map((item) => ({
              id: item.id,
              event_id: item.eventId,
              actor_type: item.actorType,
              actor_id: item.actorId,
              action: item.action,
              before: item.before,
              after: item.after,
              created_at: item.createdAt.toISOString(),
            })),
          };
        }),
      { response: eventAuditResponse, detail: { tags: ["Admin Events"] } },
    )
    .get(
      "/:event_id",
      ({ request, params }) =>
        adminTransaction(env, request, servicesFactory, async (tx, _actor, services) => {
          const [event] = await tx.select().from(events).where(eq(events.id, params.event_id));
          if (!event) throw new ApiError(404, "Event not found");
          return presentAdminEvent(event, await hostsForEvent(tx, event.id), services.storage);
        }),
      { response: adminEventResponse, detail: { tags: ["Admin Events"] } },
    )
    .post(
      "",
      ({ request, body }) =>
        adminTransaction(
          env,
          request,
          servicesFactory,
          async (tx, actor, services) => {
            const created = await createCanonicalEvent(tx, body, actor, services);
            return presentAdminEvent(created.event, created.hosts, services.storage);
          },
          true,
        ),
      { body: createEventSchema, response: adminEventResponse, detail: { tags: ["Admin Events"] } },
    )
    .put(
      "/:event_id",
      ({ request, params, body }) =>
        adminTransaction(env, request, servicesFactory, async (tx, actor, services) => {
          const [event] = await tx
            .select()
            .from(events)
            .where(eq(events.id, params.event_id))
            .for("update");
          if (!event) throw new ApiError(404, "Event not found");
          return presentAdminEvent(
            ...(await updateCanonicalEvent(tx, event, body, actor, services)),
            services.storage,
          );
        }),
      { body: updateEventSchema, response: adminEventResponse, detail: { tags: ["Admin Events"] } },
    )
    .post(
      "/:event_id/presigned-upload",
      ({ request, params }) =>
        adminTransaction(env, request, servicesFactory, async (tx, actor, services) => {
          const [event] = await tx.select().from(events).where(eq(events.id, params.event_id));
          if (!event) throw new ApiError(404, "Event not found");
          const maxBytes = integerSetting(env.EVENT_IMAGE_MAX_BYTES, 3 * 1024 * 1024);
          const fileSizeBytes = uploadFileSize(request, maxBytes, env.STORAGE_PROVIDER === "r2");
          const upload = await services.storage.generatePresignedUpload({
            fileKey: eventImageKey(event.id),
            contentType: "image/webp",
            maxFileSizeBytes: maxBytes,
            fileSizeBytes,
          });
          await addEventAudit(
            tx,
            event,
            actor,
            "image_upload",
            null,
            { event_picture_key: upload.file_key },
            services.now(),
          );
          return presentUpload(upload, maxBytes);
        }),
      { parse: "none", response: uploadResponse, detail: { tags: ["Admin Events"] } },
    )
    .post("/:event_id/archive", setArchived(true), {
      parse: "none",
      response: adminEventResponse,
      detail: { tags: ["Admin Events"] },
    })
    .post("/:event_id/restore", setArchived(false), {
      parse: "none",
      response: adminEventResponse,
      detail: { tags: ["Admin Events"] },
    })
    .delete(
      "/:event_id",
      ({ request, params }) =>
        adminTransaction(env, request, servicesFactory, async (tx, actor, services) => {
          const [event] = await tx
            .select()
            .from(events)
            .where(eq(events.id, params.event_id))
            .for("update");
          if (!event) throw new ApiError(404, "Event not found");
          if (!event.isArchived) await archive(tx, event, true, actor, services);
          return new Response(null, { status: 204 });
        }),
      { parse: "none", detail: { tags: ["Admin Events"] } },
    );

  /** Archive or restore, recording an audit entry when the state changes. */
  function setArchived(archived: boolean) {
    return ({ request, params }: { request: Request; params: { event_id: string } }) =>
      adminTransaction(env, request, servicesFactory, async (tx, actor, services) => {
        const [event] = await tx
          .select()
          .from(events)
          .where(eq(events.id, params.event_id))
          .for("update");
        if (!event) throw new ApiError(404, "Event not found");
        if (event.isArchived === archived)
          return presentAdminEvent(event, await hostsForEvent(tx, event.id), services.storage);
        const [saved, hosts] = await archive(tx, event, archived, actor, services);
        return presentAdminEvent(saved, hosts, services.storage);
      });
  }
}

async function archive(
  tx: DbTransaction,
  event: Event,
  archived: boolean,
  actor: AuditActor,
  services: RequestServices,
) {
  const hosts = await hostsForEvent(tx, event.id);
  const [saved] = await tx
    .update(events)
    .set({
      isArchived: archived,
      archivedAt: archived ? services.now() : null,
      archivedBy: archived ? actor.actorId : null,
    })
    .where(eq(events.id, event.id))
    .returning();
  await addEventAudit(
    tx,
    saved!,
    actor,
    archived ? "archive" : "restore",
    eventSnapshot(event, hosts),
    eventSnapshot(saved!, hosts),
    services.now(),
  );
  return [saved!, hosts] as const;
}
