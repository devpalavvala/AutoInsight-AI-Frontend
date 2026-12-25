import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Database, Info, Loader2, Play, PlugZap, ScanSearch } from "lucide-react";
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
import { EndpointError, ResultView } from "../analysis/result-view";
import { getApiConfig } from "@/lib/api/client";
import { useBackend } from "@/lib/api/use-backend";
import { fetchPatterns } from "@/lib/api/visualizations";
import { DatasetSourceBadge } from "../dataset-source";
import { usePersistentState } from "../use-persistent-state";
export function PatternsPage() {
  const backend = useBackend();
  const { configured, datasets } = backend;
  const queryClient = useQueryClient();
  const [connectOpen, setConnectOpen] = useState(() => !getApiConfig().token);
  const [datasetId, setDatasetId] = usePersistentState("page-state:patterns:dataset", "");
  const [runDataset, setRunDataset] = usePersistentState<string | null>(
    "page-state:patterns:run",
    null,
  );

  const selectedDataset = datasetId;
  const runActive = runDataset === selectedDataset && !!selectedDataset;

  const patternsQuery = useQuery({
    queryKey: ["patterns-result", selectedDataset],
    enabled: runActive,
    staleTime: Infinity,
    retry: 1,
    queryFn: () => fetchPatterns(selectedDataset),
  });

  const runAnalysis = () => {
    if (!selectedDataset) return;
    setRunDataset(selectedDataset);
    queryClient.invalidateQueries({ queryKey: ["patterns-result", selectedDataset] });
  };

  return (
    <>
      <PageTitle
        label="INTELLIGENCE · PATTERN DETECTION"
        title="Pattern intelligence"
        description="Uncover clusters, anomalies, outliers, relationships and trends in your dataset."
      >
        <div className="heading-actions">
          <AuthButton onSignIn={() => setConnectOpen(true)} />
        </div>
      </PageTitle>

      {!configured && (
        <div className="connection-strip">
          <span>
            <PlugZap size={17} />
            <strong>Not signed in.</strong> Sign in to detect patterns in your datasets.
          </span>
          <button className="secondary-button" onClick={() => setConnectOpen(true)}>
            Sign in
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
          <DatasetSourceBadge datasetId={selectedDataset} version="cleaned" />
        </div>
        <button
          className="primary-button"
          onClick={runAnalysis}
          disabled={!selectedDataset || patternsQuery.isFetching}
        >
          {patternsQuery.isFetching ? (
            <Loader2 size={16} className="spin" />
          ) : (
            <ScanSearch size={16} />
          )}
          {runActive ? "Re-run detection" : "Detect patterns"}
        </button>
      </div>

      {!selectedDataset ? (
        <section className="panel large-empty tool-empty">
          <span className="empty-icon">
            <Database size={30} />
          </span>
          <h2>No datasets available</h2>
          <p>
            {backend.datasetsPending
              ? "Loading your datasets…"
              : "Upload a dataset first — pattern detection runs on your stored data."}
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
            Runs pattern detection: clustering, anomaly detection, statistical outliers, feature
            relationships, trends and insights.
          </p>
          <button className="primary-button" onClick={runAnalysis}>
            <Play size={16} /> Detect patterns
          </button>
          <span className="empty-caption">
            <Info size={13} /> Analysis runs securely on your selected dataset.
          </span>
        </section>
      ) : (
        <section className="panel endpoint-card">
          <header className="endpoint-head">
            <div>
              <span className="method-badge">ANALYSIS</span>
              <h3 className="endpoint-title">Pattern detection</h3>
            </div>
            {patternsQuery.isFetching && (
              <span className="viz-source">
                <Loader2 size={13} className="spin" /> Analyzing…
              </span>
            )}
          </header>
          <div className="endpoint-body">
            {patternsQuery.isPending && (
              <div className="endpoint-loading">
                <Loader2 size={18} className="spin" /> Detecting patterns…
              </div>
            )}
            {patternsQuery.isError && <EndpointError error={patternsQuery.error} />}
            {patternsQuery.isSuccess && <ResultView data={patternsQuery.data} />}
          </div>
        </section>
      )}

      <div className="tool-info">
        <Info size={16} />
        <span>
          Results come from the analytics engine — clusters, anomalies, outliers, relationships,
          trends and generated insights are rendered exactly as returned.
        </span>
      </div>

      <ConnectDialog open={connectOpen} onOpenChange={setConnectOpen} />
    </>
  );
}
