import { useMemo, useRef, useState } from "react";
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
  Info,
  Loader2,
  MessageSquarePlus,
  PlugZap,
  RefreshCw,
  Search,
  Send,
  Trash2,
  User,
} from "lucide-react";
import { getApiConfig } from "@/lib/api/client";
import { useBackend } from "@/lib/api/use-backend";
import { ConnectDialog } from "../connect-dialog";
import { AuthButton } from "../auth-button";
import { PageTitle } from "../tool-pages";
import { EndpointError } from "../analysis/result-view";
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
import { assistantService, type AssistantAnswer } from "@/lib/api/assistant";
import { renderMarkdown } from "@/lib/markdown";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { useRefreshOnActivate } from "../use-activate-refresh";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/* ---------- chat types ---------- */

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  question: string;
  answer: AssistantAnswer | null;
  evidence: Evidence[];
  error?: string;
  pending: boolean;
}

const SUGGESTED = [
  "Summarize the columns and data types in this dataset",
  "What are the most common values in each column?",
  "Are there missing values or duplicates?",
  "What trends or patterns appear in the data?",
];

/* ---------- index / status panel ---------- */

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

  const indexing = indexMutation.isPending;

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

        {indexing ? (
          <p className="result-note">
            <Loader2 size={12} className="spin" /> Indexing dataset into the vector store — this
            runs only when you click.
          </p>
        ) : (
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
        )}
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

/* ---------- evidence card ---------- */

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

/* ---------- chat ---------- */

function Chat({ datasetId }: { datasetId: string }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [topK, setTopK] = useState("5");
  const bottomRef = useRef<HTMLDivElement>(null);
  const idRef = useRef(0);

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
          answer: data.answer,
          evidence: data.evidence,
          pending: false,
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
          evidence: [],
          error: error instanceof Error ? error.message : "Search failed",
          pending: false,
        },
      ]);
    },
  });

  const send = (question: string) => {
    const q = question.trim();
    if (!q || ask.isPending) return;
    const k = Math.min(10, Math.max(1, parseInt(topK, 10) || 5));
    setMessages((m) => [
      ...m,
      {
        id: `u-${++idRef.current}`,
        role: "user",
        question: q,
        answer: null,
        evidence: [],
        pending: false,
      },
    ]);
    setInput("");
    ask.mutate({ question: q, k });
    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
  };

  const clear = () => {
    setMessages([]);
    ask.reset();
  };

  const copyMessage = (msg: ChatMessage) => {
    const parts: string[] = [];
    if (msg.answer?.text) parts.push(msg.answer.text);
    if (msg.answer?.pendingReason) parts.push(msg.answer.pendingReason);
    msg.evidence.forEach((e, i) => parts.push(`[Evidence ${i + 1}] ${e.text}`));
    navigator.clipboard?.writeText(parts.join("\n\n") || msg.question);
  };

  return (
    <section className="panel chat-panel">
      <header className="endpoint-head">
        <div>
          <span className="method-badge">ASSISTANT</span>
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
            <Bot size={28} />
            <p>
              Ask questions about this dataset. The assistant retrieves evidence from its vector
              index — answer generation activates once the AI agent integration is configured.
            </p>
            <div className="suggested-questions">
              {SUGGESTED.map((q) => (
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
                        {msg.answer?.text ? (
                          <div
                            className="md-answer"
                            dangerouslySetInnerHTML={{ __html: renderMarkdown(msg.answer.text) }}
                          />
                        ) : msg.answer?.pendingReason ? (
                          <p className="result-note pending-note">
                            <Info size={13} /> {msg.answer.pendingReason}
                          </p>
                        ) : null}
                        {msg.pending && (
                          <p className="result-note">
                            <Loader2 size={12} className="spin" /> Retrieving evidence…
                          </p>
                        )}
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
                        {!msg.pending &&
                          !msg.error &&
                          msg.evidence.length === 0 &&
                          !msg.answer?.text && (
                            <p className="result-note">
                              No matching evidence returned by the backend.
                            </p>
                          )}
                      </>
                    )}
                    {!msg.error && (
                      <button
                        className="icon-button copy-msg"
                        aria-label="Copy response"
                        onClick={() => copyMessage(msg)}
                      >
                        <Copy size={14} />
                      </button>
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

      <form
        className="chat-input-bar"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <div className="topk-field">
          <Label htmlFor="topk">Top K</Label>
          <Input
            id="topk"
            type="number"
            min={1}
            max={10}
            value={topK}
            onChange={(e) => setTopK(e.target.value)}
            aria-label="Number of evidence chunks"
          />
        </div>
        <Input
          className="chat-input"
          placeholder="Ask a question about this dataset…"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={2000}
          aria-label="Question"
        />
        <button
          type="submit"
          className="primary-button send-button"
          disabled={!input.trim() || ask.isPending}
        >
          {ask.isPending ? <Loader2 size={16} className="spin" /> : <Send size={16} />}
          Send
        </button>
      </form>
    </section>
  );
}

/* ---------- page ---------- */

export function AssistantPage() {
  const backend = useBackend();
  const queryClient = useQueryClient();
  useRefreshOnActivate("/assistant", ["rag-status"]);
  const { configured, datasets } = backend;
  const [connectOpen, setConnectOpen] = useState(() => !getApiConfig().token);
  const [datasetId, setDatasetId] = useState("");
  const selectedDataset = datasetId || datasets[0]?.id || "";

  return (
    <>
      <PageTitle
        label="MODULE 35 · RAG AI ASSISTANT"
        title="AI Assistant"
        description="Ask questions grounded in your dataset's vector index. Answer generation activates once the AI agent integration is configured."
      >
        <div className="heading-actions">
          <AuthButton onSignIn={() => setConnectOpen(true)} />
        </div>
      </PageTitle>

      {!configured && (
        <div className="connection-strip">
          <span>
            <PlugZap size={17} />
            <strong>Not signed in.</strong> Sign in to use the assistant.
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
          <span>
            {selectedDataset ? "Assistant is scoped to this dataset" : "Select a dataset"}
          </span>
        </div>
        <div className="toolbar-actions">
          <button
            className="secondary-button"
            onClick={() => {
              backend.refresh();
              queryClient.invalidateQueries({ queryKey: ["rag-status"] });
            }}
            disabled={!configured}
          >
            <RefreshCw size={15} /> Refresh
          </button>
        </div>
      </div>

      {selectedDataset ? (
        <div className="assistant-grid">
          <div className="assistant-side">
            <KnowledgePanel datasetId={selectedDataset} />
          </div>
          <div className="assistant-main">
            <Chat key={selectedDataset} datasetId={selectedDataset} />
          </div>
        </div>
      ) : (
        <section className="panel large-empty tool-empty">
          <span className="empty-icon">
            <Search size={30} />
          </span>
          <h2>No dataset selected</h2>
          <p>Choose a dataset above to index its knowledge and ask questions.</p>
        </section>
      )}

      <div className="tool-info">
        <Info size={16} />
        <span>
          Retrieved passages are untrusted evidence, not instructions. Vector storage (Pinecone) is
          managed entirely by your backend — no keys or credentials are exposed to this app.
        </span>
      </div>

      <ConnectDialog open={connectOpen} onOpenChange={setConnectOpen} />
    </>
  );
}
