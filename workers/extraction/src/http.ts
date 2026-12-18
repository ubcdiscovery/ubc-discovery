import { treaty } from "@elysiajs/eden";
import type { App } from "ubc-discovery-api";
import type { Env, HttpClient } from "./types";

// Log statuses and candidate IDs only. Upstream bodies may contain captions or secrets.
export class UpstreamError extends Error {
  constructor(
    service: string,
    readonly status: number,
    kind = "HTTP",
  ) {
    super(kind === "timeout" ? `${service} timeout` : `${service} ${kind} ${status}`);
  }
}

type EdenResult = { data: unknown; error: { status: unknown } | null };

async function upstream<Result extends EdenResult>(
  request: Promise<Result>,
): Promise<Exclude<Result["data"], null>> {
  const { data, error } = await request;
  if (error)
    throw new UpstreamError("Discovery API", typeof error.status === "number" ? error.status : 500);
  return data as Exclude<Result["data"], null>;
}

/** The Discovery API's queue extraction routes, typed from the API itself. */
export function discoveryApi(env: Env, http: HttpClient = fetch) {
  const extraction = treaty<App>(env.DISCOVERY_API_URL.replace(/\/+$/, ""), {
    keepDomain: true,
    // Keep timestamps as the strings the types promise.
    parseDate: false,
    headers: { Authorization: `Api-Key ${env.DISCOVERY_API_KEY}` },
    fetcher: ((url, init) =>
      http(url, { ...init, signal: AbortSignal.timeout(60000) })) as typeof fetch,
  }).extraction;
  type Body<Route extends (body: never) => unknown> = Parameters<Route>[0];
  return {
    evidence: (body: Body<typeof extraction.evidence.post>) =>
      upstream(extraction.evidence.post(body)),
    results: (body: Body<typeof extraction.results.post>) =>
      upstream(extraction.results.post(body)),
    terminal: (body: Body<typeof extraction.terminal.post>) =>
      upstream(extraction.terminal.post(body)),
  };
}
