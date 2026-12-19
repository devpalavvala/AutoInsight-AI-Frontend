// Module 35 → 36 bridge: abstraction for conversational answer generation.
//
// Today the RAG endpoints return retrieved evidence only — there is no
// answer-generation endpoint in the backend schema. A future secured
// backend-to-n8n integration (Module 36) will supply real answers.
//
// This module intentionally contains NO webhook URL and NO credentials:
// the frontend must never hold n8n auth material. When the integration
// lands, the backend will expose an authenticated endpoint and this
// service will be pointed at it through the existing apiFetch client.

import type { Evidence } from "./rag";

export interface AssistantAnswer {
  /** Generated answer text (markdown), or null while generation is pending. */
  text: string | null;
  /** Whether an answer generator is configured and available. */
  available: boolean;
  /** Human-readable reason when unavailable. */
  pendingReason?: string;
}

export interface AssistantService {
  readonly name: string;
  answer(question: string, evidence: Evidence[]): Promise<AssistantAnswer>;
}

/**
 * Retrieval-only assistant: surfaces genuine backend evidence and reports
 * answer generation as pending until the Module 36 n8n integration exists.
 */
export const retrievalAssistant: AssistantService = {
  name: "retrieval",
  async answer(_question, _evidence) {
    return {
      text: null,
      available: false,
      pendingReason:
        "Answer generation is pending the secured AI agent integration. The evidence below is retrieved directly from your dataset's vector index.",
    };
  },
};

/** Swap point for the Module 36 implementation — e.g. an authenticated
 *  backend proxy to the n8n agent. Do not embed webhook URLs or secrets. */
export const assistantService: AssistantService = retrievalAssistant;
