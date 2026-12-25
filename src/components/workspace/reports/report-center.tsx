import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Database,
  Download,
  Eye,
  FileText,
  Info,
  Loader2,
  PlugZap,
  RefreshCw,
  Search,
  Sparkles,
} from "lucide-react";
import { getApiConfig } from "@/lib/api/client";
import { notifyDownload } from "@/lib/activity-log";
import { useBackend } from "@/lib/api/use-backend";
import { ConnectDialog } from "../connect-dialog";
import { AuthButton } from "../auth-button";
import { PageTitle } from "../tool-pages";
import { EndpointError, ResultView } from "../analysis/result-view";
import {
  REPORT_FORMATS,
  downloadReport,
  generateReport,
  listReports,
  normalizeReports,
  type GeneratedReport,
  type ReportFormat,
  type SavedReport,
} from "@/lib/api/reports";
import { discoverAutomlOps, listModels, normalizeModels } from "@/lib/api/automl";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { DatasetSourceBadge, useDatasetSource } from "../dataset-source";
import { usePersistentState } from "../use-persistent-state";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

function saveBlob(blob: Blob, filename: string) {
  notifyDownload({ title: "Report downloaded", detail: filename, to: "/reports" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/* ---------- generate panel ---------- */

function GeneratePanel({
  datasetId,
  models,
}: {
  datasetId: string;
  models: { id: string; name: string }[];
}) {
  const [format, setFormat] = useState<ReportFormat>("pdf");
  const [modelId, setModelId] = useState("");
  const [result, setResult] = useState<GeneratedReport | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const queryClient = useQueryClient();
  const source = useDatasetSource(datasetId);

  // Revoke the previous preview object URL whenever a new report is generated
  // or the panel unmounts.
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mutation = useMutation({
    mutationFn: () => generateReport(datasetId, format, modelId || undefined),
    onSuccess: (dl) => {
      setResult({ kind: "file", blob: dl.blob, filename: dl.filename });
      setPreviewUrl((old) => {
        if (old) URL.revokeObjectURL(old);
        return URL.createObjectURL(dl.blob);
      });
      // A generated report is persisted — refresh the library list.
      queryClient.invalidateQueries({ queryKey: ["reports", datasetId] });
    },
  });

  return (
    <section className="panel endpoint-card">
      <header className="endpoint-head">
        <div>
          <span className="method-badge">GENERATE</span>
          <h3 className="endpoint-title">Create report</h3>
        </div>
      </header>
      <div className="endpoint-body config-body">
        <div className="config-field">
          <Label>Report format</Label>
          <Select value={format} onValueChange={(v) => setFormat(v as ReportFormat)}>
            <SelectTrigger aria-label="Report format">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {REPORT_FORMATS.map((f) => (
                <SelectItem key={f.value} value={f.value}>
                  {f.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {models.length > 0 && (
          <div className="config-field">
            <Label>Include trained model (optional)</Label>
            <Select
              value={modelId || "__none__"}
              onValueChange={(v) => setModelId(v === "__none__" ? "" : v)}
            >
              <SelectTrigger aria-label="Trained model">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">No model section</SelectItem>
                {models.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <p className="result-note">
          {source.loading
            ? "Checking which dataset version this report will use…"
            : source.hasCleaned
              ? "This report will be generated from the cleaned dataset."
              : "This report will be generated from the original dataset — no cleaned version exists yet."}
        </p>
        <button
          className="primary-button train-button"
          disabled={!datasetId || mutation.isPending}
          onClick={() => mutation.mutate()}
        >
          {mutation.isPending ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />}
          {mutation.isPending ? "Generating report…" : "Generate report"}
        </button>
        {mutation.isPending && (
          <p className="result-note">
            <Loader2 size={12} className="spin" /> The engine is compiling the report — this runs
            only when you click, never automatically.
          </p>
        )}
        {mutation.isError != null && mutation.error != null && (
          <EndpointError error={mutation.error} />
        )}

        {result?.kind === "file" && result.blob && (
          <div className="generated-report">
            <p className="result-note">
              <CheckFileIcon /> Report generated and saved to your library.
            </p>
            <div className="generated-actions">
              <button
                className="secondary-button"
                onClick={() => saveBlob(result.blob!, result.filename ?? `report.${format}`)}
              >
                <Download size={15} /> Download {format.toUpperCase()}
              </button>
              {(format === "pdf" || format === "html") && (
                <button className="secondary-button" onClick={() => setPreviewOpen(true)}>
                  <Eye size={15} /> Preview
                </button>
              )}
            </div>
          </div>
        )}
        {result?.kind === "metadata" && <ResultView data={result.metadata} />}
      </div>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="viz-expanded-dialog">
          <DialogHeader>
            <DialogTitle>
              {result?.kind === "file" ? (result.filename ?? "Report") : "Preview"}
            </DialogTitle>
            <DialogDescription>{format.toUpperCase()} report preview</DialogDescription>
          </DialogHeader>
          {previewUrl && (
            <>
              <iframe
                src={previewUrl}
                title="Generated report preview"
                className="report-preview-frame"
              />
              <p className="result-note">
                Blank preview?{" "}
                <a href={previewUrl} target="_blank" rel="noreferrer">
                  Open report in a new tab
                </a>
                .
              </p>
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function CheckFileIcon() {
  return <FileText size={12} />;
}

/* ---------- library ---------- */

function ReportLibrary({ datasetId, datasetIds }: { datasetId: string; datasetIds: string[] }) {
  const [search, setSearch] = useState("");
  const [formatFilter, setFormatFilter] = useState("all");
  const [sort, setSort] = useState<"newest" | "oldest" | "name">("newest");
  const [preview, setPreview] = useState<{ report: SavedReport; url: string; type: string } | null>(
    null,
  );
  const [downloading, setDownloading] = useState<string | null>(null);
  const [dlError, setDlError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["reports", datasetId],
    enabled: !!datasetId,
    staleTime: 30 * 1000,
    retry: 1,
    queryFn: () => listReports(datasetId),
  });
  const allQueries = useQueries({
    queries: datasetIds.map((id) => ({
      queryKey: ["reports", id],
      enabled: !datasetId && !!id,
      staleTime: 30 * 1000,
      retry: 1,
      queryFn: () => listReports(id),
    })),
  });

  const reports = useMemo(() => {
    let list = datasetId
      ? normalizeReports(query.data).map((report) => ({ ...report, datasetId }))
      : allQueries.flatMap((result, index) =>
          normalizeReports(result.data).map((report) => ({
            ...report,
            datasetId: datasetIds[index],
          })),
        );
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (r) => r.name.toLowerCase().includes(q) || (r.format ?? "").toLowerCase().includes(q),
      );
    }
    if (formatFilter !== "all")
      list = list.filter((r) => (r.format ?? "").toLowerCase() === formatFilter);
    list = [...list].sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name);
      const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
      const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
      return sort === "newest" ? tb - ta : ta - tb;
    });
    return list;
  }, [allQueries, datasetId, datasetIds, query.data, search, formatFilter, sort]);

  const formats = useMemo(() => {
    const set = new Set(reports.map((r) => (r.format ?? "").toLowerCase()).filter(Boolean));
    return [...set];
  }, [reports]);

  const doDownload = async (r: SavedReport) => {
    setDownloading(r.id);
    setDlError(null);
    try {
      const { blob, filename } = await downloadReport(r.datasetId, r.id);
      saveBlob(blob, filename);
    } catch (e) {
      setDlError(e instanceof Error ? e.message : "Download failed");
    } finally {
      setDownloading(null);
    }
  };

  const doPreview = async (r: SavedReport) => {
    setDownloading(r.id);
    setDlError(null);
    try {
      const { blob, contentType } = await downloadReport(r.datasetId, r.id);
      const url = URL.createObjectURL(blob);
      setPreview({ report: r, url, type: contentType || blob.type });
    } catch (e) {
      setDlError(e instanceof Error ? e.message : "Preview failed");
    } finally {
      setDownloading(null);
    }
  };

  const closePreview = () => {
    if (preview) URL.revokeObjectURL(preview.url);
    setPreview(null);
  };

  return (
    <section className="panel endpoint-card">
      <header className="endpoint-head">
        <div>
          <span className="method-badge">LIBRARY</span>
          <h3 className="endpoint-title">Saved reports</h3>
        </div>
        <span className="viz-source">
          {reports.length} report{reports.length === 1 ? "" : "s"}
        </span>
      </header>
      <div className="endpoint-body">
        <div className="library-filters">
          <div className="search-field report-search">
            <Search size={15} />
            <Input
              placeholder="Search reports…"
              aria-label="Search reports"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select value={formatFilter} onValueChange={setFormatFilter}>
            <SelectTrigger className="viz-param-select" aria-label="Filter by format">
              <SelectValue placeholder="All formats" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All formats</SelectItem>
              {formats.map((f) => (
                <SelectItem key={f} value={f}>
                  {f.toUpperCase()}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={sort} onValueChange={(v) => setSort(v as typeof sort)}>
            <SelectTrigger className="viz-param-select" aria-label="Sort reports">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Newest first</SelectItem>
              <SelectItem value="oldest">Oldest first</SelectItem>
              <SelectItem value="name">Name A–Z</SelectItem>
            </SelectContent>
          </Select>
          <button
            className="icon-button"
            aria-label="Refresh reports"
            onClick={() =>
              datasetId ? query.refetch() : allQueries.forEach((result) => void result.refetch())
            }
          >
            <RefreshCw
              size={15}
              className={
                datasetId
                  ? query.isFetching
                    ? "spin"
                    : ""
                  : allQueries.some((result) => result.isFetching)
                    ? "spin"
                    : ""
              }
            />
          </button>
        </div>

        {(datasetId ? query.isPending : allQueries.some((result) => result.isPending)) ? (
          <div className="endpoint-loading">
            <Loader2 size={18} className="spin" /> Loading reports…
          </div>
        ) : (datasetId ? query.isError : allQueries.some((result) => result.isError)) ? (
          <EndpointError
            error={datasetId ? query.error : allQueries.find((result) => result.error)?.error}
          />
        ) : reports.length === 0 ? (
          <div className="viz-no-data">
            <FileText size={22} />
            <p>
              {search || formatFilter !== "all"
                ? "No reports match your filters."
                : datasetId
                  ? "No saved reports for this dataset yet — generate one above."
                  : "No saved reports found."}
            </p>
          </div>
        ) : (
          <div className="result-table-wrap">
            <table className="result-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Format</th>
                  <th>Created</th>
                  <th>Size</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {reports.map((r) => (
                  <tr key={r.id}>
                    <td>{r.name}</td>
                    <td>{r.format ? r.format.toUpperCase() : "—"}</td>
                    <td>{r.createdAt ? new Date(r.createdAt).toLocaleString() : "—"}</td>
                    <td>{r.size !== null ? `${(r.size / 1024).toFixed(1)} KB` : "—"}</td>
                    <td className="report-actions">
                      <button
                        className="icon-button"
                        aria-label={`Preview ${r.name}`}
                        disabled={downloading === r.id}
                        onClick={() => doPreview(r)}
                      >
                        <Eye size={15} />
                      </button>
                      <button
                        className="icon-button"
                        aria-label={`Download ${r.name}`}
                        disabled={downloading === r.id}
                        onClick={() => doDownload(r)}
                      >
                        {downloading === r.id ? (
                          <Loader2 size={15} className="spin" />
                        ) : (
                          <Download size={15} />
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {dlError && <p className="result-error">{dlError}</p>}
      </div>

      <Dialog open={!!preview} onOpenChange={(o) => !o && closePreview()}>
        <DialogContent className="viz-expanded-dialog">
          <DialogHeader>
            <DialogTitle>{preview?.report.name}</DialogTitle>
            <DialogDescription>
              {preview?.report.format?.toUpperCase() ?? "Report"} preview
            </DialogDescription>
          </DialogHeader>
          {preview &&
            (preview.type.includes("pdf") || preview.type.includes("html") ? (
              <>
                <iframe
                  src={preview.url}
                  title={`Preview of ${preview.report.name}`}
                  className="report-preview-frame"
                />
                <p className="result-note">
                  Blank preview?{" "}
                  <a href={preview.url} target="_blank" rel="noreferrer">
                    Open report in a new tab
                  </a>
                  .
                </p>
              </>
            ) : (
              <p className="result-note">
                This format can't be previewed in the browser — use the download button in the
                library to open it in the appropriate application.
              </p>
            ))}
        </DialogContent>
      </Dialog>
    </section>
  );
}

/* ---------- main ---------- */

export function ReportCenter() {
  const backend = useBackend();
  const queryClient = useQueryClient();
  const { configured, doc, datasets } = backend;
  const [connectOpen, setConnectOpen] = useState(() => !getApiConfig().token);
  const [datasetId, setDatasetId] = usePersistentState("page-state:reports:dataset", "");
  const selectedDataset = datasetId;

  // Saved models for the optional model selector — only those tied to the
  // selected dataset are offered.
  const ops = useMemo(() => discoverAutomlOps(doc), [doc]);
  const modelsQuery = useQuery({
    queryKey: ["automl-models"],
    enabled: configured && !!ops.models,
    staleTime: 60 * 1000,
    retry: 1,
    queryFn: () => listModels(ops),
  });
  const datasetModels = useMemo(() => {
    if (!modelsQuery.data || !selectedDataset) return [];
    return normalizeModels(modelsQuery.data).filter(
      (m) => !m.datasetId || m.datasetId === selectedDataset,
    );
  }, [modelsQuery.data, selectedDataset]);

  return (
    <>
      <PageTitle
        label="MODULE 34 · REPORT CENTER"
        title="Reports"
        description="Generate, browse and download reports produced by your reporting engine."
      >
        <div className="heading-actions">
          <AuthButton onSignIn={() => setConnectOpen(true)} />
        </div>
      </PageTitle>

      {!configured && (
        <div className="connection-strip">
          <span>
            <PlugZap size={17} />
            <strong>Not signed in.</strong> Sign in to generate and download reports.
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
          <DatasetSourceBadge datasetId={selectedDataset} />
        </div>
        <div className="toolbar-actions">
          <button
            className="secondary-button"
            onClick={() => {
              backend.refresh();
              queryClient.invalidateQueries({ queryKey: ["reports"] });
              queryClient.invalidateQueries({ queryKey: ["automl-models"] });
            }}
            disabled={!configured}
          >
            <RefreshCw size={15} /> Refresh
          </button>
        </div>
      </div>

      <div className="automl-grid">
        {selectedDataset ? (
          <GeneratePanel datasetId={selectedDataset} models={datasetModels} />
        ) : (
          <section className="panel large-empty tool-empty">
            <span className="empty-icon">
              <FileText size={30} />
            </span>
            <h2>No dataset selected</h2>
            <p>Choose a dataset above to generate reports.</p>
          </section>
        )}
        <div className="automl-results-col">
          <ReportLibrary
            datasetId={selectedDataset}
            datasetIds={datasets.map((dataset) => dataset.id)}
          />
        </div>
      </div>

      <div className="tool-info">
        <Info size={16} />
        <span>
          Reports are generated and stored securely in private cloud storage. Generation runs only
          on explicit request; downloads use authenticated requests — no public file URLs are
          exposed.
        </span>
      </div>

      <ConnectDialog open={connectOpen} onOpenChange={setConnectOpen} />
    </>
  );
}
