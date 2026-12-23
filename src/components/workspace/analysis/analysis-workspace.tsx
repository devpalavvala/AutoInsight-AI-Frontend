import { useMemo, useState } from "react";
import { useQuery, useQueryClient, useIsFetching } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Database,
  Info,
  Loader2,
  Play,
  PlugZap,
  RefreshCw,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PageTitle } from "../tool-pages";
import { ConnectDialog } from "../connect-dialog";
import { AuthButton } from "../auth-button";
import { getApiConfig } from "@/lib/api/client";
import { useBackend } from "@/lib/api/use-backend";
import {
  ANALYSIS_TABS,
  datasetEndpoints,
  endpointsForTab,
  runEndpoint,
  type AnalysisTab,
  type EndpointInfo,
} from "@/lib/api/analysis";
import { EndpointError, ResultView } from "./result-view";
import { useRefreshOnActivate } from "../use-activate-refresh";

/* ---------- per-endpoint result card ---------- */

const SEGMENT_LABELS: Record<string, string> = {
  profile: "Dataset profile",
  overview: "Dataset overview",
  dashboard: "Dataset overview",
  metadata: "Dataset metadata",
  clean: "Data cleaning",
  cleaning: "Data cleaning",
  preprocess: "Data preprocessing",
  eda: "Exploratory analysis",
  exploratory: "Exploratory analysis",
  describe: "Data description",
  distribution: "Distribution analysis",
  statistics: "Statistical analysis",
  stats: "Statistical analysis",
  correlation: "Correlation analysis",
  pearson: "Pearson correlation",
  spearman: "Spearman correlation",
  hypothesis: "Hypothesis testing",
  patterns: "Pattern detection",
  pattern: "Pattern detection",
  outlier: "Outlier analysis",
  anomalies: "Anomaly detection",
  anomaly: "Anomaly detection",
  relationship: "Feature relationships",
  insights: "Insights",
  insight: "Insights",
  quality: "Data quality",
  forecast: "Forecasting",
  visualize: "Visualization",
  visualizations: "Visualization",
  report: "Report",
  automl: "AutoML training",
  train: "Model training",
  predict: "Predictions",
};

function endpointLabel(ep: EndpointInfo): string {
  const segments = ep.path.split("/").filter(Boolean);
  for (let i = segments.length - 1; i >= 0; i--) {
    const seg = (segments[i] ?? "").toLowerCase();
    if (seg.startsWith("{")) continue;
    const known = SEGMENT_LABELS[seg];
    if (known) return known;
    if (/^[a-z][a-z0-9_-]*$/.test(seg)) {
      return seg.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    }
  }
  return ep.summary.trim() || "Analysis";
}

function EndpointCard({
  ep,
  datasetId,
  active,
}: {
  ep: EndpointInfo;
  datasetId: string;
  active: boolean;
}) {
  const query = useQuery({
    queryKey: ["analysis-result", datasetId, ep.method, ep.path],
    queryFn: () => runEndpoint(ep),
    enabled: active,
    staleTime: Infinity,
    retry: 1,
  });
  return (
    <section className="panel endpoint-card">
      <header className="endpoint-head">
        <div>
          <h3 className="endpoint-title">{endpointLabel(ep)}</h3>
        </div>
        {ep.summary && <p>{ep.summary}</p>}
      </header>
      <div className="endpoint-body">
        {query.isPending && (
          <div className="endpoint-loading">
            <Loader2 size={18} className="spin" /> Running analysis…
          </div>
        )}
        {query.isError && <EndpointError error={query.error} />}
        {query.isSuccess && <ResultView data={query.data} />}
      </div>
    </section>
  );
}

/* ---------- main workspace ---------- */

export function AnalysisWorkspace() {
  const backend = useBackend();
  const { configured, doc, datasets } = backend;
  const queryClient = useQueryClient();
  useRefreshOnActivate("/analysis", ["analysis-result"]);
  const [connectOpen, setConnectOpen] = useState(() => !getApiConfig().token);
  const [tab, setTab] = useState<AnalysisTab>("overview");
  const [datasetId, setDatasetId] = useState<string>("");
  const [runDataset, setRunDataset] = useState<string | null>(null);

  const openapiQuery = {
    isPending: backend.openapiPending,
    isError: !!backend.openapiError,
    error: backend.openapiError,
  };
  const datasetsQuery = { isPending: backend.datasetsPending };
  const refreshing =
    useIsFetching({ queryKey: ["openapi"] }) + useIsFetching({ queryKey: ["datasets"] }) > 0;
  const selectedDataset = datasetId || datasets[0]?.id || "";

  const endpoints = useMemo(
    () => (doc && selectedDataset ? datasetEndpoints(doc, selectedDataset) : []),
    [doc, selectedDataset],
  );

  const tabEndpoints = useMemo(() => endpointsForTab(endpoints, tab), [endpoints, tab]);
  const runActive = runDataset === selectedDataset;

  const runAnalysis = () => {
    if (!selectedDataset) return;
    setRunDataset(selectedDataset);
    // Results are cached per endpoint; a re-run refetches them explicitly.
    queryClient.invalidateQueries({ queryKey: ["analysis-result", selectedDataset] });
  };

  const refreshAll = () => {
    // Refresh only schema + dataset list. Analysis results are owned by
    // "Run analysis" — Refresh never touches them.
    backend.refresh();
  };

  const status = !configured
    ? { label: "Not connected", tone: "neutral" as const }
    : openapiQuery.isError
      ? { label: "Schema unreachable", tone: "error" as const }
      : openapiQuery.isPending
        ? { label: "Inspecting schema…", tone: "neutral" as const }
        : { label: `${endpoints.length} dataset endpoints`, tone: "ok" as const };

  return (
    <>
      <PageTitle
        label="MODULE 30 · AUTOMATED ANALYSIS"
        title="Data analysis workspace"
        description="Run supported analysis operations against your connected dataset and explore the results."
      >
        <div className="heading-actions">
          <AuthButton onSignIn={() => setConnectOpen(true)} />
        </div>
      </PageTitle>

      {!configured && (
        <div className="connection-strip">
          <span>
            <PlugZap size={17} />
            <strong>Not signed in.</strong> Sign in to inspect its OpenAPI schema and run real
            analysis.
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
                placeholder={datasetsQuery.isPending ? "Loading datasets…" : "Select a dataset"}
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
          <span className={`status-dot ${status.tone === "ok" ? "" : "neutral"}`} />
          <span>{status.label}</span>
        </div>
        <div className="toolbar-actions">
          <button
            className="secondary-button"
            onClick={refreshAll}
            disabled={!configured || refreshing}
          >
            <RefreshCw size={15} className={refreshing ? "spin" : ""} /> Refresh
          </button>
        </div>
      </div>

      <div className="tool-tabs" role="tablist" aria-label="Analysis sections">
        {ANALYSIS_TABS.map((t) => (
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

      <div role="tabpanel" aria-label={ANALYSIS_TABS.find((t) => t.id === tab)?.label}>
        {!configured || openapiQuery.isPending ? (
          <section className="panel large-empty tool-empty">
            <span className="empty-icon">
              <Loader2 size={30} className="spin" />
            </span>
            <h2>{configured ? "Inspecting your API schema…" : "Sign in to begin"}</h2>
            <p>
              {configured
                ? "Reading /openapi.json to discover the analysis endpoints your FastAPI service supports."
                : "Analysis results come only from the connected service — nothing is simulated."}
            </p>
            {!configured && (
              <button className="primary-button" onClick={() => setConnectOpen(true)}>
                Sign in
              </button>
            )}
          </section>
        ) : openapiQuery.isError ? (
          <section className="panel large-empty tool-empty">
            <span className="empty-icon">
              <AlertTriangle size={30} />
            </span>
            <h2>Could not load the OpenAPI schema</h2>
            <p>
              {openapiQuery.error instanceof Error ? openapiQuery.error.message : "Unknown error"}
            </p>
            <button className="secondary-button" onClick={refreshAll}>
              <RefreshCw size={15} /> Retry
            </button>
          </section>
        ) : !selectedDataset ? (
          <section className="panel large-empty tool-empty">
            <span className="empty-icon">
              <Database size={30} />
            </span>
            <h2>No datasets available</h2>
            <p>
              {doc
                ? "The schema exposes no dataset list endpoint we can read, or it returned no datasets. Upload a dataset to get started."
                : "Waiting for schema."}
            </p>
          </section>
        ) : tabEndpoints.length === 0 ? (
          <section className="panel large-empty tool-empty">
            <span className="empty-icon">
              <Info size={30} />
            </span>
            <h2>
              No {ANALYSIS_TABS.find((t) => t.id === tab)?.label.toLowerCase()} endpoints found
            </h2>
            <p>
              Your OpenAPI schema does not expose a dataset-scoped operation matching this section.
              Other tabs may still have supported results — run analysis to check.
            </p>
          </section>
        ) : !runActive ? (
          <section className="panel large-empty tool-empty">
            <span className="empty-icon">
              <Play size={30} />
            </span>
            <h2>
              Ready to analyze “
              {datasets.find((d) => d.id === selectedDataset)?.label ?? selectedDataset}”
            </h2>
            <p>
              {tabEndpoints.length} supported operation{tabEndpoints.length === 1 ? "" : "s"} found
              for this section. Press Run analysis to request results from your backend.
            </p>
            <button className="primary-button" onClick={runAnalysis}>
              <Play size={16} /> Run analysis
            </button>
            <span className="empty-caption">
              <Info size={13} /> Analysis runs securely on your selected dataset.
            </span>
          </section>
        ) : (
          <div className="endpoint-grid">
            {tabEndpoints.map((ep) => (
              <EndpointCard
                key={`${ep.method} ${ep.path}`}
                ep={ep}
                datasetId={selectedDataset}
                active={runActive}
              />
            ))}
          </div>
        )}
      </div>

      <div className="tool-info">
        <Info size={16} />
        <span>
          Results are produced by the analytics service. Cleaning previews describe computed results
          — they do not modify stored data unless a change is explicitly saved.
        </span>
      </div>

      <ConnectDialog open={connectOpen} onOpenChange={setConnectOpen} />
    </>
  );
}
