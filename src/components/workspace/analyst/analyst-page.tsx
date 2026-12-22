import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { renderMarkdown } from "@/lib/markdown";
import { useRefreshOnActivate } from "../use-activate-refresh";

/* ---------- message model ---------- */

interface ChatMsg {
  id: string;
  role: "user" | "assistant";
  text: string;
}

function turnsToMessages(turns: HistoryTurn[]): ChatMsg[] {
  const msgs: ChatMsg[] = [];
  for (const t of turns) {
    if (t.question) msgs.push({ id: `${t.id}-q`, role: "user", text: t.question });
    if (t.reply) msgs.push({ id: `${t.id}-a`, role: "assistant", text: t.reply });
  }
  return msgs;
}

const SUGGESTED = [
  "Summarize this dataset and its key columns",
  "What are the main trends in the data?",
  "Which columns have the strongest relationships?",
  "Are there any data quality issues I should know about?",
];

/* ---------- session sidebar ---------- */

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
        <h3>
          <History size={15} /> Conversations
        </h3>
        <button className="primary-button session-new" onClick={onNew}>
          <MessageSquarePlus size={15} /> New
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

/* ---------- chat ---------- */

function MessageBubble({ msg }: { msg: ChatMsg }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className={`analyst-msg ${msg.role}`}>
      <div className="chat-avatar">
        {msg.role === "user" ? <User size={15} /> : <Bot size={15} />}
      </div>
      <div className="analyst-bubble">
        {msg.role === "assistant" ? (
          <div
            className="md-answer"
            dangerouslySetInnerHTML={{ __html: renderMarkdown(msg.text) }}
          />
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

export function AnalystPage() {
  const backend = useBackend();
  const { configured, datasets } = backend;
  const queryClient = useQueryClient();
  useRefreshOnActivate("/analyst", ["chat-sessions"]);
  const [connectOpen, setConnectOpen] = useState(() => !getApiConfig().token);
  const [datasetId, setDatasetId] = useState("");
  const selectedDataset = datasetId || datasets[0]?.id || "";

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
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
  }, [selectedDataset]);

  // Auto-scroll to newest message.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, loadingHistory]);

  const loadHistory = async (sid: string, beforeId?: string, prepend = false) => {
    const page = await getHistory(selectedDataset, sid, { limit: 30, beforeId });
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
      askDataset(selectedDataset, question, { sessionId: sid, topK: k }),
    onSuccess: (result, vars) => {
      setMessages((m) => [
        ...m,
        { id: `a-${++msgId.current}`, role: "assistant", text: result.reply },
      ]);
      setSessionId(result.sessionId);
      // Refresh the saved-conversation list after a successful response.
      queryClient.invalidateQueries({ queryKey: ["chat-sessions", selectedDataset] });
      void vars;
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
      // Surface the failure without resending the question.
      setMessages((m) => [
        ...m,
        {
          id: `err-${++msgId.current}`,
          role: "assistant",
          text: `⚠️ ${message} Your question was not resent — you can try again.`,
        },
      ]);
      void vars;
    },
    onSettled: () => {
      sendingRef.current = false;
    },
  });

  const send = (question: string) => {
    const q = question.trim();
    if (!q || !selectedDataset || askMutation.isPending || sendingRef.current) return;
    const k = Math.min(10, Math.max(1, parseInt(topK, 10) || 5));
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
      <PageTitle
        label="AI ANALYST"
        title="AI Analyst"
        description="Conversational analysis grounded in your dataset — powered by your FastAPI backend."
      >
        <div className="heading-actions">
          <AuthButton onSignIn={() => setConnectOpen(true)} />
        </div>
      </PageTitle>

      {!configured && (
        <div className="connection-strip">
          <span>
            <PlugZap size={17} />
            <strong>Not signed in.</strong> Sign in to use the AI Analyst.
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
          <span>{sessionId ? "Saved conversation" : "New conversation"}</span>
        </div>
        <div className="toolbar-actions">
          <button
            className="secondary-button"
            onClick={() => {
              backend.refresh();
              queryClient.invalidateQueries({ queryKey: ["chat-sessions"] });
            }}
            disabled={!configured}
          >
            <RefreshCw size={15} /> Refresh
          </button>
        </div>
      </div>

      {selectedDataset ? (
        <div className="analyst-layout">
          <SessionSidebar
            datasetId={selectedDataset}
            activeId={sessionId}
            onSelect={selectSession}
            onNew={newConversation}
          />

          <section className="panel chat-panel analyst-chat">
            <header className="endpoint-head">
              <div>
                <span className="method-badge">
                  <Sparkles size={11} style={{ verticalAlign: "-1px" }} /> ANALYST
                </span>
                <h3 className="endpoint-title">
                  {sessionId ? "Conversation" : "New conversation"}
                </h3>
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
                        Ask anything about this dataset — the analyst answers using your backend's
                        AI pipeline.
                      </p>
                      <div className="suggested-questions">
                        {SUGGESTED.map((q) => (
                          <button key={q} className="suggested-chip" onClick={() => send(q)}>
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {messages.map((m) => (
                    <MessageBubble key={m.id} msg={m} />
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

            <form
              className="chat-input-bar"
              onSubmit={(e) => {
                e.preventDefault();
                send(input);
              }}
            >
              <div className="topk-field">
                <Label htmlFor="analyst-topk">Top K</Label>
                <Input
                  id="analyst-topk"
                  type="number"
                  min={1}
                  max={10}
                  value={topK}
                  onChange={(e) => setTopK(e.target.value)}
                  aria-label="Retrieval top-k"
                />
              </div>
              <Input
                className="chat-input"
                placeholder="Ask the analyst about this dataset…"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                maxLength={2000}
                aria-label="Question"
              />
              <button
                type="submit"
                className="primary-button send-button"
                disabled={!input.trim() || askMutation.isPending || !configured}
              >
                {askMutation.isPending ? (
                  <Loader2 size={16} className="spin" />
                ) : (
                  <Send size={16} />
                )}
                Send
              </button>
            </form>
          </section>
        </div>
      ) : (
        <section className="panel large-empty tool-empty">
          <span className="empty-icon">
            <Search size={30} />
          </span>
          <h2>No dataset selected</h2>
          <p>Choose a dataset above to start a conversation with the AI Analyst.</p>
        </section>
      )}

      <div className="tool-info">
        <Info size={16} />
        <span>
          <AlertTriangle size={14} style={{ verticalAlign: "-2px", marginRight: 4 }} />
          All requests go through your authenticated FastAPI backend. Conversations are stored
          server-side per dataset; deleting a conversation removes its stored turns.
        </span>
      </div>

      <ConnectDialog open={connectOpen} onOpenChange={setConnectOpen} />
    </>
  );
}
