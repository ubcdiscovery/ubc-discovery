import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { extractionFixture, extraction, json, testUrl } from "./extraction-fixture";
const fixture = extractionFixture();

describe.skipIf(!testUrl)("automatic Candidate rejection", () => {
  beforeAll(fixture.setup);
  afterAll(fixture.teardown);
  it("rejects captures that extraction finds are not events", async () => {
    await fixture.seedCandidate("notevent", { captureReadyAt: fixture.services.now() }, [
      "hiringclub",
    ]);
    const response = await fixture.request("/extraction/results", "POST", {
      model: "test-model",
      results: [
        {
          candidate_id: "notevent",
          generation: 1,
          extraction: { ...extraction("notevent"), is_event: false },
        },
      ],
    });
    expect(await json(response)).toEqual({
      results: [{ candidate_id: "notevent", status: "completed" }],
    });
    const candidate = await fixture.candidate("notevent");
    expect(candidate.status).toBe("rejected");
    expect(candidate.processingCompletedAt).not.toBeNull();
  });
  it("rejects reminders on the day of a Host's live event, whatever their time or title", async () => {
    for (const id of ["remind01", "remind02", "remind03", "remind04", "remind05"])
      await fixture.seedCandidate(id, { captureReadyAt: fixture.services.now() }, ["remindclub"]);
    const send = (id: string, title: string | null, eventDate: string) =>
      fixture.request("/extraction/results", "POST", {
        model: "test-model",
        results: [
          {
            candidate_id: id,
            generation: 1,
            extraction: { ...extraction(id), title, event_date: eventDate },
          },
        ],
      });
    await send("remind01", "Pupil Party", "2030-03-01T18:30");
    expect((await fixture.candidate("remind01")).status).toBe("approved");
    // A reminder with a different title and time.
    await send("remind02", "Study Night", "2030-03-01T21:00");
    expect((await fixture.candidate("remind02")).status).toBe("rejected");
    // A reminder with no title and no time.
    await send("remind03", null, "2030-03-01T00:00");
    expect((await fixture.candidate("remind03")).status).toBe("rejected");
    // Late evening is still the same Vancouver day.
    await send("remind04", "Pupil Party Afterparty", "2030-03-01T23:30");
    expect((await fixture.candidate("remind04")).status).toBe("rejected");
    // The next day is another event.
    await send("remind05", "Pupil Party", "2030-03-02T18:30");
    expect((await fixture.candidate("remind05")).status).toBe("approved");
  });
});
