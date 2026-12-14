import type { EvidenceItemResponse, EvidenceResponse, ExtractionValue } from "ubc-discovery-api";

export type Env = CloudflareBindings;

export interface ExtractionMessage {
  candidate_id: string;
  generation: number;
}

/**
 * One extractor result, as the API accepts it. `validExtraction` checks it against
 * the field list and vibes the API sends with each batch.
 */
export type Extraction = ExtractionValue & {
  /** Sent by API versions before Hosts. */
  club_name?: string | null;
};

/** What the API returns for each delivery; only ready items carry the capture. */
export type EvidenceItem = EvidenceItemResponse;
export type ReadyEvidenceItem = Extract<EvidenceItem, { state: "ready" }>;
export type EvidenceBatch = EvidenceResponse;

export type HttpClient = typeof fetch;
