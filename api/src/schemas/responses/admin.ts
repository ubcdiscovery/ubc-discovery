import { t, type Static } from "elysia";
import { jsonObject, nullableTimestamp, timestamp } from "./common";
import { hostSummaryResponse } from "./public";

// Admin API credentials

const credentialScope = t.Union([t.Literal("candidates:ingest"), t.Literal("candidates:extract")]);

export const credentialResponse = t.Object({
  id: t.String(),
  label: t.String(),
  scopes: t.Array(credentialScope),
  created_by_user_id: t.String(),
  created_by_name: t.String(),
  created_by_email: t.String(),
  created_at: timestamp,
  expires_at: nullableTimestamp,
  revoked_at: nullableTimestamp,
  last_used_at: nullableTimestamp,
  status: t.Union([t.Literal("active"), t.Literal("expired"), t.Literal("revoked")]),
});
export type CredentialResponse = Static<typeof credentialResponse>;

export const createdCredentialResponse = t.Object({
  ...credentialResponse.properties,
  /** Shown once: only its hash is stored. */
  raw_token: t.String(),
});

export const credentialListResponse = t.Object({ credentials: t.Array(credentialResponse) });

export const credentialAuditResponse = t.Object({
  entries: t.Array(
    t.Object({
      id: t.String(),
      credential_id: t.String(),
      actor_type: t.Union([t.Literal("member"), t.Literal("api_key")]),
      actor_id: t.String(),
      action: t.Union([t.Literal("create"), t.Literal("replace"), t.Literal("revoke")]),
      details: t.Nullable(jsonObject),
      created_at: timestamp,
    }),
  ),
});

// Candidates

const candidateStatus = t.Union([
  t.Literal("pending"),
  t.Literal("approved"),
  t.Literal("rejected"),
]);

export const candidateResponse = t.Object({
  id: t.String(),
  description: t.String(),
  source_account: t.String(),
  source_url: t.Nullable(t.String()),
  source_type: t.String(),
  external_source_id: t.String(),
  status: candidateStatus,
  created_at: timestamp,
  updated_at: timestamp,
});
export type CandidateResponse = Static<typeof candidateResponse>;

export const adminCandidateResponse = t.Object({
  ...candidateResponse.properties,
  image_urls: t.Array(t.String()),
  posted_at: nullableTimestamp,
  is_event: t.Nullable(t.Boolean()),
  title: t.Nullable(t.String()),
  location_name: t.Nullable(t.String()),
  event_date: nullableTimestamp,
  event_end_date: nullableTimestamp,
  hosts: t.Array(hostSummaryResponse),
  is_repost: t.Boolean(),
  vibes: t.Array(t.String()),
  source_label: t.Nullable(t.String()),
  /** The extractor's fields as it returned them, before any correction. */
  extracted_original: t.Union([jsonObject, t.Array(t.Unknown()), t.Null()]),
  extraction_model: t.Nullable(t.String()),
  extracted_at: nullableTimestamp,
  capture_ready_at: nullableTimestamp,
  processing_dispatched_at: nullableTimestamp,
  processing_completed_at: nullableTimestamp,
  processing_error: t.Nullable(t.String()),
});
export type AdminCandidateResponse = Static<typeof adminCandidateResponse>;

export const candidateDetailResponse = t.Object({
  ...adminCandidateResponse.properties,
  ingestion_audits: t.Array(
    t.Object({
      id: t.String(),
      source_type: t.String(),
      external_source_id: t.String(),
      outcome: t.Union([t.Literal("created"), t.Literal("existing")]),
      actor_type: t.Union([t.Literal("member"), t.Literal("api_key")]),
      actor_id: t.String(),
      credential_label: t.String(),
      received_at: timestamp,
    }),
  ),
  same_host_same_day_matches: t.Array(
    t.Object({
      kind: t.Union([t.Literal("candidate"), t.Literal("event")]),
      id: t.String(),
      title: t.String(),
      event_date: timestamp,
    }),
  ),
});
export type CandidateDetailResponse = Static<typeof candidateDetailResponse>;

export const candidatePageResponse = t.Object({
  candidates: t.Array(adminCandidateResponse),
  total: t.Number(),
});
