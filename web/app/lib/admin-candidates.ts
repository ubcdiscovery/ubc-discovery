import type {
  AdminCandidateResponse,
  CandidateCorrection,
  CandidateDetailResponse,
} from "ubc-discovery-api";
import { memberClient, unwrap } from "~/lib/api";

export type CandidateStatus = AdminCandidateResponse["status"];
export type ApiCandidate = AdminCandidateResponse;
export type ApiCandidateDetail = CandidateDetailResponse;
export type CorrectCandidateInput = CandidateCorrection;

const candidates = memberClient.admin.candidates;
const candidate = (id: string) => candidates({ candidate_id: encodeURIComponent(id) });

export const adminCandidatesApi = {
  list: (q = "", status = "", sourceType = "", skip = 0, limit = 25) =>
    unwrap(
      candidates.get({
        query: {
          skip,
          limit,
          ...(q ? { q } : {}),
          ...(isCandidateStatus(status) ? { status } : {}),
          ...(sourceType ? { source_type: sourceType } : {}),
        },
      }),
    ),
  get: (id: string) => unwrap(candidate(id).get()),
  correct: (id: string, data: CorrectCandidateInput) => unwrap(candidate(id).put(data)),
  approve: (id: string) => unwrap(candidate(id).approve.post()),
  reject: (id: string) => unwrap(candidate(id).reject.post()),
  returnToReview: (id: string) => unwrap(candidate(id)["return-to-review"].post()),
};

const STATUSES: readonly CandidateStatus[] = ["pending", "approved", "rejected"];

function isCandidateStatus(value: string): value is CandidateStatus {
  return (STATUSES as readonly string[]).includes(value);
}
