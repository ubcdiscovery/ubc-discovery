import type { CredentialResponse } from "ubc-discovery-api";
import { memberClient, unwrap } from "~/lib/api";

export type ApiCredential = CredentialResponse;

const keys = memberClient.admin["api-keys"];

export const adminApiKeysApi = {
  list: () => unwrap(keys.get()),
  create: (data: { label: string; expires_at?: string | null }) => unwrap(keys.post(data)),
  revoke: (id: string) => unwrap(keys({ credential_id: encodeURIComponent(id) }).revoke.post()),
};
