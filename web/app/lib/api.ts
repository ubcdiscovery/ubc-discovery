import { treaty } from "@elysiajs/eden";
import type {
  AdminEventResponse,
  AdminHostResponse,
  App,
  EventInput,
  EventRatingResponse,
  EventResponse,
  EventUpdate,
  HostProfileResponse,
  PastEventResponse,
  UploadResponse,
  UserResponse,
} from "ubc-discovery-api";

// Request and response types come from the API's route schemas.
export type ApiEvent = EventResponse;
export type ApiHost = ApiEvent["hosts"][number];
export type ApiHostProfile = HostProfileResponse;
export type AdminApiHost = AdminHostResponse;
export type AdminApiEvent = AdminEventResponse;
export type ApiPastEvent = PastEventResponse;
export type CreateEventInput = EventInput;
export type UpdateEventInput = EventUpdate;
export type PresignedUploadResponse = UploadResponse;
export type SavedEventListItem = { saved_at: string; event: ApiEvent };
export type HostEventWindow = "upcoming" | "past";
export type AdminEventStatus = "all" | "active" | "archived";
export type { EventRatingResponse, UserResponse };

// The API is served by the same Worker under /api.
export const API_BASE = import.meta.env.VITE_API_URL ?? "/api";

// keepDomain allows a relative base. parseDate: false keeps timestamps as the strings
// the types promise; Eden would otherwise turn date-like strings into Date objects.
const options = { keepDomain: true, parseDate: false } as const;
const client = treaty<App>(API_BASE, options);
/** Sends the session cookie, even when VITE_API_URL points at another origin. */
export const memberClient = treaty<App>(API_BASE, {
  ...options,
  fetch: { credentials: "include" },
});

export type OnboardingPayload = Parameters<typeof memberClient.users.onboarding.post>[0];
export type UpdateProfilePayload = Parameters<typeof memberClient.users.me.put>[0];

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type EdenResult = { data: unknown; error: { status: unknown; value: unknown } | null };

/** The response body, or an ApiError carrying the API's `detail`. */
export async function unwrap<Result extends EdenResult>(
  request: Promise<Result>,
): Promise<Exclude<Result["data"], null>> {
  const { data, error } = await request;
  if (error) {
    const status = typeof error.status === "number" ? error.status : 500;
    throw errorFromBody(status, error.value);
  }
  return data as Exclude<Result["data"], null>;
}

function errorFromBody(status: number, payload: unknown): ApiError {
  const body = isRecord(payload) ? payload : {};
  const detail = body.detail;
  const validationMessage = Array.isArray(detail)
    ? detail.find((item: unknown) => isRecord(item) && typeof item.msg === "string")?.msg
    : undefined;
  const detailObject = isRecord(detail) ? detail : {};
  const objectMessage = typeof detailObject.message === "string" ? detailObject.message : undefined;
  const message =
    validationMessage ??
    objectMessage ??
    (typeof detail === "string" ? detail : `API error ${status}`);
  const errorCode = isRecord(detail) ? detail.code : body.code;
  return new ApiError(status, message, typeof errorCode === "string" ? errorCode : undefined);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const id = encodeURIComponent;

export const api = {
  events: {
    list: (skip: number, limit: number) => unwrap(client.events.get({ query: { skip, limit } })),
    listPast: (skip = 0, limit = 100) => unwrap(client.events.past.get({ query: { skip, limit } })),
    get: (eventId: string) => unwrap(client.events({ event_id: id(eventId) }).get()),
    search: (q: string, limit = 10) => unwrap(client.events.search.get({ query: { q, limit } })),
  },
  hosts: {
    list: (q = "", skip = 0, limit = 50) => unwrap(client.hosts.get({ query: { q, skip, limit } })),
    get: (handle: string) => unwrap(client.hosts({ handle: id(handle) }).get()),
    events: (handle: string, when: HostEventWindow, skip = 0, limit = 50) =>
      unwrap(client.hosts({ handle: id(handle) }).events.get({ query: { when, skip, limit } })),
  },
  users: {
    me: () => unwrap(memberClient.users.me.get()),
    onboarding: (data: OnboardingPayload) => unwrap(memberClient.users.onboarding.post(data)),
    update: (data: UpdateProfilePayload) => unwrap(memberClient.users.me.put(data)),
    presignedUpload: (fileSizeBytes: number) =>
      unwrap(
        memberClient.users.me["presigned-upload"].get({
          query: { file_size_bytes: fileSizeBytes },
        }),
      ),
  },
  admin: {
    hosts: {
      list: (q = "", skip = 0, limit = 25) =>
        unwrap(memberClient.admin.hosts.get({ query: { q, skip, limit } })),
      update: (handle: string, data: { display_name: string | null }) =>
        unwrap(memberClient.admin.hosts({ handle: id(handle) }).put(data)),
    },
    events: {
      list: (q = "", skip = 0, limit = 25, status: AdminEventStatus = "all") =>
        unwrap(memberClient.admin.events.get({ query: { q, skip, limit, status } })),
      get: (eventId: string) => unwrap(memberClient.admin.events({ event_id: id(eventId) }).get()),
      create: (data: CreateEventInput) => unwrap(memberClient.admin.events.post(data)),
      update: (eventId: string, data: UpdateEventInput) =>
        unwrap(memberClient.admin.events({ event_id: id(eventId) }).put(data)),
      archive: (eventId: string) =>
        unwrap(memberClient.admin.events({ event_id: id(eventId) }).archive.post()),
      restore: (eventId: string) =>
        unwrap(memberClient.admin.events({ event_id: id(eventId) }).restore.post()),
      audit: (eventId: string) =>
        unwrap(memberClient.admin.events({ event_id: id(eventId) }).audit.get()),
      presignedUpload: (eventId: string, fileSizeBytes: number) =>
        unwrap(
          memberClient.admin.events({ event_id: id(eventId) })["presigned-upload"].post(undefined, {
            query: { file_size_bytes: fileSizeBytes },
          }),
        ),
    },
  },
  saved: {
    list: (skip = 0, limit = 100) =>
      unwrap(memberClient["saved-events"].get({ query: { skip, limit } })),
    save: (eventId: string) =>
      unwrap(memberClient["saved-events"]({ event_id: id(eventId) }).put()),
    unsave: async (eventId: string) => {
      await unwrap(memberClient["saved-events"]({ event_id: id(eventId) }).delete());
    },
  },
  ratings: {
    list: () => unwrap(memberClient.ratings.get()),
    getAll: (eventId: string) => unwrap(client.ratings({ event_id: id(eventId) }).get()),
    get: (eventId: string) => unwrap(memberClient.ratings.mine({ event_id: id(eventId) }).get()),
    rate: (eventId: string, data: { stars: number; strong_vibes?: string[]; note?: string }) =>
      unwrap(memberClient.ratings.mine({ event_id: id(eventId) }).post(data)),
  },
};
