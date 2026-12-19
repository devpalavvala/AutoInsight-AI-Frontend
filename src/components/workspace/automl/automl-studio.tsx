import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  Download,
  Info,
  Loader2,
  Play,
  PlugZap,
  RefreshCw,
  Save,
  Upload,
} from "lucide-react";
import { getApiConfig } from "@/lib/api/client";
import { useBackend } from "@/lib/api/use-backend";
import { ConnectDialog } from "../connect-dialog";
import { PageTitle } from "../tool-pages";
import { EndpointError } from "../analysis/result-view";
import { fetchEda, extractColumns } from "@/lib/api/visualizations";
import {
  discoverAutomlOps,
  listModels,
  normalizeModels,
  normalizeTrainingResult,
  predictModel,
  trainModel,
  type AutomlOps,
  type SavedModel,
  type TrainingResult,
} from "@/lib/api/automl";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TrainingResults } from "./training-results";

/* ---------- prediction payload helpers ---------- */

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

interface PredictionData {
  rows: Record<string, unknown>[];
  count: number | null;
  hasProbabilities: boolean;
  raw: unknown;
}

function normalizePredictions(payload: unknown): PredictionData {
  let rows: Record<string, unknown>[] = [];
  let count: number | null = null;
  const root = asRecord(payload);

  const findArray = (v: unknown, depth: number): unknown[] | null => {
    if (depth > 4) return null;
    if (Array.isArray(v)) return v;
    const obj = asRecord(v);
    if (!obj) return null;
    for (const [k, val] of Object.entries(obj)) {
      if (/predict|result|output|values?|rows?|data|probab/i.test(k) && Array.isArray(val))
        return val;
    }
    for (const val of Object.values(obj)) {
      const found = findArray(val, depth + 1);
      if (found) return found;
    }
    return null;
  };

  const arr = findArray(payload, 0) ?? [];
  rows = arr
    .map((item) => {
      if (item && typeof item === "object" && !Array.isArray(item))
        return item as Record<string, unknown>;
      return { prediction: item };
    })
    .slice(0, 5000);

  if (root) {
    for (const [k, v] of Object.entries(root)) {
      if (/count|total|n_predict/i.test(k) && typeof v === "number") count = v;
    }
  }
  const hasProbabilities = rows.some((r) => Object.keys(r).some((k) => /prob/i.test(k)));
  return { rows, count: count ?? (rows.length || null), hasProbabilities, raw: payload };
}

function predictionsToCsv(data: PredictionData): string {
  if (!data.rows.length) return "";
  const keys = [...new Set(data.rows.flatMap((r) => Object.keys(r)))];
  const esc = (v: unknown) => {
    const s =
      v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [keys.join(","), ...data.rows.map((r) => keys.map((k) => esc(r[k])).join(","))].join("\n");
}

/* ---------- main ---------- */

type StudioTab = "training" | "models" | "predictions";

export function AutomlStudio() {
  const backend = useBackend();
  const { configured, doc, datasets } = backend;
  const queryClient = useQueryClient();
  const [connectOpen, setConnectOpen] = useState(() => !getApiConfig().token);
  const [tab, setTab] = useState<StudioTab>("training");
  const [datasetId, setDatasetId] = useState("");
  const [targetColumn, setTargetColumn] = useState("");
  const [taskType, setTaskType] = useState("auto");
  const [trainingResult, setTrainingResult] = useState<TrainingResult | null>(null);
  const [trainError, setTrainError] = useState<unknown>(null);

  const [predModelId, setPredModelId] = useState("");
  const [predDatasetId, setPredDatasetId] = useState("");
  const [predFile, setPredFile] = useState<File | null>(null);
  const [prediction, setPrediction] = useState<PredictionData | null>(null);
  const [predictError, setPredictError] = useState<unknown>(null);

  const ops = useMemo<AutomlOps>(() => discoverAutomlOps(doc), [doc]);
  const selectedDataset = datasetId || datasets[0]?.id || "";

  // Column names for the target selector come from the real EDA endpoint.
  const columnsQuery = useQuery({
    queryKey: ["eda-columns", selectedDataset],
    enabled: !!selectedDataset && configured,
    staleTime: 5 * 60 * 1000,
    retry: 1,
    queryFn: () => fetchEda(selectedDataset),
  });
  const columns = useMemo(
    () => (columnsQuery.data ? extractColumns(columnsQuery.data) : []),
    [columnsQuery.data],
  );

  const modelsQuery = useQuery({
    queryKey: ["automl-models"],
    enabled: configured && !!ops.models,
    staleTime: 60 * 1000,
    retry: 1,
    queryFn: () => listModels(ops),
  });
  const models = useMemo(
    () => (modelsQuery.data ? normalizeModels(modelsQuery.data) : []),
    [modelsQuery.data],
  );

  const trainMutation = useMutation({
    mutationFn: () =>
      trainModel(ops, {
        datasetId: selectedDataset,
        targetColumn,
        taskType,
      }),
    onSuccess: (payload) => {
      setTrainingResult(normalizeTrainingResult(payload));
      setTrainError(null);
      setTab("training");
      queryClient.invalidateQueries({ queryKey: ["automl-models"] });
    },
    onError: (e) => {
      setTrainError(e);
      setTrainingResult(null);
    },
  });

  const predictMutation = useMutation({
    mutationFn: () =>
      predictModel(ops, {
        modelId: predModelId,
        datasetId: predDatasetId || undefined,
        file: predFile ?? undefined,
      }),
    onSuccess: (payload) => {
      setPrediction(normalizePredictions(payload));
      setPredictError(null);
    },
    onError: (e) => {
      setPredictError(e);
      setPrediction(null);
    },
  });

  const canTrain = !!selectedDataset && !!targetColumn && !!ops.train && !trainMutation.isPending;
  const selectedModel = models.find((m) => m.id === predModelId) ?? null;

  const downloadPredictions = () => {
    if (!prediction) return;
    const csv = predictionsToCsv(prediction);
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `predictions-${predModelId || "model"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const TABS: { id: StudioTab; label: string }[] = [
    { id: "training", label: "Training" },
    { id: "models", label: "Saved models" },
    { id: "predictions", label: "Predictions" },
  ];

  return (
    <>
      <PageTitle
        label="MODULE 32 · AUTOMATED ML"
        title="AutoML studio"
        description="Train, compare, explain and deploy predictions with your existing Python AutoML engine."
      >
        <div className="heading-actions">
          <button className="secondary-button" onClick={() => setConnectOpen(true)}>
            <PlugZap size={16} /> Sign in
          </button>
        </div>
      </PageTitle>

      {!configured && (
        <div className="connection-strip">
          <span>
            <PlugZap size={17} />
            <strong>Not signed in.</strong> Sign in to run AutoML on your datasets.
          </span>
          <button className="secondary-button" onClick={() => setConnectOpen(true)}>
            Sign in <ArrowRight size={15} />
          </button>
        </div>
      )}

      <div className="tool-toolbar">
        <div>
          <Database size={17} />
          <Select
            value={selectedDataset}
            onValueChange={(v) => {
              setDatasetId(v);
              setTargetColumn("");
            }}
            disabled={!datasets.length}
          >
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
            {!ops.train && doc
              ? "No training endpoint in schema"
              : ops.train
                ? "Training endpoint ready"
                : "Inspecting schema…"}
          </span>
        </div>
        <div className="toolbar-actions">
          <button
            className="secondary-button"
            onClick={() => {
              backend.refresh();
              queryClient.invalidateQueries({ queryKey: ["automl-models"] });
            }}
            disabled={!configured}
          >
            <RefreshCw size={15} /> Refresh
          </button>
        </div>
      </div>

      <div className="tool-tabs" role="tablist" aria-label="AutoML sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? "selected" : ""}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ---------------- TRAINING ---------------- */}
      {tab === "training" && (
        <div className="automl-grid">
          <section className="panel training-config">
            <header className="endpoint-head">
              <div>
                <span className="method-badge">CONFIG</span>
                <h3 className="endpoint-title">Training configuration</h3>
              </div>
            </header>
            <div className="endpoint-body config-body">
              <div className="config-field">
                <Label htmlFor="target-column">Target column</Label>
                <Select
                  value={targetColumn}
                  onValueChange={setTargetColumn}
                  disabled={!columns.length}
                >
                  <SelectTrigger id="target-column" aria-label="Target column">
                    <SelectValue
                      placeholder={
                        columnsQuery.isPending
                          ? "Loading columns…"
                          : columns.length
                            ? "Select target column"
                            : "No columns detected"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {columns.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {!columns.length && !columnsQuery.isPending && (
                  <p className="result-note">
                    Column names come from the backend EDA endpoint; none were returned.
                  </p>
                )}
              </div>
              <div className="config-field">
                <Label htmlFor="task-type">Task type</Label>
                <Select value={taskType} onValueChange={setTaskType}>
                  <SelectTrigger id="task-type" aria-label="Task type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Automatic detection</SelectItem>
                    <SelectItem value="classification">Classification</SelectItem>
                    <SelectItem value="regression">Regression</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <button
                className="primary-button train-button"
                disabled={!canTrain}
                onClick={() => {
                  setTrainError(null);
                  setTrainingResult(null);
                  trainMutation.mutate();
                }}
              >
                {trainMutation.isPending ? (
                  <Loader2 size={16} className="spin" />
                ) : (
                  <Play size={16} />
                )}
                {trainMutation.isPending ? "Training in progress…" : "Train model"}
              </button>
              {trainMutation.isPending && (
                <p className="result-note">
                  <Loader2 size={12} className="spin" /> The Python engine is training candidates —
                  this can take several minutes. Duplicate requests are prevented while running.
                </p>
              )}
              {!ops.train && doc && (
                <p className="result-note">
                  <AlertTriangle size={12} /> Your schema has no dataset-scoped training endpoint.
                </p>
              )}
              {trainError != null && <EndpointError error={trainError} />}
            </div>
          </section>

          <div className="automl-results-col">
            {trainingResult ? (
              <TrainingResults result={trainingResult} />
            ) : !trainMutation.isPending && !trainError ? (
              <section className="panel large-empty tool-empty">
                <span className="empty-icon">
                  <Play size={30} />
                </span>
                <h2>No training run yet</h2>
                <p>
                  Configure the target column and task type, then train. Results — candidate
                  comparison, metrics, confusion matrix and explanations — appear here exactly as
                  the backend returns them.
                </p>
              </section>
            ) : null}
          </div>
        </div>
      )}

      {/* ---------------- SAVED MODELS ---------------- */}
      {tab === "models" && (
        <section className="panel endpoint-card">
          <header className="endpoint-head">
            <div>
              <span className="method-badge">LIBRARY</span>
              <h3 className="endpoint-title">Saved models</h3>
            </div>
            <span className="viz-source">
              {models.length} model{models.length === 1 ? "" : "s"}
            </span>
          </header>
          <div className="endpoint-body">
            {modelsQuery.isPending && configured ? (
              <div className="endpoint-loading">
                <Loader2 size={18} className="spin" /> Loading saved models…
              </div>
            ) : modelsQuery.isError ? (
              <EndpointError error={modelsQuery.error} />
            ) : !ops.models ? (
              <div className="viz-no-data">
                <AlertTriangle size={22} />
                <p>No model-list endpoint was found in your API schema.</p>
              </div>
            ) : models.length === 0 ? (
              <div className="viz-no-data">
                <Save size={22} />
                <p>
                  No saved models yet. Train a model first — the Python engine persists it in
                  private storage.
                </p>
              </div>
            ) : (
              <div className="result-table-wrap">
                <table className="result-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Task</th>
                      <th>Dataset</th>
                      <th>Target</th>
                      <th>Metrics</th>
                      <th>Trained</th>
                    </tr>
                  </thead>
                  <tbody>
                    {models.map((m) => (
                      <tr key={m.id}>
                        <td>{m.name}</td>
                        <td>{m.taskType ?? "—"}</td>
                        <td>
                          <code>{m.datasetId ?? "—"}</code>
                        </td>
                        <td>{m.targetColumn ?? "—"}</td>
                        <td>
                          {Object.keys(m.metrics).length
                            ? Object.entries(m.metrics)
                                .slice(0, 3)
                                .map(
                                  ([k, v]) =>
                                    `${k}: ${typeof v === "number" ? v.toPrecision(4) : v}`,
                                )
                                .join(" · ")
                            : "—"}
                        </td>
                        <td>{m.trainedAt ? new Date(m.trainedAt).toLocaleDateString() : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* ---------------- PREDICTIONS ---------------- */}
      {tab === "predictions" && (
        <div className="automl-grid">
          <section className="panel training-config">
            <header className="endpoint-head">
              <div>
                <span className="method-badge">PREDICT</span>
                <h3 className="endpoint-title">Prediction workspace</h3>
              </div>
            </header>
            <div className="endpoint-body config-body">
              <div className="config-field">
                <Label htmlFor="pred-model">Saved model</Label>
                <Select
                  value={predModelId}
                  onValueChange={setPredModelId}
                  disabled={!models.length}
                >
                  <SelectTrigger id="pred-model" aria-label="Saved model">
                    <SelectValue
                      placeholder={
                        modelsQuery.isPending
                          ? "Loading models…"
                          : models.length
                            ? "Select a model"
                            : "No saved models"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {models.map((m: SavedModel) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name} ({m.taskType ?? "model"})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selectedModel && (
                  <p className="result-note">
                    {selectedModel.taskType ?? "model"} · target:{" "}
                    {selectedModel.targetColumn ?? "—"} · dataset:{" "}
                    <code>{selectedModel.datasetId ?? "—"}</code>
                  </p>
                )}
              </div>
              <div className="config-field">
                <Label htmlFor="pred-dataset">Compatible dataset</Label>
                <Select
                  value={predDatasetId}
                  onValueChange={setPredDatasetId}
                  disabled={!datasets.length}
                >
                  <SelectTrigger id="pred-dataset" aria-label="Prediction dataset">
                    <SelectValue placeholder="Select a dataset" />
                  </SelectTrigger>
                  <SelectContent>
                    {datasets.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="config-field">
                <Label htmlFor="pred-file">…or upload a file</Label>
                <Input
                  id="pred-file"
                  type="file"
                  accept=".csv,.xlsx,.json"
                  onChange={(e) => setPredFile(e.target.files?.[0] ?? null)}
                />
                {predFile && (
                  <p className="result-note">
                    <Upload size={11} /> {predFile.name}
                  </p>
                )}
              </div>
              <button
                className="primary-button train-button"
                disabled={
                  !predModelId ||
                  (!predDatasetId && !predFile) ||
                  !ops.predict ||
                  predictMutation.isPending
                }
                onClick={() => {
                  setPredictError(null);
                  setPrediction(null);
                  predictMutation.mutate();
                }}
              >
                {predictMutation.isPending ? (
                  <Loader2 size={16} className="spin" />
                ) : (
                  <Play size={16} />
                )}
                {predictMutation.isPending ? "Predicting…" : "Run prediction"}
              </button>
              {!ops.predict && doc && (
                <p className="result-note">
                  <AlertTriangle size={12} /> Your schema has no prediction endpoint.
                </p>
              )}
              {predictError != null && <EndpointError error={predictError} />}
            </div>
          </section>

          <div className="automl-results-col">
            {prediction ? (
              <section className="panel endpoint-card">
                <header className="endpoint-head">
                  <div>
                    <span className="method-badge">RESULT</span>
                    <h3 className="endpoint-title">Predictions</h3>
                  </div>
                  <button
                    className="secondary-button"
                    onClick={downloadPredictions}
                    disabled={!prediction.rows.length}
                  >
                    <Download size={15} /> Download CSV
                  </button>
                </header>
                <div className="endpoint-body">
                  <div className="stat-grid">
                    <div className="stat-card result-stat">
                      <span className="stat-top">Predictions</span>
                      <strong className="stat-value">
                        {prediction.count?.toLocaleString() ??
                          prediction.rows.length.toLocaleString()}
                      </strong>
                    </div>
                    <div className="stat-card result-stat">
                      <span className="stat-top">Rows shown</span>
                      <strong className="stat-value">
                        {prediction.rows.length.toLocaleString()}
                      </strong>
                    </div>
                    {prediction.hasProbabilities && (
                      <div className="stat-card result-stat">
                        <span className="stat-top">Probabilities</span>
                        <strong className="stat-value">included</strong>
                      </div>
                    )}
                  </div>
                  {prediction.rows.length ? (
                    <div className="result-table-wrap">
                      <table className="result-table">
                        <thead>
                          <tr>
                            {Object.keys(prediction.rows[0] ?? {}).map((k) => (
                              <th key={k}>{k}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {prediction.rows.slice(0, 200).map((r, i) => (
                            <tr key={i}>
                              {Object.values(r).map((v, j) => (
                                <td key={j}>
                                  {v === null || v === undefined
                                    ? "—"
                                    : typeof v === "object"
                                      ? JSON.stringify(v)
                                      : String(v)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {prediction.rows.length > 200 && (
                        <p className="result-note">
                          Showing 200 of {prediction.rows.length.toLocaleString()} rows — download
                          the CSV for the full set.
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="viz-no-data">
                      <CheckCircle2 size={22} />
                      <p>The backend returned no prediction rows.</p>
                    </div>
                  )}
                </div>
              </section>
            ) : !predictMutation.isPending && !predictError ? (
              <section className="panel large-empty tool-empty">
                <span className="empty-icon">
                  <Upload size={30} />
                </span>
                <h2>Run predictions on new data</h2>
                <p>
                  Select a saved model and a compatible dataset or upload a file. Prediction values,
                  counts and classification probabilities are shown exactly as returned.
                </p>
              </section>
            ) : null}
          </div>
        </div>
      )}

      <div className="tool-info">
        <Info size={16} />
        <span>
          All training, evaluation, explanation and prediction results come from your Python AutoML
          engine via the documented API. Model artifacts stay in private Supabase storage — no model
          files are exposed or deserialized in the browser.
        </span>
      </div>

      <ConnectDialog open={connectOpen} onOpenChange={setConnectOpen} />
    </>
  );
}
