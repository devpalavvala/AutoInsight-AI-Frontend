import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Check,
  Copy,
  Database,
  Eraser,
  FileSearch,
  History,
  Info,
  Loader2,
  MessageSquarePlus,
  PlugZap,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import { getApiConfig } from "@/lib/api/client";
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
import { useRefreshOnActivate } from "../use-activate-refresh";

/* ---------- shared types ---------- */

type Mode = "analyst" | "evidence" | "query";

const MODES: { key: Mode; label: string; hint: string }[] = [
  {
    key: "analyst",
    label: "AI Analyst",
    hint: "Conversational answers via the backend AI pipeline",
  },
  { key: "evidence", label: "Dataset evidence", hint: "Retrieved passages from the vector index" },
  { key: "query", label: "Query engine", hint: "Deterministic dataset analytics" },
];

const SUGGESTED_ANALYST = [
  "Summarize this dataset and its key columns",
  "What are the main trends in the data?",
  "Which columns have the strongest relationships?",
  "Are there any data quality issues I should know about?",
];

const SUGGESTED_EVIDENCE = [
  "Summarize the columns and data types in this dataset",
  "What are the most common values in each column?",
  "Are there missing values or duplicates?",
  "What trends or patterns appear in the data?",
];

const SUGGESTED_QUERY = [
  "How many rows are in this dataset?",
  "List the columns",
  "How many missing values are there?",
  "What is the overview of this dataset?",
];

function clampTopK(raw: string): number {
  return Math.min(20, Math.max(1, parseInt(raw, 10) || 5));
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

/* ---------- analyst: session sidebar ---------- */

function SessionSidebar({
  datasetId,
  activeId,
  onSelect,
  onNew,
}: {
  datasetId: string;
  activeId: string | null;
  onSelect: (s: ChatSession) => void;
  onNew: () => void;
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
    <aside className="panel session-sidebar">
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
              “{pendingDelete?.title}” and all of its messages will be permanently deleted from the
              backend. This cannot be undone.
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
    </aside>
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
  placeholder,
  onSubmit,
}: {
  topK: string;
  setTopK: (v: string) => void;
  input: string;
  setInput: (v: string) => void;
  pending: boolean;
  disabled?: boolean;
  placeholder: string;
  onSubmit: () => void;
}) {
  return (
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
  );
}

/* ---------- analyst mode ---------- */

interface AnalystMsg {
  id: string;
  role: "user" | "assistant";
  text: string;
}

function turnsToMessages(turns: HistoryTurn[]): AnalystMsg[] {
  const msgs: AnalystMsg[] = [];
  for (const t of turns) {
    if (t.question) msgs.push({ id: `${t.id}-q`, role: "user", text: t.question });
    if (t.reply) msgs.push({ id: `${t.id}-a`, role: "assistant", text: t.reply });
  }
  return msgs;
}

function AnalystMessage({ msg }: { msg: AnalystMsg }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className={`analyst-msg ${msg.role}`}>
      <div className="chat-avatar">
        {msg.role === "user" ? <User size={15} /> : <Bot size={15} />}
      </div>
      <div className="analyst-bubble">
        {msg.role === "assistant" ? (
          <>
            <SourceBadge label="AI Analyst" />
            <div
              className="md-answer"
              dangerouslySetInnerHTML={{ __html: renderMarkdown(msg.text) }}
            />
          </>
        ) : (
          <p>{msg.text}</p>
        )}
        {msg.role === "assistant" && (
          <button
            className="icon-button copy-msg"
            aria-label="Copy response"
            onClick={() => {
              navigator.clipboard?.writeText(msg.text).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              });
            }}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
          </button>
        )}
      </div>
    </div>
  );
}

function AnalystChat({
  datasetId,
  configured,
  sessionId,
  setSessionId,
}: {
  datasetId: string;
  configured: boolean;
  sessionId: string | null;
  setSessionId: (id: string | null) => void;
}) {
  const queryClient = useQueryClient();
  const [messages, setMessages] = useState<AnalystMsg[]>([]);
  const [input, setInput] = useState("");
  const [topK, setTopK] = useState("5");
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [nextBeforeId, setNextBeforeId] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const sendingRef = useRef(false);
  const msgId = useRef(0);

  // Reset conversation state whenever the dataset changes.
  useEffect(() => {
    setSessionId(null);
    setMessages([]);
    setNextBeforeId(null);
    setHistoryError("");
  }, [datasetId, setSessionId]);

  // Auto-scroll to newest message.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, loadingHistory]);

  const loadHistory = async (sid: string, beforeId?: string, prepend = false) => {
    const page = await getHistory(datasetId, sid, { limit: 30, beforeId });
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

  const askMutation = useMutation({
    mutationFn: ({ question, sid, k }: { question: string; sid: string | null; k: number }) =>
      askDataset(datasetId, question, { sessionId: sid, topK: k }),
    onSuccess: (result) => {
      setMessages((m) => [
        ...m,
        { id: `a-${++msgId.current}`, role: "assistant", text: result.reply },
      ]);
      setSessionId(result.sessionId);
      queryClient.invalidateQueries({ queryKey: ["chat-sessions", datasetId] });
    },
    onError: (error, vars) => {
      const message = error instanceof Error ? error.message : "Request failed.";
      // A stale/deleted session id 404s — retry once as a fresh conversation
      // instead of leaving every subsequent message broken.
      if (vars.sid && /session not found/i.test(message)) {
        setSessionId(null);
        setNextBeforeId(null);
        askMutation.mutate({ question: vars.question, sid: null, k: vars.k });
        return;
      }
      setMessages((m) => [
        ...m,
        {
          id: `err-${++msgId.current}`,
          role: "assistant",
          text: `⚠️ ${message} Your question was not resent — you can try again.`,
        },
      ]);
    },
    onSettled: () => {
      sendingRef.current = false;
    },
  });

  const send = (question: string) => {
    const q = question.trim();
    if (!q || askMutation.isPending || sendingRef.current) return;
    const k = clampTopK(topK);
    sendingRef.current = true;
    setMessages((m) => [...m, { id: `u-${++msgId.current}`, role: "user", text: q }]);
    setInput("");
    askMutation.mutate({ question: q, sid: sessionId, k });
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

  return (
    <>
      <SessionSidebar
        datasetId={datasetId}
        activeId={sessionId}
        onSelect={selectSession}
        onNew={newConversation}
      />
      <section className="panel chat-panel analyst-chat">
        <header className="endpoint-head">
          <div>
            <SourceBadge label="AI Analyst" />
            <h3 className="endpoint-title">{sessionId ? "Conversation" : "New conversation"}</h3>
          </div>
          <button
            className="secondary-button"
            onClick={newConversation}
            disabled={!sessionId && !messages.length}
          >
            <MessageSquarePlus size={15} /> New conversation
          </button>
        </header>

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
                  {loadingOlder ? <Loader2 size={14} className="spin" /> : <History size={14} />}
                  Load earlier messages
                </button>
              )}
              {historyError && <p className="result-error">{historyError}</p>}
              {messages.length === 0 && !historyError && (
                <div className="chat-empty">
                  <Bot size={28} />
                  <p>
                    Ask anything about this dataset — the analyst answers using your backend's AI
                    pipeline.
                  </p>
                  <div className="suggested-questions">
                    {SUGGESTED_ANALYST.map((q) => (
                      <button key={q} className="suggested-chip" onClick={() => send(q)}>
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {messages.map((m) => (
                <AnalystMessage key={m.id} msg={m} />
              ))}
              {askMutation.isPending && (
                <div className="analyst-msg assistant">
                  <div className="chat-avatar">
                    <Bot size={15} />
                  </div>
                  <div className="analyst-bubble">
                    <p className="result-note">
                      <Loader2 size={12} className="spin" /> Analyzing…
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
          pending={askMutation.isPending}
          disabled={!configured}
          placeholder="Ask the analyst about this dataset…"
          onSubmit={() => send(input)}
        />
      </section>
    </>
  );
}

/* ---------- evidence mode ---------- */

interface EvidenceMsg {
  id: string;
  role: "user" | "assistant";
  question: string;
  answerText: string | null;
  pendingReason: string | null;
  evidence: Evidence[];
  error?: string;
}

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

function EvidenceChat({ datasetId, configured }: { datasetId: string; configured: boolean }) {
  const [messages, setMessages] = useState<EvidenceMsg[]>([]);
  const [input, setInput] = useState("");
  const [topK, setTopK] = useState("5");
  const bottomRef = useRef<HTMLDivElement>(null);
  const idRef = useRef(0);

  useEffect(() => {
    setMessages([]);
  }, [datasetId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const ask = useMutation({
    mutationFn: async ({ question, k }: { question: string; k: number }) => {
      const raw = await searchDataset(datasetId, question, k);
      const evidence = normalizeEvidence(raw);
      const answer = await assistantService.answer(question, evidence);
      return { evidence, answer };
    },
    onSuccess: (data, vars) => {
      setMessages((m) => [
        ...m,
        {
          id: `a-${++idRef.current}`,
          role: "assistant",
          question: vars.question,
          answerText: data.answer.text,
          pendingReason: data.answer.pendingReason ?? null,
          evidence: data.evidence,
        },
      ]);
    },
    onError: (error, vars) => {
      setMessages((m) => [
        ...m,
        {
          id: `a-${++idRef.current}`,
          role: "assistant",
          question: vars.question,
          answerText: null,
          pendingReason: null,
          evidence: [],
          error: error instanceof Error ? error.message : "Search failed",
        },
      ]);
    },
  });

  const send = (question: string) => {
    const q = question.trim();
    if (!q || ask.isPending) return;
    const k = clampTopK(topK);
    setMessages((m) => [
      ...m,
      {
        id: `u-${++idRef.current}`,
        role: "user",
        question: q,
        answerText: null,
        pendingReason: null,
        evidence: [],
      },
    ]);
    setInput("");
    ask.mutate({ question: q, k });
  };

  const clear = () => setMessages([]);

  return (
    <section className="panel chat-panel">
      <header className="endpoint-head">
        <div>
          <SourceBadge label="RAG evidence" />
          <h3 className="endpoint-title">Ask your dataset</h3>
        </div>
        <div className="chat-actions">
          <button className="secondary-button" onClick={clear} disabled={!messages.length}>
            <MessageSquarePlus size={15} /> New conversation
          </button>
          <button
            className="icon-button"
            aria-label="Clear conversation"
            onClick={clear}
            disabled={!messages.length}
          >
            <Eraser size={15} />
          </button>
        </div>
      </header>

      <div className="chat-messages" aria-live="polite">
        {messages.length === 0 ? (
          <div className="chat-empty">
            <FileSearch size={28} />
            <p>
              Ask questions about this dataset. The assistant retrieves evidence from its vector
              index — for generated answers and saved conversations use the AI Analyst mode.
            </p>
            <div className="suggested-questions">
              {SUGGESTED_EVIDENCE.map((q) => (
                <button key={q} className="suggested-chip" onClick={() => send(q)}>
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={`chat-msg ${msg.role}`}>
              <div className="chat-avatar">
                {msg.role === "user" ? <User size={15} /> : <Bot size={15} />}
              </div>
              <div className="chat-body">
                <p className="chat-question">{msg.question}</p>
                {msg.role === "assistant" && (
                  <div className="chat-answer">
                    {msg.error ? (
                      <p className="result-error">{msg.error}</p>
                    ) : (
                      <>
                        {msg.answerText ? (
                          <div
                            className="md-answer"
                            dangerouslySetInnerHTML={{ __html: renderMarkdown(msg.answerText) }}
                          />
                        ) : msg.pendingReason ? (
                          <p className="result-note pending-note">
                            <Info size={13} /> {msg.pendingReason}
                          </p>
                        ) : null}
                        {msg.evidence.length > 0 && (
                          <div className="evidence-list">
                            <p className="evidence-label">
                              Retrieved evidence ({msg.evidence.length})
                            </p>
                            {msg.evidence.map((e, i) => (
                              <EvidenceCard key={e.id} e={e} index={i} />
                            ))}
                          </div>
                        )}
                        {!msg.error && msg.evidence.length === 0 && !msg.answerText && (
                          <p className="result-note">
                            No matching evidence returned by the backend.
                          </p>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))
        )}
        {ask.isPending && messages[messages.length - 1]?.role === "user" && (
          <div className="chat-msg assistant">
            <div className="chat-avatar">
              <Bot size={15} />
            </div>
            <div className="chat-body">
              <p className="result-note">
                <Loader2 size={12} className="spin" /> Searching the vector index…
              </p>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <ChatInputBar
        topK={topK}
        setTopK={setTopK}
        input={input}
        setInput={setInput}
        pending={ask.isPending}
        disabled={!configured}
        placeholder="Ask a question about this dataset…"
        onSubmit={() => send(input)}
      />
    </section>
  );
}

/* ---------- query engine mode ---------- */

interface QueryMsg {
  id: string;
  role: "user" | "assistant";
  question: string;
  answer: QueryAnswer | null;
  error?: string;
}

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

function QueryResultView({ answer }: { answer: QueryAnswer }) {
  const { result, source, intent, detectedColumns } = answer;

  // RAG fallback: the engine did not recognize the question as analytics and
  // delegated to vector search — render the retrieved evidence honestly.
  if (source === "rag") {
    const evidence = normalizeEvidence(result);
    return (
      <div className="evidence-list">
        <p className="evidence-label">
          RAG fallback — knowledge search ({evidence.length} passages)
        </p>
        {evidence.length === 0 ? (
          <p className="result-note">No matching evidence returned by the backend.</p>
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
      {overviewStats(result).length === 0 && scalars.length > 0 && !agg && !group && (
        <StatGrid stats={scalars} />
      )}

      {!agg &&
        !correlation &&
        !missing &&
        !group &&
        !unique &&
        columns.length === 0 &&
        overview.length === 0 &&
        scalars.length === 0 && <ResultView data={result} />}
    </div>
  );
}

function QueryChat({ datasetId, configured }: { datasetId: string; configured: boolean }) {
  const [messages, setMessages] = useState<QueryMsg[]>([]);
  const [input, setInput] = useState("");
  const [topK, setTopK] = useState("5");
  const bottomRef = useRef<HTMLDivElement>(null);
  const idRef = useRef(0);

  useEffect(() => {
    setMessages([]);
  }, [datasetId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const ask = useMutation({
    mutationFn: ({ question, k }: { question: string; k: number }) =>
      runDatasetQuery(datasetId, question, k),
    onSuccess: (answer, vars) => {
      setMessages((m) => [
        ...m,
        {
          id: `a-${++idRef.current}`,
          role: "assistant",
          question: vars.question,
          answer,
        },
      ]);
    },
    onError: (error, vars) => {
      setMessages((m) => [
        ...m,
        {
          id: `a-${++idRef.current}`,
          role: "assistant",
          question: vars.question,
          answer: null,
          error: error instanceof Error ? error.message : "Query failed",
        },
      ]);
    },
  });

  const send = (question: string) => {
    const q = question.trim();
    if (!q || ask.isPending) return;
    const k = clampTopK(topK);
    setMessages((m) => [
      ...m,
      { id: `u-${++idRef.current}`, role: "user", question: q, answer: null },
    ]);
    setInput("");
    ask.mutate({ question: q, k });
  };

  const clear = () => setMessages([]);

  return (
    <section className="panel chat-panel">
      <header className="endpoint-head">
        <div>
          <SourceBadge label="Query engine" />
          <h3 className="endpoint-title">Ask your dataset</h3>
        </div>
        <div className="chat-actions">
          <button className="secondary-button" onClick={clear} disabled={!messages.length}>
            <MessageSquarePlus size={15} /> New conversation
          </button>
          <button
            className="icon-button"
            aria-label="Clear conversation"
            onClick={clear}
            disabled={!messages.length}
          >
            <Eraser size={15} />
          </button>
        </div>
      </header>

      <div className="chat-messages" aria-live="polite">
        {messages.length === 0 ? (
          <div className="chat-empty">
            <Search size={28} />
            <p>
              Ask analytical questions about this dataset — counts, columns, missing values,
              duplicates, averages, correlations and group-bys are computed deterministically.
              For aggregations, name a real column (e.g. "average of Sales"). Unrecognized
              questions fall back to RAG inside the backend.
            </p>
            <div className="suggested-questions">
              {SUGGESTED_QUERY.map((q) => (
                <button key={q} className="suggested-chip" onClick={() => send(q)}>
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={`chat-msg ${msg.role}`}>
              <div className="chat-avatar">
                {msg.role === "user" ? <User size={15} /> : <Bot size={15} />}
              </div>
              <div className="chat-body">
                <p className="chat-question">{msg.question}</p>
                {msg.role === "assistant" && (
                  <div className="chat-answer">
                    {msg.error ? (
                      <p className="result-error">{msg.error}</p>
                    ) : msg.answer ? (
                      <>
                        <SourceBadge
                          label={
                            msg.answer.source === "rag"
                              ? "RAG fallback"
                              : msg.answer.source === "pandas"
                                ? "Query engine"
                                : "Query engine"
                          }
                        />
                        <QueryResultView answer={msg.answer} />
                      </>
                    ) : null}
                  </div>
                )}
              </div>
            </div>
          ))
        )}
        {ask.isPending && messages[messages.length - 1]?.role === "user" && (
          <div className="chat-msg assistant">
            <div className="chat-avatar">
              <Bot size={15} />
            </div>
            <div className="chat-body">
              <p className="result-note">
                <Loader2 size={12} className="spin" /> Running query…
              </p>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <ChatInputBar
        topK={topK}
        setTopK={setTopK}
        input={input}
        setInput={setInput}
        pending={ask.isPending}
        disabled={!configured}
        placeholder="Ask an analytical question about this dataset…"
        onSubmit={() => send(input)}
      />
    </section>
  );
}

/* ---------- page ---------- */

export function InsightsPage() {
  const backend = useBackend();
  const { configured, datasets } = backend;
  const queryClient = useQueryClient();
  useRefreshOnActivate("/insights", ["chat-sessions", "rag-status"]);
  const [connectOpen, setConnectOpen] = useState(() => !getApiConfig().token);
  const [datasetId, setDatasetId] = useState("");
  const selectedDataset = datasetId || datasets[0]?.id || "";
  const [mode, setMode] = useState<Mode>("analyst");
  const [sessionId, setSessionId] = useState<string | null>(null);

  const activeMode = MODES.find((m) => m.key === mode) ?? MODES[0]!;

  return (
    <>
      <PageTitle
        label="AI INSIGHTS"
        title="AI Insights"
        description="One workspace for conversational analysis, dataset evidence and deterministic queries — powered by your FastAPI backend."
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
            <SelectTrigger className="dataset-select" aria-label="Select dataset">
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
          <span className="status-dot neutral" />
          <span>{activeMode.hint}</span>
        </div>
        <div className="toolbar-actions">
          <div className="dataset-tabs" role="tablist" aria-label="Answer mode">
            {MODES.map((m) => (
              <button
                key={m.key}
                type="button"
                role="tab"
                aria-selected={mode === m.key}
                className={`dataset-tab ${mode === m.key ? "active" : ""}`}
                onClick={() => setMode(m.key)}
              >
                {m.label}
              </button>
            ))}
          </div>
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

      {selectedDataset ? (
        <div className="analyst-layout">
          {/* Panels stay mounted (hidden when inactive) so conversations and
              results survive mode switches. */}
          <div style={{ display: mode === "analyst" ? "contents" : "none" }}>
            <AnalystChat
              datasetId={selectedDataset}
              configured={configured}
              sessionId={sessionId}
              setSessionId={setSessionId}
            />
          </div>
          <div style={{ display: mode === "evidence" ? "contents" : "none" }}>
            <KnowledgePanel datasetId={selectedDataset} />
            <EvidenceChat datasetId={selectedDataset} configured={configured} />
          </div>
          <div className="insights-full" style={{ display: mode === "query" ? undefined : "none" }}>
            <QueryChat datasetId={selectedDataset} configured={configured} />
          </div>
        </div>
      ) : (
        <section className="panel large-empty tool-empty">
          <span className="empty-icon">
            <Sparkles size={30} />
          </span>
          <h2>No dataset selected</h2>
          <p>Choose a dataset above to start asking questions.</p>
        </section>
      )}

      <div className="tool-info">
        <Info size={16} />
        <span>
          <AlertTriangle size={14} style={{ verticalAlign: "-2px", marginRight: 4 }} />
          All requests go through your authenticated FastAPI backend. Analyst conversations are
          stored server-side per dataset; evidence and query modes run on demand.
        </span>
      </div>

      <ConnectDialog open={connectOpen} onOpenChange={setConnectOpen} />
    </>
  );
}
