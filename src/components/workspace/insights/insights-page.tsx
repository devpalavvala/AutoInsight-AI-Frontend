import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Check,
  Copy,
  Database,
  History,
  Info,
  Loader2,
  MessageSquarePlus,
  PlugZap,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  User,
  X,
} from "lucide-react";
import { ApiError, getApiConfig } from "@/lib/api/client";
import { useBackend } from "@/lib/api/use-backend";
import { ConnectDialog } from "../connect-dialog";
import { AuthButton } from "../auth-button";
import { PageTitle } from "../tool-pages";
import { EndpointError, ResultView } from "../analysis/result-view";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  askDataset,
  deleteSession,
  getHistory,
  listSessions,
  type ChatSession,
  type HistoryTurn,
} from "@/lib/api/chat";
import {
  getRagStatus,
  indexDataset,
  normalizeEvidence,
  normalizeStatus,
  removeRagIndex,
  searchDataset,
  type Evidence,
  type RagStatus,
} from "@/lib/api/rag";
import {
  aggregationView,
  columnList,
  correlationView,
  groupByTable,
  missingTable,
  operationLabel,
  overviewStats,
  runDatasetQuery,
  scalarStats,
  uniqueView,
  type QueryAnswer,
  type QueryTable,
  type StatItem,
} from "@/lib/api/query";
import { assistantService } from "@/lib/api/assistant";
import { renderMarkdown } from "@/lib/markdown";
import {
  DatasetSourceBadge,
  DatasetVersionSelector,
  datasetVersionLabel,
  useDatasetSource,
  useDatasetVersion,
  type DatasetVersion,
} from "../dataset-source";
import { usePersistentState } from "../use-persistent-state";

/* ---------- routing ---------- */

type Engine = "query" | "rag" | "analyst";

// Lightweight routing hints only — the backend remains the source of truth
// for intent detection. Order matters: explicit evidence requests first,
// measurable analytical phrasing second, everything else goes to the
// conversational Analyst (which also covers ambiguous follow-ups).
const EVIDENCE_RE =
  /\b(find|show|retrieve|quote|list|give)\b[^?]*\b(evidence|passages|sources|chunks|excerpts?)\b|\bwhere does\b[^?]*\b(say|mention|describe|state|contain)\b|\bwhich chunks?\b|\bsupporting (evidence|passages|sources|quotes?)\b|\bevidence (for|supporting|about)\b/i;

const QUERY_RE =
  /\bhow many\b|\bnumber of\b|\bcount of\b|\btotal\b[^?]*\b(rows|records|columns|cells)\b|\b(rows|records)\b[^?]*\btotal\b|\blist\s+(the\s+)?columns?\b|\bcolumn names?\b|\boverview\b|\bmissing\b|\bnulls?\b|\bempty cells?\b|\bduplicates?\b|\bduplicated\b|\bunique\b|\bdistinct\b|\baverage\b|\bmean\b|\bmedian\b|\bstandard deviation\b|\bstd\b|\bcorrelation\b|\bcorrelated\b|\bgroup(ed)?\s+by\b|\bper\s+\w+\b|\b(sum|total)\b[^?]*\b(of|for|in)\b|\b(maximum|minimum|max|min|highest|lowest|largest|smallest)\b[^?]*\b(of|for|in|is|are|was|were)?\b/i;

function routeQuestion(question: string): { engine: Engine; reason: string } {
  const q = question.trim();
  if (EVIDENCE_RE.test(q)) {
    return { engine: "rag", reason: "explicit request for evidence or sources" };
  }
  if (QUERY_RE.test(q)) {
    return { engine: "query", reason: "measurable analytical phrasing" };
  }
  return { engine: "analyst", reason: "conversational or narrative question" };
}

const SOURCE_LABELS: Record<string, string> = {
  analyst: "AI Analyst",
  rag: "RAG evidence",
  query: "Query engine",
  "query-rag": "Query engine — RAG fallback",
};

function clampTopK(raw: string, max: number): number {
  return Math.min(max, Math.max(1, parseInt(raw, 10) || 5));
}

/* ---------- unified message model ---------- */

interface InsightMsg {
  id: string;
  role: "user" | "assistant";
  text?: string | null;
  /** Original user question this answer responds to. */
  question?: string;
  source?: keyof typeof SOURCE_LABELS;
  routeReason?: string;
  query?: QueryAnswer;
  evidence?: Evidence[];
  pendingReason?: string | null;
  error?: string;
}

/* ---------- dataset index panel ---------- */

function KnowledgePanel({ datasetId }: { datasetId: string }) {
  const queryClient = useQueryClient();
  const [confirmRemove, setConfirmRemove] = useState(false);

  const statusQuery = useQuery({
    queryKey: ["rag-status", datasetId],
    enabled: !!datasetId,
    staleTime: 15 * 1000,
    retry: 1,
    queryFn: () => getRagStatus(datasetId),
  });
  const status: RagStatus = useMemo(() => normalizeStatus(statusQuery.data), [statusQuery.data]);

  const indexMutation = useMutation({
    mutationFn: () => indexDataset(datasetId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["rag-status", datasetId] }),
  });
  const removeMutation = useMutation({
    mutationFn: () => removeRagIndex(datasetId),
    onSuccess: () => {
      setConfirmRemove(false);
      queryClient.invalidateQueries({ queryKey: ["rag-status", datasetId] });
    },
  });

  return (
    <section className="panel endpoint-card">
      <header className="endpoint-head">
        <div>
          <span className="method-badge">KNOWLEDGE</span>
          <h3 className="endpoint-title">Dataset index</h3>
        </div>
      </header>
      <div className="endpoint-body config-body">
        <div className="rag-status-row">
          <span
            className={`status-dot ${status.indexed === true ? "ok" : status.indexed === false ? "warn" : "neutral"}`}
          />
          <span>
            {statusQuery.isPending
              ? "Checking index status…"
              : status.indexed === true
                ? "Indexed"
                : status.indexed === false
                  ? "Not indexed"
                  : "Status unavailable"}
          </span>
          {(status.chunkCount !== null || status.documentCount !== null) && (
            <span className="viz-source">
              {status.chunkCount !== null && `${status.chunkCount} chunks`}
              {status.chunkCount !== null && status.documentCount !== null && " · "}
              {status.documentCount !== null && `${status.documentCount} documents`}
            </span>
          )}
        </div>

        <button
          className="primary-button train-button"
          disabled={indexMutation.isPending}
          onClick={() => indexMutation.mutate()}
        >
          {indexMutation.isPending ? (
            <Loader2 size={16} className="spin" />
          ) : (
            <Database size={16} />
          )}
          {status.indexed === true ? "Reindex dataset" : "Index dataset"}
        </button>
        {indexMutation.isError != null && indexMutation.error != null && (
          <EndpointError error={indexMutation.error} />
        )}

        {status.indexed === true && (
          <button className="danger-button" onClick={() => setConfirmRemove(true)}>
            <Trash2 size={15} /> Remove index
          </button>
        )}

        <Dialog open={confirmRemove} onOpenChange={setConfirmRemove}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Remove indexed knowledge?</DialogTitle>
              <DialogDescription>
                This deletes the vector index for this dataset only. The dataset itself, its rows
                and files are not deleted — you can reindex at any time.
              </DialogDescription>
            </DialogHeader>
            <div className="generated-actions">
              <button className="secondary-button" onClick={() => setConfirmRemove(false)}>
                Cancel
              </button>
              <button
                className="danger-button"
                disabled={removeMutation.isPending}
                onClick={() => removeMutation.mutate()}
              >
                {removeMutation.isPending ? (
                  <Loader2 size={15} className="spin" />
                ) : (
                  <Trash2 size={15} />
                )}
                Remove index
              </button>
            </div>
            {removeMutation.isError != null && removeMutation.error != null && (
              <EndpointError error={removeMutation.error} />
            )}
          </DialogContent>
        </Dialog>
      </div>
    </section>
  );
}

/* ---------- session sidebar ---------- */

function SessionSidebar({
  datasetId,
  activeId,
  onSelect,
  onNew,
  embedded = false,
}: {
  datasetId: string;
  activeId: string | null;
  onSelect: (s: ChatSession) => void;
  onNew: () => void;
  embedded?: boolean;
}) {
  const queryClient = useQueryClient();
  const [pendingDelete, setPendingDelete] = useState<ChatSession | null>(null);

  const sessionsQuery = useQuery({
    queryKey: ["chat-sessions", datasetId],
    enabled: !!datasetId,
    staleTime: 15 * 1000,
    retry: 1,
    queryFn: () => listSessions(datasetId, { limit: 50 }),
  });
  const sessions = sessionsQuery.data ?? [];

  const deleteMutation = useMutation({
    mutationFn: (s: ChatSession) => deleteSession(datasetId, s.id),
    onSuccess: (_d, s) => {
      setPendingDelete(null);
      queryClient.invalidateQueries({ queryKey: ["chat-sessions", datasetId] });
      if (s.id === activeId) onNew();
    },
  });

  return (
    <section className={embedded ? "session-sidebar embedded" : "panel session-sidebar"}>
      <div className="session-sidebar-head">
        <span className="session-sidebar-title">
          <History size={14} /> Conversations
        </span>
        <button className="icon-button session-new" onClick={onNew} aria-label="New conversation">
          <MessageSquarePlus size={15} />
        </button>
      </div>
      <button className="secondary-button session-new-wide" onClick={onNew}>
        <MessageSquarePlus size={15} /> New conversation
      </button>

      <div className="session-list">
        {sessionsQuery.isPending ? (
          <p className="result-note">
            <Loader2 size={13} className="spin" /> Loading conversations…
          </p>
        ) : sessionsQuery.isError ? (
          <p className="result-error">
            {sessionsQuery.error instanceof Error
              ? sessionsQuery.error.message
              : "Unable to load conversations."}
          </p>
        ) : sessions.length === 0 ? (
          <p className="result-note">No saved conversations for this dataset yet.</p>
        ) : (
          sessions.map((s) => (
            <div
              key={s.id}
              className={`session-item ${s.id === activeId ? "active" : ""}`}
              role="button"
              tabIndex={0}
              onClick={() => onSelect(s)}
              onKeyDown={(e) => e.key === "Enter" && onSelect(s)}
            >
              <span className="session-title">{s.title}</span>
              <button
                className="icon-button session-delete"
                aria-label={`Delete ${s.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setPendingDelete(s);
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))
        )}
      </div>

      <Dialog open={!!pendingDelete} onOpenChange={(o) => !o && setPendingDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete conversation?</DialogTitle>
            <DialogDescription>
              “{pendingDelete?.title}” and all of its messages will be permanently deleted. This
              cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="generated-actions">
            <button className="secondary-button" onClick={() => setPendingDelete(null)}>
              Cancel
            </button>
            <button
              className="danger-button"
              disabled={deleteMutation.isPending}
              onClick={() => pendingDelete && deleteMutation.mutate(pendingDelete)}
            >
              {deleteMutation.isPending ? (
                <Loader2 size={15} className="spin" />
              ) : (
                <Trash2 size={15} />
              )}
              Delete
            </button>
          </div>
          {deleteMutation.isError != null && deleteMutation.error != null && (
            <p className="result-error">
              {deleteMutation.error instanceof Error
                ? deleteMutation.error.message
                : "Delete failed."}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

/* ---------- shared chat chrome ---------- */

function SourceBadge({ label }: { label: string }) {
  return <span className="method-badge source-badge">{label}</span>;
}

function ChatInputBar({
  topK,
  setTopK,
  input,
  setInput,
  pending,
  disabled,
  datasetSelected,
  placeholder,
  onSubmit,
}: {
  topK: string;
  setTopK: (v: string) => void;
  input: string;
  setInput: (v: string) => void;
  pending: boolean;
  disabled?: boolean;
  datasetSelected: boolean;
  placeholder: string;
  onSubmit: () => void;
}) {
  return (
    <div className="chat-input-wrap">
      {!datasetSelected && (
        <div className="chat-dataset-warning" role="status">
          <Database size={14} />
          Please select a dataset to send messages.
        </div>
      )}
      <form
        className="chat-input-bar"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <div className="topk-field">
          <Label htmlFor="insights-topk">Top K</Label>
          <Input
            id="insights-topk"
            type="number"
            min={1}
            max={20}
            value={topK}
            onChange={(e) => setTopK(e.target.value)}
            aria-label="Retrieval top-k"
          />
        </div>
        <Input
          className="chat-input"
          placeholder={placeholder}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={2000}
          aria-label="Question"
        />
        <button
          type="submit"
          className="primary-button send-button"
          disabled={!input.trim() || pending || disabled}
        >
          {pending ? <Loader2 size={16} className="spin" /> : <Send size={16} />}
          Send
        </button>
      </form>
    </div>
  );
}

function errorText(error: unknown, fallback: string): string {
  const base = error instanceof Error ? error.message : fallback;
  // A 400 from the query engine means the question was unsupported — nudge
  // the user toward rephrasing or the conversational analyst.
  if (error instanceof ApiError && error.status === 400) {
    return `${base} — try rephrasing, or ask the AI Analyst for a narrative answer.`;
  }
  return base;
}

/* ---------- evidence cards ---------- */

function EvidenceCard({ e, index }: { e: Evidence; index: number }) {
  const [copied, setCopied] = useState(false);
  const metaEntries = Object.entries(e.metadata).filter(([, v]) => typeof v !== "object");
  return (
    <div className="evidence-card">
      <header className="evidence-head">
        <span className="evidence-badge">EVIDENCE {index + 1}</span>
        {e.score !== null && <span className="evidence-score">score {e.score.toFixed(3)}</span>}
        <button
          className="icon-button"
          aria-label="Copy evidence"
          onClick={() => {
            navigator.clipboard?.writeText(e.text).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
        </button>
      </header>
      <p className="evidence-text">{e.text}</p>
      {metaEntries.length > 0 && (
        <div className="evidence-meta">
          {metaEntries.slice(0, 6).map(([k, v]) => (
            <span key={k} className="evidence-meta-item">
              <strong>{k}:</strong> {String(v)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- query engine result rendering ---------- */

function fmtCell(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "number") {
    return Number.isInteger(v)
      ? String(v)
      : v.toLocaleString(undefined, { maximumFractionDigits: 4 });
  }
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v);
}

function SimpleTable({ table }: { table: QueryTable }) {
  return (
    <div className="result-table-wrap">
      <table className="result-table">
        <thead>
          <tr>
            {table.columns.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r, i) => (
            <tr key={i}>
              {r.map((cell, j) => (
                <td key={j} title={fmtCell(cell)}>
                  {fmtCell(cell)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StatGrid({ stats }: { stats: StatItem[] }) {
  if (!stats.length) return null;
  return (
    <div className="stat-grid">
      {stats.map((s) => (
        <div className="stat-card result-stat" key={s.label}>
          <span className="stat-top">{s.label}</span>
          <strong className="stat-value">{s.value}</strong>
        </div>
      ))}
    </div>
  );
}

function QueryResultView({ answer, onExplain }: { answer: QueryAnswer; onExplain?: () => void }) {
  const { result, source, intent, detectedColumns } = answer;

  // The query engine could not recognize the question and delegated to RAG
  // internally — render the retrieved evidence honestly, no extra call.
  if (source === "rag") {
    const evidence = normalizeEvidence(result);
    return (
      <div className="evidence-list">
        <p className="evidence-label">
          RAG fallback — knowledge search ({evidence.length} passages)
        </p>
        {evidence.length === 0 ? (
          <p className="result-note">No matching evidence found.</p>
        ) : (
          evidence.map((e, i) => <EvidenceCard key={e.id} e={e} index={i} />)
        )}
      </div>
    );
  }

  const agg = aggregationView(result);
  const group = groupByTable(result);
  const missing = missingTable(result);
  const unique = uniqueView(result);
  const columns = columnList(result);
  const overview = overviewStats(result);
  const correlation = correlationView(result);
  const scalars = scalarStats(result);
  const hasStructured =
    agg || correlation || missing || group || unique || columns.length > 0 || overview.length > 0;

  return (
    <div className="query-result">
      {detectedColumns.length > 0 && (
        <p className="result-note">
          Detected columns: {detectedColumns.join(", ")}
          {intent ? ` · intent: ${intent.replace(/_/g, " ")}` : ""}
        </p>
      )}

      {agg && (
        <div className="stat-grid">
          <div className="stat-card result-stat">
            <span className="stat-top">
              {operationLabel(agg.operation)}
              {agg.column ? ` · ${agg.column}` : ""}
            </span>
            <strong className="stat-value">{agg.value}</strong>
          </div>
          {agg.valid !== null && (
            <div className="stat-card result-stat">
              <span className="stat-top">Valid records</span>
              <strong className="stat-value">{fmtCell(agg.valid)}</strong>
            </div>
          )}
          {agg.excluded !== null && agg.excluded > 0 && (
            <div className="stat-card result-stat">
              <span className="stat-top">Excluded records</span>
              <strong className="stat-value">{fmtCell(agg.excluded)}</strong>
            </div>
          )}
        </div>
      )}

      {correlation && (
        <div className="stat-grid">
          <div className="stat-card result-stat">
            <span className="stat-top">
              {correlation.c1} ↔ {correlation.c2}
            </span>
            <strong className="stat-value">{correlation.value}</strong>
          </div>
          {correlation.direction && (
            <div className="stat-card result-stat">
              <span className="stat-top">Direction</span>
              <strong className="stat-value">{correlation.direction}</strong>
            </div>
          )}
          {correlation.paired !== null && (
            <div className="stat-card result-stat">
              <span className="stat-top">Paired records</span>
              <strong className="stat-value">{fmtCell(correlation.paired)}</strong>
            </div>
          )}
        </div>
      )}

      {missing && (
        <>
          <StatGrid
            stats={[
              ...(missing.total !== null
                ? [{ label: "Total missing cells", value: fmtCell(missing.total) }]
                : []),
              ...(missing.columnsWithMissing !== null
                ? [{ label: "Columns affected", value: fmtCell(missing.columnsWithMissing) }]
                : []),
            ]}
          />
          <SimpleTable table={missing.table} />
        </>
      )}

      {group && (
        <>
          <p className="result-note">
            {operationLabel(group.operation)} of {group.target} by {group.group}
            {group.totalGroups !== null ? ` · ${group.totalGroups} groups` : ""}
            {group.truncated ? " · showing first 50" : ""}
          </p>
          <SimpleTable table={group.table} />
        </>
      )}

      {unique && (
        <>
          <StatGrid
            stats={[
              ...(unique.column ? [{ label: "Column", value: unique.column }] : []),
              ...(unique.count !== null
                ? [{ label: "Unique values", value: fmtCell(unique.count) }]
                : []),
            ]}
          />
          {unique.values.length > 0 && (
            <div className="result-table-wrap">
              <table className="result-table">
                <thead>
                  <tr>
                    <th>Value</th>
                  </tr>
                </thead>
                <tbody>
                  {unique.values.map((v, i) => (
                    <tr key={i}>
                      <td>{fmtCell(v)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {unique.truncated && <p className="result-note">Showing first 50 unique values.</p>}
            </div>
          )}
        </>
      )}

      {columns.length > 0 && !unique && (
        <div className="result-table-wrap">
          <table className="result-table">
            <thead>
              <tr>
                <th>Column</th>
              </tr>
            </thead>
            <tbody>
              {columns.map((c, i) => (
                <tr key={i}>
                  <td>{c}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {overview.length > 0 && <StatGrid stats={overview} />}
      {scalars.length > 0 && !hasStructured && <StatGrid stats={scalars} />}

      {!hasStructured && scalars.length === 0 && <ResultView data={result} />}

      {onExplain && (
        <button className="secondary-button explain-button" onClick={onExplain}>
          <Sparkles size={14} /> Explain this result with AI Analyst
        </button>
      )}
    </div>
  );
}

/* ---------- main chat ---------- */

function turnsToMessages(turns: HistoryTurn[]): InsightMsg[] {
  const msgs: InsightMsg[] = [];
  for (const t of turns) {
    if (t.question) msgs.push({ id: `${t.id}-q`, role: "user", text: t.question });
    if (t.reply)
      msgs.push({
        id: `${t.id}-a`,
        role: "assistant",
        text: t.reply,
        source: "analyst",
        routeReason: "saved conversation",
      });
  }
  return msgs;
}

const SUGGESTED = [
  "How many rows are in this dataset?",
  "Summarize this dataset and its key columns",
  "Find evidence about data quality issues",
  "What is the average of a numeric column?",
];

function InsightsChat({
  datasetId,
  configured,
  datasetVersion,
  datasets,
}: {
  datasetId: string;
  configured: boolean;
  datasetVersion: DatasetVersion;
  datasets: { id: string; label: string }[];
}) {
  const queryClient = useQueryClient();
  const [messages, setMessages] = useState<InsightMsg[]>([]);
  const [input, setInput] = useState("");
  const [topK, setTopK] = useState("5");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [nextBeforeId, setNextBeforeId] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [pending, setPending] = useState(false);
  const [pendingEngine, setPendingEngine] = useState<Engine | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const sendingRef = useRef(false);
  const msgId = useRef(0);

  useEffect(() => {
    setSessionId(null);
    setMessages([]);
    setNextBeforeId(null);
  }, [datasetVersion]);

  const historyQueries = useQueries({
    queries: (datasetId ? [datasetId] : datasets.map((dataset) => dataset.id)).map((id) => ({
      queryKey: ["chat-sessions", id],
      enabled: !!id,
      staleTime: 15 * 1000,
      retry: 1,
      queryFn: () => listSessions(id, { limit: 50 }),
    })),
  });
  const historyDatasetIds = useMemo(
    () => (datasetId ? [datasetId] : datasets.map((dataset) => dataset.id)),
    [datasetId, datasets],
  );
  const sessions = useMemo(
    () =>
      historyQueries.flatMap((result, index) =>
        (result.data ?? []).map((session) => ({
          ...session,
          datasetId: historyDatasetIds[index],
        })),
      ),
    [historyQueries, historyDatasetIds],
  );

  // Auto-scroll to newest message.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, loadingHistory]);

  const loadHistory = async (sid: string, beforeId?: string, prepend = false) => {
    const session = sessions.find((item) => item.id === sid);
    const historyDatasetId = session?.datasetId ?? datasetId;
    if (!historyDatasetId) return 0;
    const page = await getHistory(historyDatasetId, sid, { limit: 30, beforeId });
    const msgs = turnsToMessages(page.turns);
    setMessages((m) => (prepend ? [...msgs, ...m] : msgs));
    setNextBeforeId(page.nextBeforeId);
    return msgs.length;
  };

  const selectSession = async (s: ChatSession) => {
    if (sendingRef.current || s.id === sessionId) return;
    setSessionId(s.id);
    setLoadingHistory(true);
    setHistoryError("");
    try {
      await loadHistory(s.id);
    } catch (e) {
      setHistoryError(e instanceof Error ? e.message : "Unable to load conversation.");
      setSessionId(null);
      setMessages([]);
      setNextBeforeId(null);
    } finally {
      setLoadingHistory(false);
    }
  };

  const newConversation = () => {
    setSessionId(null);
    setMessages([]);
    setNextBeforeId(null);
    setHistoryError("");
  };

  const pushUser = (q: string) =>
    setMessages((m) => [...m, { id: `u-${++msgId.current}`, role: "user", text: q }]);

  const pushAssistant = (msg: Omit<InsightMsg, "id" | "role">) =>
    setMessages((m) => [...m, { id: `a-${++msgId.current}`, role: "assistant", ...msg }]);

  /** AI Analyst path — persistent, session-backed, markdown answer. */
  const askAnalyst = async (question: string, sid: string | null, k: number, reason: string) => {
    try {
      const result = await askDataset(datasetId, question, {
        sessionId: sid,
        topK: k,
        datasetVersion,
      });
      setSessionId(result.sessionId);
      queryClient.invalidateQueries({ queryKey: ["chat-sessions", datasetId] });
      pushAssistant({
        question,
        text: result.reply,
        source: "analyst",
        routeReason: reason,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Request failed.";
      // A stale/deleted session id 404s — retry once as a fresh conversation.
      if (sid && /session not found/i.test(message)) {
        setSessionId(null);
        setNextBeforeId(null);
        return askAnalyst(question, null, k, reason);
      }
      pushAssistant({
        question,
        text: `⚠️ ${errorText(error, "Request failed.")} Your question was not resent — you can try again.`,
        source: "analyst",
        routeReason: reason,
      });
    }
  };

  /** Query engine path — deterministic analytics, form-encoded. */
  const askQuery = async (question: string, k: number, reason: string) => {
    try {
      const answer = await runDatasetQuery(datasetId, question, k);
      pushAssistant({
        question,
        source: answer.source === "rag" ? "query-rag" : "query",
        routeReason: reason,
        query: answer,
      });
    } catch (error) {
      pushAssistant({
        question,
        error: `⚠️ ${errorText(error, "Query failed.")}`,
        routeReason: reason,
      });
    }
  };

  /** RAG evidence path — retrieval-only, honest about missing generation. */
  const askEvidence = async (question: string, k: number, reason: string) => {
    try {
      const raw = await searchDataset(datasetId, question, k);
      const evidence = normalizeEvidence(raw);
      const answer = await assistantService.answer(question, evidence);
      pushAssistant({
        question,
        source: "rag",
        routeReason: reason,
        evidence,
        pendingReason: answer.text ? null : (answer.pendingReason ?? null),
        text: answer.text,
      });
    } catch (error) {
      pushAssistant({
        question,
        error: `⚠️ ${errorText(error, "Search failed.")}`,
        routeReason: reason,
      });
    }
  };

  const send = async (question: string) => {
    const q = question.trim();
    if (!q || pending || sendingRef.current) return;
    if (!datasetId) {
      pushUser(q);
      pushAssistant({
        text: "Please select a dataset before sending a message.",
      });
      setInput("");
      return;
    }
    const { engine, reason } = routeQuestion(q);
    sendingRef.current = true;
    setPending(true);
    setPendingEngine(engine);
    setInput("");
    pushUser(q);
    // Analyst keeps its own tighter top_k contract (max 10); query/RAG allow 20.
    const kAnalyst = clampTopK(topK, 10);
    const kEngine = clampTopK(topK, 20);
    if (engine === "query") await askQuery(q, kEngine, reason);
    else if (engine === "rag") await askEvidence(q, kEngine, reason);
    else await askAnalyst(q, sessionId, kAnalyst, reason);
    sendingRef.current = false;
    setPending(false);
    setPendingEngine(null);
  };

  /** Follow-up: hand a structured query result to the Analyst for narrative. */
  const explainResult = (msg: InsightMsg) => {
    if (!msg.query || pending) return;
    const summary = JSON.stringify(msg.query.result ?? {}).slice(0, 1500);
    const q = `Please explain this result in plain language.\nQuestion: "${msg.question ?? ""}"\nResult: ${summary}`;
    // Route straight to the Analyst — this is explicitly conversational.
    sendingRef.current = true;
    setPending(true);
    setPendingEngine("analyst");
    pushUser("Explain this result");
    void askAnalyst(q, sessionId, clampTopK(topK, 10), "explicit explain request").finally(() => {
      sendingRef.current = false;
      setPending(false);
      setPendingEngine(null);
    });
  };

  const loadOlder = async () => {
    if (!sessionId || !nextBeforeId || loadingOlder) return;
    setLoadingOlder(true);
    try {
      await loadHistory(sessionId, nextBeforeId, true);
    } catch {
      /* keep existing messages */
    } finally {
      setLoadingOlder(false);
    }
  };

  const copyMessage = (msg: InsightMsg) => {
    const parts: string[] = [];
    if (msg.text) parts.push(msg.text);
    if (msg.pendingReason) parts.push(msg.pendingReason);
    if (msg.query) parts.push(JSON.stringify(msg.query.result ?? {}, null, 2));
    msg.evidence?.forEach((e, i) => parts.push(`[Evidence ${i + 1}] ${e.text}`));
    navigator.clipboard?.writeText(parts.join("\n\n") || msg.text || "");
  };

  return (
    <>
      <div className="insights-sidebar">
        <KnowledgePanel datasetId={datasetId} />
      </div>

      <section className="panel chat-panel analyst-chat">
        <header className="endpoint-head">
          <div>
            <SourceBadge label="AI Insights" />
            <span
              className={`source-badge ${datasetVersion === "cleaned" ? "source-cleaned" : "source-original"}`}
            >
              Source: {datasetVersionLabel(datasetVersion)}
            </span>
          </div>
          <div className="chat-header-actions">
            <button
              className="icon-button"
              aria-label={historyOpen ? "Hide conversations" : "Show conversations"}
              aria-pressed={historyOpen}
              onClick={() => setHistoryOpen((v) => !v)}
            >
              <History size={16} />
            </button>
            <button
              className="icon-button"
              onClick={newConversation}
              disabled={!sessionId && !messages.length}
              aria-label="New conversation"
              title="New conversation"
            >
              <MessageSquarePlus size={16} />
            </button>
          </div>
        </header>

        <div className="chat-main">
          {historyOpen && (
            <aside className="chat-history-panel">
              {datasetId ? (
                <SessionSidebar
                  embedded
                  datasetId={datasetId}
                  activeId={sessionId}
                  onSelect={selectSession}
                  onNew={newConversation}
                />
              ) : (
                <section className="session-sidebar embedded">
                  <div className="session-sidebar-head">
                    <span className="session-sidebar-title">
                      <History size={14} /> Conversations
                    </span>
                    <button
                      className="icon-button"
                      aria-label="Close conversations"
                      onClick={() => setHistoryOpen(false)}
                    >
                      <X size={15} />
                    </button>
                  </div>
                  <div className="session-list">
                    {sessions.length === 0 ? (
                      <p className="result-note">No saved conversations yet.</p>
                    ) : (
                      sessions.map((session) => (
                        <button
                          key={`${session.datasetId}:${session.id}`}
                          className={`session-item ${session.id === sessionId ? "active" : ""}`}
                          onClick={() => void selectSession(session)}
                        >
                          <span className="session-title">{session.title}</span>
                        </button>
                      ))
                    )}
                  </div>
                </section>
              )}
            </aside>
          )}
          <div className="chat-main-col">
            <div className="chat-messages analyst-messages" aria-live="polite">
              {loadingHistory ? (
                <div className="endpoint-loading">
                  <Loader2 size={18} className="spin" /> Loading conversation…
                </div>
              ) : (
                <>
                  {nextBeforeId && (
                    <button
                      className="secondary-button load-older"
                      onClick={loadOlder}
                      disabled={loadingOlder}
                    >
                      {loadingOlder ? (
                        <Loader2 size={14} className="spin" />
                      ) : (
                        <History size={14} />
                      )}
                      Load earlier messages
                    </button>
                  )}
                  {historyError && <p className="result-error">{historyError}</p>}
                  {messages.length === 0 && !historyError && (
                    <div className="chat-empty">
                      <Bot size={28} />
                      <p>
                        Ask anything about this dataset — analytical questions are answered by the
                        query engine, evidence requests by vector search, and everything else by the
                        AI Analyst.
                      </p>
                      <div className="suggested-questions">
                        {SUGGESTED.map((q) => (
                          <button key={q} className="suggested-chip" onClick={() => void send(q)}>
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {messages.map((msg) => (
                    <div key={msg.id} className={`analyst-msg ${msg.role}`}>
                      <div className="chat-avatar">
                        {msg.role === "user" ? <User size={15} /> : <Bot size={15} />}
                      </div>
                      <div className="analyst-bubble">
                        {msg.role === "assistant" ? (
                          <>
                            {msg.source && (
                              <SourceBadge label={SOURCE_LABELS[msg.source] ?? msg.source} />
                            )}
                            {msg.text && (
                              <div
                                className="md-answer"
                                dangerouslySetInnerHTML={{ __html: renderMarkdown(msg.text) }}
                              />
                            )}
                            {msg.pendingReason && (
                              <p className="result-note pending-note">
                                <Info size={13} /> {msg.pendingReason}
                              </p>
                            )}
                            {msg.query && (
                              <QueryResultView
                                answer={msg.query}
                                onExplain={() => explainResult(msg)}
                              />
                            )}
                            {msg.evidence && msg.evidence.length > 0 && (
                              <div className="evidence-list">
                                <p className="evidence-label">
                                  Retrieved evidence ({msg.evidence.length})
                                </p>
                                {msg.evidence.map((e, i) => (
                                  <EvidenceCard key={e.id} e={e} index={i} />
                                ))}
                              </div>
                            )}
                            {msg.source === "rag" &&
                              !msg.evidence?.length &&
                              !msg.text &&
                              !msg.pendingReason && (
                                <p className="result-note">No matching evidence found.</p>
                              )}
                            {msg.error && <p className="result-error">{msg.error}</p>}
                            {msg.routeReason && (
                              <p className="result-note route-note">
                                Routed to {SOURCE_LABELS[msg.source ?? "analyst"]} —{" "}
                                {msg.routeReason}
                              </p>
                            )}
                            <button
                              className="icon-button copy-msg"
                              aria-label="Copy response"
                              onClick={() => copyMessage(msg)}
                            >
                              <Copy size={14} />
                            </button>
                          </>
                        ) : (
                          <p>{msg.text}</p>
                        )}
                      </div>
                    </div>
                  ))}
                  {pending && (
                    <div className="analyst-msg assistant">
                      <div className="chat-avatar">
                        <Bot size={15} />
                      </div>
                      <div className="analyst-bubble">
                        <p className="result-note">
                          <Loader2 size={12} className="spin" />{" "}
                          {pendingEngine === "query"
                            ? "Running query…"
                            : pendingEngine === "rag"
                              ? "Searching the index…"
                              : "Analyzing…"}
                        </p>
                      </div>
                    </div>
                  )}
                </>
              )}
              <div ref={bottomRef} />
            </div>

            <ChatInputBar
              topK={topK}
              setTopK={setTopK}
              input={input}
              setInput={setInput}
              pending={pending}
              disabled={!configured}
              datasetSelected={!!datasetId}
              placeholder={
                datasetId
                  ? "Ask about this dataset — analytics, evidence, or anything…"
                  : "Select a dataset to start chatting"
              }
              onSubmit={() => void send(input)}
            />
          </div>
        </div>
      </section>
    </>
  );
}

/* ---------- page ---------- */

export function InsightsPage() {
  const backend = useBackend();
  const { configured, datasets } = backend;
  const queryClient = useQueryClient();
  const [connectOpen, setConnectOpen] = useState(() => !getApiConfig().token);
  const [datasetId, setDatasetId] = usePersistentState("page-state:insights:dataset", "");
  const selectedDataset = datasetId;
  const [datasetVersion, setDatasetVersion] = useDatasetVersion(datasetId);
  const datasetSource = useDatasetSource(datasetId);

  return (
    <>
      <PageTitle
        label="AI INSIGHTS"
        title="AI Insights"
        description="One chat for your dataset — analytical questions go to the query engine, evidence requests to vector search, and everything else to the AI Analyst."
      >
        <div className="heading-actions">
          <AuthButton onSignIn={() => setConnectOpen(true)} />
        </div>
      </PageTitle>

      {!configured && (
        <div className="connection-strip">
          <span>
            <PlugZap size={17} />
            <strong>Not signed in.</strong> Sign in to use AI Insights.
          </span>
          <button className="secondary-button" onClick={() => setConnectOpen(true)}>
            Sign in <ArrowRight size={15} />
          </button>
        </div>
      )}

      <div className="tool-toolbar">
        <div>
          <Database size={17} />
          <Select value={selectedDataset} onValueChange={setDatasetId} disabled={!datasets.length}>
            <SelectTrigger
              className={`dataset-select ${selectedDataset ? "has-value" : ""}`}
              aria-label="Select dataset"
            >
              <SelectValue
                placeholder={backend.datasetsPending ? "Loading datasets…" : "Select a dataset"}
              />
            </SelectTrigger>
            <SelectContent>
              {datasets.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className={`status-dot ${selectedDataset ? "ok" : "neutral"}`} />
          <DatasetSourceBadge datasetId={selectedDataset} version={datasetVersion} />
          {selectedDataset && (
            <DatasetVersionSelector
              datasetId={selectedDataset}
              value={datasetVersion}
              onChange={setDatasetVersion}
              hasCleaned={datasetSource.hasCleaned}
              loading={datasetSource.loading}
            />
          )}
          <span>Questions are routed automatically — analytics, evidence or conversation</span>
        </div>
        <div className="toolbar-actions">
          <button
            className="secondary-button"
            onClick={() => {
              backend.refresh();
              queryClient.invalidateQueries({ queryKey: ["chat-sessions"] });
              queryClient.invalidateQueries({ queryKey: ["rag-status"] });
            }}
            disabled={!configured}
          >
            <RefreshCw size={15} /> Refresh
          </button>
        </div>
      </div>

      <div className="analyst-layout">
        <InsightsChat
          key={`${selectedDataset || "no-dataset"}:${datasetVersion}`}
          datasetId={selectedDataset}
          configured={configured}
          datasetVersion={datasetVersion}
          datasets={datasets}
        />
      </div>

      <div className="tool-info">
        <Info size={16} />
        <span>
          <AlertTriangle size={14} style={{ verticalAlign: "-2px", marginRight: 4 }} />
          Ask anything about your dataset — questions are answered automatically with the best
          available analysis, evidence search, or AI response.
        </span>
      </div>

      <ConnectDialog open={connectOpen} onOpenChange={setConnectOpen} />
    </>
  );
}
