import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ChartNoAxesCombined,
  Database,
  FileSpreadsheet,
  Info,
  Loader2,
  RefreshCw,
  ScanSearch,
} from "lucide-react";
import {
  cellText,
  formatBytes,
  formatDate,
  getCleanedInfo,
  getDataset,
  previewDataset,
  runDatasetAnalysis,
} from "@/lib/api/datasets";
import {
  DatasetSourceBadge,
  DatasetVersionSelector,
  useDatasetSource,
  useDatasetVersion,
  datasetVersionLabel,
} from "../dataset-source";
import { ResultView, EndpointError } from "../analysis/result-view";
import { PageTitle } from "../tool-pages";

type Tab = "preview" | "profile" | "eda";

export function DatasetDetails({ datasetId }: { datasetId: string }) {
  const [tab, setTab] = useState<Tab>("preview");
  const [analysis, setAnalysis] = useState<Partial<Record<"profile" | "eda", unknown>>>({});
  const [analysisErrors, setAnalysisErrors] = useState<Partial<Record<"profile" | "eda", string>>>(
    {},
  );
  const [running, setRunning] = useState<"profile" | "eda" | "">("");
  const [datasetVersion, setDatasetVersion] = useDatasetVersion(datasetId);
  const datasetSource = useDatasetSource(datasetId);

  useEffect(() => {
    setAnalysis({});
  }, [datasetVersion]);

  const metaQuery = useQuery({
    queryKey: ["dataset-meta", datasetId],
    retry: 1,
    queryFn: () => getDataset(datasetId),
  });
  const previewQuery = useQuery({
    queryKey: ["dataset-preview", datasetId, datasetVersion],
    retry: 1,
    queryFn: () => previewDataset(datasetId, datasetVersion),
    enabled: metaQuery.isSuccess,
  });

  const metadata = metaQuery.data;
  const preview = previewQuery.data;
  const loading = metaQuery.isPending || previewQuery.isPending;
  const error = metaQuery.error ?? previewQuery.error;

  async function run(mode: "profile" | "eda") {
    if (running) return;
    setRunning(mode);
    setAnalysisErrors((old) => ({ ...old, [mode]: "" }));
    setTab(mode);
    try {
      const result = await runDatasetAnalysis(datasetId, mode, datasetVersion);
      setAnalysis((old) => ({ ...old, [mode]: result }));
    } catch (e) {
      setAnalysisErrors((old) => ({
        ...old,
        [mode]: e instanceof Error ? e.message : "Analysis failed.",
      }));
    } finally {
      setRunning("");
    }
  }

  const cleaned = getCleanedInfo(metadata ?? null);
  const details: [string, unknown][] = [
    ["File format", metadata?.["file_type"]],
    ["Rows", preview?.rows ?? metadata?.["row_count"]],
    ["Columns", preview?.columns ?? metadata?.["column_count"]],
    [
      "Size",
      formatBytes(typeof metadata?.["file_size"] === "number" ? metadata["file_size"] : null),
    ],
    [
      "Uploaded",
      formatDate(typeof metadata?.["created_at"] === "string" ? metadata["created_at"] : null),
    ],
    ["Status", metadata?.["status"]],
  ];

  return (
    <>
      <PageTitle
        label="MODULE 29 · DATASET DETAILS"
        title={
          typeof metadata?.["filename"] === "string" ? metadata["filename"] : "Dataset details"
        }
        description="Inspect the uploaded data and run analysis."
      >
        <div className="heading-actions">
          <button
            className="secondary-button"
            onClick={() => {
              metaQuery.refetch();
              previewQuery.refetch();
            }}
            disabled={loading || !!running}
          >
            <RefreshCw size={15} className={loading ? "spin" : ""} /> Refresh
          </button>
        </div>
      </PageTitle>

      <Link to="/datasets" className="dataset-link dataset-back">
        <ArrowLeft size={15} /> All datasets
      </Link>

      {error != null && (
        <p className="result-error" role="alert">
          {error instanceof Error ? error.message : "Unable to load dataset."}
        </p>
      )}
      {loading && (
        <div className="endpoint-loading">
          <Loader2 size={18} className="spin" /> Loading dataset…
        </div>
      )}

      {metadata && (
        <>
          <section className="panel endpoint-card">
            <div className="endpoint-body">
              <DatasetVersionSelector
                datasetId={datasetId}
                value={datasetVersion}
                onChange={setDatasetVersion}
                hasCleaned={datasetSource.hasCleaned}
                loading={datasetSource.loading}
              />
              <p className="dataset-preview-note">Source: {datasetVersionLabel(datasetVersion)}</p>
            </div>
          </section>
          <section className="panel endpoint-card">
            <header className="endpoint-head">
              <div>
                <span className="method-badge">METADATA</span>
                <h3 className="endpoint-title">Dataset metadata</h3>
              </div>
              <span className="viz-source">
                ID: {datasetId}{" "}
                <DatasetSourceBadge datasetId={datasetId} version={datasetVersion} />
              </span>
            </header>
            <div className="endpoint-body">
              <div className="dataset-version-summary">
                <section aria-label="Original or uncleaned dataset">
                  <h4>Original / uncleaned</h4>
                  <p>
                    {cellText(metadata?.["filename"])} · {cellText(metadata?.["file_type"])}
                  </p>
                  <p>
                    {preview?.rows ?? metadata?.["row_count"] ?? "—"} rows ·{" "}
                    {preview?.columns ?? metadata?.["column_count"] ?? "—"} columns
                  </p>
                  <p>
                    Uploaded{" "}
                    {formatDate(
                      typeof metadata?.["created_at"] === "string" ? metadata["created_at"] : null,
                    )}
                  </p>
                </section>
                <section aria-label="Cleaned dataset">
                  <h4>Cleaned</h4>
                  {cleaned.storagePath ? (
                    <>
                      <p>
                        {cleaned.filename ?? "Cleaned dataset"} · {cleaned.fileFormat ?? "—"}
                      </p>
                      <p>
                        {cleaned.rowCount ?? "—"} rows · {cleaned.columnCount ?? "—"} columns
                      </p>
                      <p>Cleaned {formatDate(cleaned.cleanedAt)}</p>
                    </>
                  ) : (
                    <p>Unavailable — complete cleaning to create this version.</p>
                  )}
                </section>
              </div>
              <dl className="dataset-meta">
                {details.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{cellText(value)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          <section className="panel endpoint-card">
            <header className="endpoint-head">
              <div>
                <span className="method-badge">INSPECT</span>
                <h3 className="endpoint-title">Dataset inspection</h3>
              </div>
              <div className="chat-actions">
                <button
                  className="secondary-button"
                  disabled={!!running}
                  onClick={() => run("profile")}
                >
                  {running === "profile" ? (
                    <Loader2 size={15} className="spin" />
                  ) : (
                    <ScanSearch size={15} />
                  )}
                  {running === "profile" ? "Profiling…" : "Run profile"}
                </button>
                <button className="primary-button" disabled={!!running} onClick={() => run("eda")}>
                  {running === "eda" ? (
                    <Loader2 size={15} className="spin" />
                  ) : (
                    <ChartNoAxesCombined size={15} />
                  )}
                  {running === "eda" ? "Analyzing…" : "Run EDA"}
                </button>
              </div>
            </header>
            <div className="endpoint-body">
              <div className="dataset-tabs" role="tablist" aria-label="Dataset results">
                {(
                  [
                    ["preview", "Preview"],
                    ["profile", "Profile"],
                    ["eda", "EDA results"],
                  ] as [Tab, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={tab === key}
                    className={`dataset-tab ${tab === key ? "active" : ""}`}
                    onClick={() => setTab(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {tab === "preview" && (
                <>
                  {previewQuery.isError && <EndpointError error={previewQuery.error} />}
                  {preview &&
                    (String(metadata?.["file_type"] ?? "").toLowerCase() === "json" ? (
                      <>
                        <p className="dataset-preview-note">
                          JSON preview — first {preview.preview.length} of {preview.rows ?? "?"}{" "}
                          records.
                        </p>
                        <pre className="dataset-json-preview">
                          {JSON.stringify(preview.preview, null, 2)}
                        </pre>
                      </>
                    ) : (
                      <>
                        <p className="dataset-preview-note">
                          Showing {preview.preview.length} of {preview.rows ?? "?"} rows (preview
                          limit: 20).
                        </p>
                        <div className="result-table-wrap">
                          <table className="result-table dataset-preview">
                            <thead>
                              <tr>
                                <th>#</th>
                                {preview.column_names.map((column, i) => (
                                  <th key={i}>{column}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {preview.preview.map((row, index) => (
                                <tr key={index}>
                                  <th scope="row">{index + 1}</th>
                                  {preview.column_names.map((column, i) => (
                                    <td key={i}>
                                      <div className="dataset-cell">
                                        {cellText(Object.hasOwn(row, column) ? row[column] : null)}
                                      </div>
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    ))}
                </>
              )}

              {tab !== "preview" && (
                <>
                  <p className="dataset-preview-note">
                    Source: {datasetVersionLabel(datasetVersion)}
                  </p>
                  {running === tab && (
                    <div className="endpoint-loading">
                      <Loader2 size={18} className="spin" /> Running{" "}
                      {tab === "eda" ? "exploratory data analysis" : "profiling"}…
                    </div>
                  )}
                  {analysisErrors[tab] && (
                    <p className="result-error" role="alert">
                      {analysisErrors[tab]}
                    </p>
                  )}
                  {analysis[tab] !== undefined ? (
                    <ResultView data={analysis[tab]} />
                  ) : !running && !analysisErrors[tab] ? (
                    <p className="viz-no-data">
                      <Database size={20} />
                      <p>Run this analysis to view the result.</p>
                    </p>
                  ) : null}
                </>
              )}
            </div>
          </section>
        </>
      )}

      <div className="tool-info">
        <Info size={16} />
        <span>
          <FileSpreadsheet size={14} style={{ verticalAlign: "-2px", marginRight: 4 }} />
          Preview shows the first rows of the dataset. Profile and EDA run the analysis engine on
          demand — results are shown here only, not persisted by this page.
        </span>
      </div>
    </>
  );
}
