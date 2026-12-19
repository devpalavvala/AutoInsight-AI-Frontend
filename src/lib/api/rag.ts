import { apiFetch } from "./client";

// Module 35 — dataset RAG assistant on the existing FastAPI backend.
// Verified endpoints (live /openapi.json):
//   POST   /api/v1/analysis/datasets/{id}/rag/index
//   GET    /api/v1/analysis/datasets/{id}/rag/status
//   POST   /api/v1/analysis/datasets/{id}/rag/search   (form: question, top_k)
//   DELETE /api/v1/analysis/datasets/{id}/rag
// Pinecone is only reachable through these endpoints — never from the browser.

const BASE = "/api/v1/analysis/datasets";

function rag(path: string, id: string): string {
  return `${BASE}/${encodeURIComponent(id)}/rag${path}`;
}

export function indexDataset(datasetId: string): Promise<unknown> {
  return apiFetch(rag("/index", datasetId), { method: "POST" });
}

export function getRagStatus(datasetId: string): Promise<unknown> {
  return apiFetch(rag("/status", datasetId));
}

export function searchDataset(datasetId: string, question: string, topK = 5): Promise<unknown> {
  const body = new URLSearchParams({ question, top_k: String(topK) });
  return apiFetch(rag("/search", datasetId), {
    method: "POST",
    body,
  });
}

export function removeRagIndex(datasetId: string): Promise<unknown> {
  return apiFetch(rag("", datasetId), { method: "DELETE" });
}

/* ---------- normalization ---------- */

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}
function str(v: unknown): string | null {
  return typeof v === "string" && v ? v : null;
}
function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export interface RagStatus {
  indexed: boolean | null;
  chunkCount: number | null;
  documentCount: number | null;
  raw: unknown;
}

export function normalizeStatus(payload: unknown): RagStatus {
  const obj = asRecord(payload) ?? {};
  const indexed =
    typeof obj["indexed"] === "boolean"
      ? obj["indexed"]
      : typeof obj["is_indexed"] === "boolean"
        ? obj["is_indexed"]
        : null;
  return {
    indexed,
    chunkCount: num(obj["chunk_count"] ?? obj["chunks"] ?? obj["num_chunks"]),
    documentCount: num(obj["document_count"] ?? obj["documents"] ?? obj["num_documents"]),
    raw: payload,
  };
}

export interface Evidence {
  id: string;
  text: string;
  score: number | null;
  metadata: Record<string, unknown>;
}

const TEXT_KEYS = ["text", "content", "page_content", "chunk", "passage", "snippet"];
const SCORE_KEYS = ["score", "relevance", "similarity", "relevance_score"];

export function normalizeEvidence(payload: unknown): Evidence[] {
  let current = payload;
  // Unwrap common envelopes: {results:[...]}, {matches:[...]}, {chunks:[...]}
  for (let i = 0; i < 4; i++) {
    const obj = asRecord(current);
    if (!obj) break;
    const key = Object.keys(obj).find((k) =>
      /results?|matches|chunks|documents|passages|evidence/i.test(k),
    );
    if (key && Array.isArray(obj[key])) {
      current = obj[key];
      continue;
    }
    break;
  }
  if (!Array.isArray(current)) return [];
  return current
    .map((item, i) => {
      const obj = asRecord(item);
      if (!obj) return null;
      const text = TEXT_KEYS.map((k) => obj[k]).find((v) => typeof v === "string" && v) as
        string | undefined;
      if (!text) return null;
      const score = SCORE_KEYS.map((k) => num(obj[k])).find((v) => v !== null) ?? null;
      const metadata: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(obj)) {
        if (k === "text" || TEXT_KEYS.includes(k) || SCORE_KEYS.includes(k) || k === "id") continue;
        if (v !== null && v !== undefined) metadata[k] = v;
      }
      return {
        id: str(obj["id"] ?? obj["chunk_id"] ?? obj["document_id"]) ?? `evidence-${i}`,
        text,
        score,
        metadata,
      } satisfies Evidence;
    })
    .filter((e): e is Evidence => e !== null);
}
