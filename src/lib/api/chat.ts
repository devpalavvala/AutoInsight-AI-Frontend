import { apiFetch } from "./client";

// AI Analyst chatbot — verified live schema:
//   POST   /api/v1/chat/datasets/{id}/ask                 (JSON: question, session_id?, top_k)
//   GET    /api/v1/chat/datasets/{id}/sessions            (limit, offset)
//   GET    /api/v1/chat/datasets/{id}/sessions/{sid}/history (limit, before_id)
//   DELETE /api/v1/chat/datasets/{id}/sessions/{sid}
// All calls go through the authenticated FastAPI backend — n8n is never
// contacted from the browser.

const BASE = "/api/v1/chat/datasets";

function enc(id: string): string {
  return encodeURIComponent(id);
}

export interface AskResult {
  success: boolean;
  turnId: string | null;
  datasetId: string | null;
  sessionId: string;
  reply: string;
  raw: Record<string, unknown>;
}

export function buildChatRequestBody(
  question: string,
  opts: { sessionId?: string | null; topK?: number; datasetVersion?: "raw" | "cleaned" } = {},
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    question,
    dataset_version: opts.datasetVersion ?? "raw",
  };
  if (opts.sessionId) body["session_id"] = opts.sessionId;
  if (opts.topK !== undefined) body["top_k"] = opts.topK;
  return body;
}

export async function askDataset(
  datasetId: string,
  question: string,
  opts: {
    sessionId?: string | null;
    topK?: number;
    datasetVersion?: "raw" | "cleaned";
  } = {},
): Promise<AskResult> {
  const body = buildChatRequestBody(question, opts);
  const data = (await apiFetch(`${BASE}/${enc(datasetId)}/ask`, {
    method: "POST",
    body: JSON.stringify(body),
  })) as Record<string, unknown>;

  const reply = data["reply"];
  const sessionId = data["session_id"];
  if (typeof reply !== "string" || !reply.trim())
    throw new Error("The assistant returned an empty reply.");
  if (typeof sessionId !== "string" || !sessionId)
    throw new Error("The assistant response did not include a session ID.");
  return {
    success: data["success"] !== false,
    turnId: typeof data["turn_id"] === "string" ? data["turn_id"] : null,
    datasetId: typeof data["dataset_id"] === "string" ? data["dataset_id"] : null,
    sessionId,
    reply,
    raw: data,
  };
}

/* ---------- normalization ---------- */

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}
function str(v: unknown): string | null {
  return typeof v === "string" && v ? v : null;
}

export interface ChatSession {
  id: string;
  title: string;
  updatedAt: string | null;
  createdAt: string | null;
  raw: Record<string, unknown>;
}

function sessionFrom(item: unknown): ChatSession | null {
  const obj = asRecord(item);
  if (!obj) return null;
  const id = str(obj["id"] ?? obj["session_id"] ?? obj["uuid"]);
  if (!id) return null;
  const title =
    str(obj["title"] ?? obj["name"] ?? obj["first_question"] ?? obj["summary"]) ??
    `Conversation ${id.slice(0, 8)}`;
  return {
    id,
    title,
    updatedAt: str(obj["updated_at"] ?? obj["last_message_at"] ?? obj["modified_at"]),
    createdAt: str(obj["created_at"] ?? obj["started_at"]),
    raw: obj,
  };
}

export async function listSessions(
  datasetId: string,
  opts: { limit?: number; offset?: number } = {},
): Promise<ChatSession[]> {
  const qs = new URLSearchParams();
  if (opts.limit !== undefined) qs.set("limit", String(opts.limit));
  if (opts.offset !== undefined) qs.set("offset", String(opts.offset));
  const suffix = qs.size ? `?${qs.toString()}` : "";
  const payload = await apiFetch(`${BASE}/${enc(datasetId)}/sessions${suffix}`);
  const obj = asRecord(payload);
  let list: unknown = payload;
  if (obj) {
    const key = Object.keys(obj).find((k) =>
      /sessions?|conversations?|data|items|results/i.test(k),
    );
    if (key && Array.isArray(obj[key])) list = obj[key];
  }
  if (!Array.isArray(list)) return [];
  return list.map(sessionFrom).filter((s): s is ChatSession => s !== null);
}

export interface HistoryTurn {
  id: string;
  question: string;
  reply: string;
}

export interface HistoryPage {
  turns: HistoryTurn[];
  /** Cursor for the next (older) page, when the backend provides one. */
  nextBeforeId: string | null;
  raw: unknown;
}

export async function getHistory(
  datasetId: string,
  sessionId: string,
  opts: { limit?: number; beforeId?: string | undefined } = {},
): Promise<HistoryPage> {
  const qs = new URLSearchParams();
  if (opts.limit !== undefined) qs.set("limit", String(opts.limit));
  if (opts.beforeId) qs.set("before_id", opts.beforeId);
  const suffix = qs.size ? `?${qs.toString()}` : "";
  const payload = await apiFetch(
    `${BASE}/${enc(datasetId)}/sessions/${enc(sessionId)}/history${suffix}`,
  );
  const obj = asRecord(payload);
  let list: unknown = payload;
  let nextBefore: string | null = null;
  if (obj) {
    nextBefore = str(obj["next_before_id"] ?? obj["next_cursor"] ?? obj["before_id"]);
    const key = Object.keys(obj).find((k) =>
      /turns?|messages?|history|data|items|results/i.test(k),
    );
    if (key && Array.isArray(obj[key])) list = obj[key];
  }
  if (!Array.isArray(list)) return { turns: [], nextBeforeId: nextBefore, raw: payload };

  const turns = list
    .map((item, i): HistoryTurn | null => {
      const t = asRecord(item);
      if (!t) return null;
      const question = str(t["question"] ?? t["user_message"] ?? t["query"] ?? t["prompt"]);
      const reply = str(t["reply"] ?? t["answer"] ?? t["response"] ?? t["assistant_message"]);
      if (!question && !reply) return null;
      return {
        id: str(t["id"] ?? t["turn_id"]) ?? `turn-${i}`,
        question: question ?? "",
        reply: reply ?? "",
      };
    })
    .filter((t): t is HistoryTurn => t !== null);
  return { turns, nextBeforeId: nextBefore, raw: payload };
}

export async function deleteSession(datasetId: string, sessionId: string): Promise<unknown> {
  return apiFetch(`${BASE}/${enc(datasetId)}/sessions/${enc(sessionId)}`, { method: "DELETE" });
}
