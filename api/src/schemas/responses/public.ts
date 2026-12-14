import { t, type Static } from "elysia";
import { jsonObject, nullableTimestamp, timestamp } from "./common";

export const healthResponse = t.Object({ status: t.String(), app: t.String() });

// Hosts

export const hostSummaryResponse = t.Object({ handle: t.String(), name: t.String() });

export const hostProfileResponse = t.Object({
  ...hostSummaryResponse.properties,
  instagram_url: t.String(),
  upcoming_event_count: t.Number(),
  past_event_count: t.Number(),
});
export type HostProfileResponse = Static<typeof hostProfileResponse>;

export const hostListResponse = t.Object({
  hosts: t.Array(hostProfileResponse),
  total: t.Number(),
});

export const adminHostResponse = t.Object({
  ...hostProfileResponse.properties,
  display_name: t.Nullable(t.String()),
  profile_name: t.Nullable(t.String()),
  instagram_user_id: t.Nullable(t.String()),
  created_at: timestamp,
  updated_at: timestamp,
});
export type AdminHostResponse = Static<typeof adminHostResponse>;

export const adminHostListResponse = t.Object({
  hosts: t.Array(adminHostResponse),
  total: t.Number(),
});

// Events

export const eventResponse = t.Object({
  id: t.String(),
  title: t.String(),
  description: t.String(),
  source: t.String(),
  source_label: t.String(),
  source_url: t.Nullable(t.String()),
  /** Main host first; empty when the listing names none. */
  hosts: t.Array(hostSummaryResponse),
  event_picture_url: t.String(),
  vibes: t.Array(t.String()),
  location_name: t.String(),
  event_date: timestamp,
  event_end_date: nullableTimestamp,
  created_at: timestamp,
});
export type EventResponse = Static<typeof eventResponse>;

export const pastEventResponse = t.Object({
  ...eventResponse.properties,
  average_rating: t.Nullable(t.Number()),
  rating_count: t.Number(),
});
export type PastEventResponse = Static<typeof pastEventResponse>;

export const adminEventResponse = t.Object({
  ...eventResponse.properties,
  is_archived: t.Boolean(),
  archived_at: nullableTimestamp,
  archived_by: t.Nullable(t.String()),
});
export type AdminEventResponse = Static<typeof adminEventResponse>;

export const eventListResponse = t.Object({ events: t.Array(eventResponse) });
export const pastEventListResponse = t.Object({ events: t.Array(pastEventResponse) });
export const eventPageResponse = t.Object({ events: t.Array(eventResponse), total: t.Number() });
export const adminEventPageResponse = t.Object({
  events: t.Array(adminEventResponse),
  total: t.Number(),
});

export const eventAuditResponse = t.Object({
  entries: t.Array(
    t.Object({
      id: t.String(),
      event_id: t.String(),
      actor_type: t.Union([t.Literal("member"), t.Literal("api_key"), t.Literal("system")]),
      actor_id: t.String(),
      action: t.Union([
        t.Literal("create"),
        t.Literal("update"),
        t.Literal("image_upload"),
        t.Literal("archive"),
        t.Literal("restore"),
      ]),
      before: t.Nullable(jsonObject),
      after: t.Nullable(jsonObject),
      created_at: timestamp,
    }),
  ),
});

// Recommendations

export const similarEventsResponse = t.Object({
  event_id: t.String(),
  events: t.Array(eventResponse),
  scores: t.Array(t.Number()),
});

export const forYouResponse = t.Object({
  events: t.Array(eventResponse),
  scores: t.Array(t.Number()),
  source: t.Union([t.Literal("saved_events"), t.Literal("recent")]),
});

// Members

export const userResponse = t.Object({
  id: t.String(),
  email: t.String(),
  preferred_name: t.String(),
  major: t.Nullable(t.String()),
  academic_level: t.Nullable(t.String()),
  faculty_id: t.Nullable(t.String()),
  interests: t.Nullable(t.Array(t.String())),
  bio: t.Nullable(t.String()),
  profile_picture_url: t.Nullable(t.String()),
  is_admin: t.Boolean(),
  ubc_verified: t.Boolean(),
  created_at: timestamp,
});
export type UserResponse = Static<typeof userResponse>;

export const memberStatsResponse = t.Object({ member_since: timestamp });

export const uploadResponse = t.Object({
  upload_url: t.String(),
  fields: t.Record(t.String(), t.String()),
  file_key: t.String(),
  max_file_size_bytes: t.Number(),
  method: t.Optional(t.Union([t.Literal("POST"), t.Literal("PUT")])),
  headers: t.Optional(t.Record(t.String(), t.String())),
});
export type UploadResponse = Static<typeof uploadResponse>;

export const savedEventResponse = t.Object({ event_id: t.String(), saved_at: timestamp });

export const savedEventPageResponse = t.Object({
  saved_events: t.Array(t.Object({ saved_at: timestamp, event: eventResponse })),
  total: t.Number(),
});

export const eventRatingResponse = t.Object({
  id: t.String(),
  user_id: t.String(),
  user_name: t.String(),
  event_id: t.String(),
  stars: t.Number(),
  strong_vibes: t.Array(t.String()),
  note: t.Nullable(t.String()),
  created_at: timestamp,
});
export type EventRatingResponse = Static<typeof eventRatingResponse>;

export const eventRatingPageResponse = t.Object({
  ratings: t.Array(eventRatingResponse),
  total: t.Number(),
});
