import { t, type Static } from "elysia";
import { jsonObject, timestamp } from "./common";
import { candidateResponse } from "./admin";
import { uploadResponse } from "./public";

// Candidate ingestion

export const ingestionResponse = t.Object({
  outcome: t.Union([t.Literal("created"), t.Literal("existing")]),
  receipt_id: t.String(),
  candidate: candidateResponse,
  /** One per image content type sent, in order; empty once the Candidate is extracted. */
  uploads: t.Array(uploadResponse),
});

export const captureReadyResponse = t.Object({
  candidate_id: t.String(),
  status: t.Union([t.Literal("completed"), t.Literal("ready")]),
  dispatched: t.Boolean(),
});

// Queue extraction

const deliveryFields = { candidate_id: t.String(), generation: t.Number() };

export const evidenceItemResponse = t.Union([
  t.Object({
    ...deliveryFields,
    state: t.Literal("ready"),
    created_at: timestamp,
    caption: t.String(),
    source_account: t.String(),
    /** The post's owner and collaborators. */
    author_accounts: t.Array(t.String()),
    source_type: t.String(),
    /** When the capture was posted, as Vancouver weekday, date and time. */
    reference_timestamp: t.String(),
    images: t.Array(t.Object({ url: t.String() })),
  }),
  t.Object({
    ...deliveryFields,
    state: t.Union([
      t.Literal("waiting"),
      t.Literal("extracted"),
      t.Literal("completed"),
      t.Literal("terminal"),
      t.Literal("stale"),
    ]),
    created_at: timestamp,
  }),
  t.Object({ ...deliveryFields, state: t.Literal("missing") }),
]);
export type EvidenceItemResponse = Static<typeof evidenceItemResponse>;

export const evidenceResponse = t.Object({
  system_prompt: t.String(),
  /** JSON Schema the extractor's output must match. */
  schema: jsonObject,
  items: t.Array(evidenceItemResponse),
});
export type EvidenceResponse = Static<typeof evidenceResponse>;

export const extractionResultStatus = t.Union([
  t.Literal("completed"),
  t.Literal("retry"),
  t.Literal("terminal"),
  t.Literal("missing"),
  t.Literal("stale"),
]);
export type ExtractionResultStatus = Static<typeof extractionResultStatus>;

export const extractionResultsResponse = t.Object({
  results: t.Array(t.Object({ candidate_id: t.String(), status: extractionResultStatus })),
});

export const terminalResponse = t.Object({
  candidate_id: t.String(),
  status: t.Union([t.Literal("stale"), t.Literal("terminal")]),
});

export const replayResponse = t.Object({ candidates: t.Array(t.Object(deliveryFields)) });
