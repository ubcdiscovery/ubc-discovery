import { describe, expect, it } from "vite-plus/test";
import { discoveryApi, UpstreamError } from "../src/http";
import { environment, first, httpMock, json } from "./fixtures";

describe("Discovery API client", () => {
  it("calls the extraction routes with the scoped key and a timeout", async () => {
    const http = httpMock();
    http.mockResolvedValueOnce(json({ candidate_id: first, status: "terminal" }));
    const saved = await discoveryApi(environment(), http).terminal({
      candidate_id: first,
      generation: 1,
      error: "Queue retries exhausted",
    });
    expect(saved).toEqual({ candidate_id: first, status: "terminal" });
    const [url, init] = http.mock.calls[0]!;
    expect(String(url)).toBe("http://localhost:8000/extraction/terminal");
    expect(init!.method).toBe("POST");
    expect(new Headers(init!.headers).get("authorization")).toBe("Api-Key local-scoped-key");
    expect(init!.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(init!.body as string)).toEqual({
      candidate_id: first,
      generation: 1,
      error: "Queue retries exhausted",
    });
  });

  it("raises the upstream status without its body", async () => {
    const http = httpMock();
    http.mockResolvedValueOnce(json({ detail: "private caption" }, 409));
    const call = discoveryApi(environment(), http).evidence({
      candidates: [{ candidate_id: first, generation: 1 }],
    });
    await expect(call).rejects.toThrow(UpstreamError);
    await expect(call).rejects.toMatchObject({ status: 409, message: "Discovery API HTTP 409" });
  });
});
