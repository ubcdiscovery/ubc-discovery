import { t } from "elysia";

export const timestamp = t.String({ description: "ISO 8601 timestamp" });
export const nullableTimestamp = t.Nullable(timestamp);
export const jsonObject = t.Record(t.String(), t.Unknown());
