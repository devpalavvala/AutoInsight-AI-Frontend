import { apiFetch, apiFetchBlob } from "./client";

// Module 34 — report center on the existing FastAPI backend.
// Verified endpoints:
//   GET /api/v1/analysis/datasets/{dataset_id}/report          (generate; report_format, model_id)
//   GET /api/v1/analysis/datasets/{dataset_id}/reports         (list; limit)
//   GET /api/v1/analysis/datasets/{dataset_id}/reports/{id}    (download)

const BASE = "/api/v1/analysis/datasets";

export type ReportFormat = "pdf" | "excel" | "html";

export const REPORT_FORMATS: { value: ReportFormat; label: string; ext: string; mime: string }[] = [
  { value: "pdf", label: "PDF", ext: "pdf", mime: "application/pdf" },
  {
    value: "excel",
    label: "Excel",
    ext: "xlsx",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  },
  { value: "html", label: "HTML", ext: "html", mime: "text/html" },
];

export function reportGeneratePath(
  datasetId: string,
  format: ReportFormat,
  modelId?: string,
): string {
  const qs = new URLSearchParams({ report_format: format });
  if (modelId) qs.set("model_id", modelId);
  return `${BASE}/${encodeURIComponent(datasetId)}/report?${qs.toString()}`;
}

export function reportListPath(datasetId: string): string {
  return `${BASE}/${encodeURIComponent(datasetId)}/reports`;
}

export function reportDownloadPath(datasetId: string, reportId: string): string {
  return `${BASE}/${encodeURIComponent(datasetId)}/reports/${encodeURIComponent(reportId)}`;
}

/** Generation is a GET that creates+saves a report AND returns the file
 *  bytes (PDF/Excel/HTML) — fetch as a blob, never as JSON. */
function withType(blob: Blob, contentType: string): Blob {
  // response.blob() may lack a type if the header was stripped — force it so
  // browsers render (not download) blob URLs in preview.
  return blob.type || !contentType ? blob : new Blob([blob], { type: contentType });
}

function filenameFromDisposition(disposition: string, fallback: string): string {
  const star = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  const plain = /filename="?([^";]+)"?/i.exec(disposition);
  return (star ? decodeURIComponent(star[1] ?? "") : null) ?? plain?.[1] ?? fallback;
}

export async function generateReport(
  datasetId: string,
  format: ReportFormat,
  modelId?: string,
): Promise<DownloadedReport> {
  const { blob, headers } = await apiFetchBlob(reportGeneratePath(datasetId, format, modelId));
  const contentType = blob.type || headers.get("content-type") || "";
  const ext = REPORT_FORMATS.find((f) => f.value === format)?.ext ?? format;
  return {
    blob: withType(blob, contentType),
    filename: filenameFromDisposition(headers.get("content-disposition") ?? "", `report.${ext}`),
    contentType,
  };
}

export async function listReports(datasetId: string): Promise<unknown> {
  return apiFetch(reportListPath(datasetId));
}

export interface DownloadedReport {
  blob: Blob;
  filename: string;
  contentType: string;
}

export async function downloadReport(
  datasetId: string,
  reportId: string,
): Promise<DownloadedReport> {
  const { blob, headers } = await apiFetchBlob(reportDownloadPath(datasetId, reportId));
  const contentType = blob.type || headers.get("content-type") || "";
  return {
    blob: withType(blob, contentType),
    filename: filenameFromDisposition(
      headers.get("content-disposition") ?? "",
      `report-${reportId}`,
    ),
    contentType,
  };
}

/* ---------- normalization ---------- */

export interface SavedReport {
  id: string;
  name: string;
  format: string | null;
  createdAt: string | null;
  size: number | null;
  raw: unknown;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}
function str(v: unknown): string | null {
  return typeof v === "string" && v ? v : null;
}
function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export function normalizeReports(payload: unknown): SavedReport[] {
  let current = payload;
  for (let i = 0; i < 4; i++) {
    const obj = asRecord(current);
    if (!obj) break;
    const key = Object.keys(obj).find((k) => /reports?|data|items|results/i.test(k));
    if (key && Object.keys(obj).length <= 4) {
      current = obj[key];
      continue;
    }
    break;
  }
  if (!Array.isArray(current)) return [];
  return current
    .map((item) => {
      const obj = asRecord(item);
      if (!obj) return null;
      const id = str(obj["id"] ?? obj["report_id"] ?? obj["uuid"]);
      if (!id) return null;
      return {
        id,
        name:
          str(
            obj["name"] ??
              obj["report_name"] ??
              obj["filename"] ??
              obj["file_name"] ??
              obj["title"],
          ) ?? `Report ${id.slice(0, 8)}`,
        format: str(obj["format"] ?? obj["report_format"] ?? obj["type"]),
        createdAt: str(obj["created_at"] ?? obj["generated_at"] ?? obj["date"] ?? obj["timestamp"]),
        size: num(obj["size"] ?? obj["size_bytes"] ?? obj["bytes"]),
        raw: item,
      } satisfies SavedReport;
    })
    .filter((r): r is SavedReport => r !== null);
}

/* ---------- generation response interpretation ---------- */

export interface GeneratedReport {
  kind: "file" | "metadata";
  /** Present when the response embeds file content. */
  blob?: Blob;
  filename?: string;
  /** JSON metadata to display when no file payload exists. */
  metadata?: unknown;
}

const B64_KEYS = [
  "report_base64",
  "file_base64",
  "content_base64",
  "base64",
  "data_base64",
  "report",
];
const URL_KEYS = ["download_url", "file_url", "url", "report_url", "path", "file_path"];

function mimeForFormat(format: ReportFormat): string {
  return REPORT_FORMATS.find((f) => f.value === format)?.mime ?? "application/octet-stream";
}

function b64ToBlob(b64: string, mime: string): Blob {
  const clean = b64.includes(",") ? b64.slice(b64.indexOf(",") + 1) : b64;
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export function interpretGeneration(payload: unknown, format: ReportFormat): GeneratedReport {
  const root = asRecord(payload);
  if (!root) return { kind: "metadata", metadata: payload };

  for (const key of B64_KEYS) {
    const v = root[key];
    if (typeof v === "string" && v.length > 100) {
      const isDataUrl = v.startsWith("data:");
      const mime = isDataUrl
        ? v.slice(5, v.indexOf(";")) || mimeForFormat(format)
        : mimeForFormat(format);
      const b64 = isDataUrl ? v.slice(v.indexOf(",") + 1) : v;
      try {
        return {
          kind: "file",
          blob: b64ToBlob(b64, mime),
          filename: `report.${REPORT_FORMATS.find((f) => f.value === format)?.ext ?? format}`,
        };
      } catch {
        /* fall through to metadata */
      }
    }
  }
  for (const key of URL_KEYS) {
    const v = root[key];
    if (typeof v === "string" && /^https?:\/\//i.test(v)) {
      // Remote file URL — fetch it through the same-origin path when possible.
      return { kind: "metadata", metadata: { ...root, __fileUrl: v } };
    }
  }
  return { kind: "metadata", metadata: payload };
}
