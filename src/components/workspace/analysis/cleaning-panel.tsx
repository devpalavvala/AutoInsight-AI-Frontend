import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Download, Loader2, Sparkles, Wand2 } from "lucide-react";
import {
  cleanDataset,
  downloadCleanedDataset,
  formatDate,
  previewDataset,
  type CleanDatasetResult,
} from "@/lib/api/datasets";
import { ResultView } from "./result-view";
import { useDatasetSource } from "../dataset-source";

/* ---------- report helpers ---------- */

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Pull "remaining" style metrics (missing values, duplicate rows, …) out of
 * the cleaning report wherever the backend nests them. */
function remainingMetrics(report: unknown): { label: string; value: number }[] {
  const out: { label: string; value: number }[] = [];
  const seen = new Set<string>();
  const walk = (node: unknown, depth: number) => {
    if (depth > 6 || out.length >= 8) return;
    const obj = asRecord(node);
    if (!obj) return;
    for (const [key, value] of Object.entries(obj)) {
      const n = num(value);
      const lk = key.toLowerCase();
      if (
        n !== null &&
        /missing|null|nan|duplicate|remaining|empty|unfilled/i.test(lk) &&
        !seen.has(lk)
      ) {
        seen.add(lk);
        out.push({
          label: key.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
          value: n,
        });
      } else if (value && typeof value === "object") {
        walk(value, depth + 1);
      }
    }
  };
  walk(report, 0);
  return out;
}

/* ---------- panel ---------- */

export function OriginalDataPanel({ datasetId }: { datasetId: string }) {
  const previewQuery = useQuery({
    queryKey: ["dataset-preview", datasetId, "raw"],
    queryFn: () => previewDataset(datasetId, "raw"),
    enabled: !!datasetId,
    retry: 1,
  });

  return (
    <section className="panel endpoint-card">
      <header className="endpoint-head">
        <div>
          <span className="method-badge">ORIGINAL</span>
          <h3 className="endpoint-title">Original / uncleaned data</h3>
        </div>
        <span className="viz-source">Source: Original / uncleaned</span>
      </header>
      <div className="endpoint-body">
        {previewQuery.isPending && (
          <div className="endpoint-loading" role="status">
            <Loader2 size={16} className="spin" /> Loading original data…
          </div>
        )}
        {previewQuery.isError && (
          <p className="result-error" role="alert">
            {previewQuery.error instanceof Error
              ? previewQuery.error.message
              : "Unable to load original data."}
          </p>
        )}
        {previewQuery.isSuccess && (
          <>
            <p className="dataset-preview-note">
              Showing {previewQuery.data.preview.length} of{" "}
              {previewQuery.data.rows ?? "?"} original rows
            </p>
            <ResultView
              data={{
                column_names: previewQuery.data.column_names,
                preview: previewQuery.data.preview,
              }}
            />
          </>
        )}
      </div>
    </section>
  );
}

export function CleaningPanel({ datasetId }: { datasetId: string }) {
  const queryClient = useQueryClient();
  const source = useDatasetSource(datasetId);
  const [result, setResult] = useState<CleanDatasetResult | null>(null);
  const [dlState, setDlState] = useState<"idle" | "loading" | "error">("idle");
  const [dlError, setDlError] = useState("");
  const cleanedPreviewQuery = useQuery({
    queryKey: ["dataset-preview", datasetId, "cleaned"],
    queryFn: () => previewDataset(datasetId, "cleaned"),
    enabled: !!datasetId && source.hasCleaned,
    retry: 1,
  });

  const mutation = useMutation({
    mutationFn: () => cleanDataset(datasetId),
    onSuccess: (data) => {
      setResult(data);
      setDlState("idle");
      setDlError("");
      // Persisted cleaned file + dataset metadata changed — refresh everything
      // that displays dataset source state.
      queryClient.invalidateQueries({ queryKey: ["dataset-meta", datasetId] });
      queryClient.invalidateQueries({ queryKey: ["datasets"] });
      queryClient.invalidateQueries({ queryKey: ["dataset-preview", datasetId] });
      queryClient.invalidateQueries({ queryKey: ["analysis-result", datasetId] });
    },
  });

  const remaining = result ? remainingMetrics(result.cleaningReport) : [];
  const fileInfo = result?.cleanedFile ?? null;
  const reportObj = asRecord(result?.cleaningReport);
  const previewObj = asRecord(result?.cleanedPreview);

  const doDownload = async () => {
    setDlState("loading");
    setDlError("");
    try {
      const { blob, filename } = await downloadCleanedDataset(datasetId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setDlState("idle");
    } catch (e) {
      setDlState("error");
      setDlError(e instanceof Error ? e.message : "Download failed.");
    }
  };

  return (
    <section className="panel endpoint-card">
      <header className="endpoint-head">
        <div>
          <span className="method-badge">CLEAN</span>
          <h3 className="endpoint-title">Data cleaning</h3>
        </div>
        <span className="viz-source">
          {source.hasCleaned ? "Cleaned dataset saved" : "No cleaned dataset yet"}
        </span>
      </header>
      <div className="endpoint-body">
        <p className="result-note">
          <AlertTriangle size={13} style={{ verticalAlign: "-2px", marginRight: 4 }} />
          Running cleaning saves the result and{" "}
          <strong>replaces any previously cleaned dataset</strong>. Engines use the cleaned data
          automatically once it exists.
        </p>

        <div className="cleaning-actions">
          <button
            className="primary-button"
            disabled={mutation.isPending || dlState === "loading"}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending ? <Loader2 size={16} className="spin" /> : <Wand2 size={16} />}
            {mutation.isPending ? "Cleaning and saving…" : "Run and save cleaned dataset"}
          </button>
          <button
            className="secondary-button"
            disabled={!source.hasCleaned || dlState === "loading" || mutation.isPending}
            title={
              source.hasCleaned
                ? "Download the persisted cleaned CSV"
                : "Run cleaning first — no cleaned dataset exists yet"
            }
            onClick={doDownload}
          >
            {dlState === "loading" ? (
              <Loader2 size={15} className="spin" />
            ) : (
              <Download size={15} />
            )}
            Download cleaned data
          </button>
        </div>

        {dlState === "error" && (
          <p className="result-error" role="alert">
            {dlError}
          </p>
        )}
        {mutation.isError != null && mutation.error != null && (
          <p className="result-error" role="alert">
            {mutation.error instanceof Error ? mutation.error.message : "Cleaning failed."}
          </p>
        )}

        {source.hasCleaned && (
          <p className="result-note">
            <Sparkles size={12} style={{ verticalAlign: "-2px", marginRight: 4 }} />
            Cleaned{source.cleaned.cleanedAt ? ` on ${formatDate(source.cleaned.cleanedAt)}` : ""}
            {source.cleaned.filename ? ` — ${source.cleaned.filename}` : ""}
            {source.cleaned.rowCount !== null && source.cleaned.columnCount !== null
              ? ` (${source.cleaned.rowCount.toLocaleString()} × ${source.cleaned.columnCount} cells)`
              : ""}
            . Download is available above.
          </p>
        )}

        {source.hasCleaned && (
          <div className="result-section">
            <h4 className="result-section-title">Cleaned data</h4>
            {cleanedPreviewQuery.isPending && (
              <div className="endpoint-loading" role="status">
                <Loader2 size={16} className="spin" /> Loading cleaned data…
              </div>
            )}
            {cleanedPreviewQuery.isError && (
              <p className="result-error" role="alert">
                {cleanedPreviewQuery.error instanceof Error
                  ? cleanedPreviewQuery.error.message
                  : "Unable to load cleaned data."}
              </p>
            )}
            {cleanedPreviewQuery.isSuccess && (
              <>
                <p className="dataset-preview-note">
                  Showing {cleanedPreviewQuery.data.preview.length} of{" "}
                  {cleanedPreviewQuery.data.rows ?? "?"} cleaned rows
                </p>
                <ResultView
                  data={{
                    column_names: cleanedPreviewQuery.data.column_names,
                    preview: cleanedPreviewQuery.data.preview,
                  }}
                />
              </>
            )}
          </div>
        )}

        {result && (
          <div className="cleaning-result">
            <div className="stat-grid">
              <div className="stat-card result-stat">
                <span className="stat-top">Cleaned rows</span>
                <strong className="stat-value">
                  {num(fileInfo?.["row_count"])?.toLocaleString() ??
                    source.cleaned.rowCount?.toLocaleString() ??
                    "—"}
                </strong>
              </div>
              <div className="stat-card result-stat">
                <span className="stat-top">Cleaned columns</span>
                <strong className="stat-value">
                  {num(fileInfo?.["column_count"]) ?? source.cleaned.columnCount ?? "—"}
                </strong>
              </div>
              {remaining.slice(0, 4).map((m) => (
                <div className="stat-card result-stat" key={m.label}>
                  <span className="stat-top">{m.label} remaining</span>
                  <strong className="stat-value">{m.value.toLocaleString()}</strong>
                </div>
              ))}
            </div>

            {result.cleaningReport != null && (
              <div className="result-section">
                <h4 className="result-section-title">Cleaning report</h4>
                <ResultView data={result.cleaningReport} />
              </div>
            )}

            {previewObj && Object.keys(previewObj).length > 0 && (
              <div className="result-section">
                <h4 className="result-section-title">Cleaned preview</h4>
                <ResultView data={result.cleanedPreview} />
              </div>
            )}
            {!previewObj && result.cleanedPreview != null && (
              <div className="result-section">
                <h4 className="result-section-title">Cleaned preview</h4>
                <ResultView data={result.cleanedPreview} />
              </div>
            )}

            <p className="result-note">
              Status: {source.loading ? "…" : source.hasCleaned ? "cleaned" : "original"}
              {source.cleaned.cleanedAt ? ` · cleaned ${formatDate(source.cleaned.cleanedAt)}` : ""}
              {reportObj?.["operations"] || reportObj?.["steps"]
                ? " · operations applied — see report above"
                : ""}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
