import { apiFetch } from "./client";

// Module 29 — dataset management, ported from the supplied frontend patch and
// adapted to the shared authenticated client. Verified endpoints:
//   GET    /api/v1/analysis/cloud/datasets
//   POST   /api/v1/analysis/cloud/datasets/upload   (multipart "file")
//   GET    /api/v1/analysis/cloud/datasets/{id}
//   GET    /api/v1/analysis/cloud/datasets/{id}/preview
//   GET    /api/v1/analysis/datasets/{id}/profile
//   GET    /api/v1/analysis/datasets/{id}/eda

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const DATASET_TYPES = [".csv", ".xlsx", ".json"];

export function validateDatasetFile(file: File): File {
  if (!file || typeof file.name !== "string") throw new Error("Choose a dataset file.");
  if (!DATASET_TYPES.some((ext) => file.name.toLowerCase().endsWith(ext)))
    throw new Error("Choose a CSV, XLSX or JSON file.");
  if (!Number.isFinite(file.size) || file.size <= 0) throw new Error("The selected file is empty.");
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("File exceeds the 25 MB upload limit.");
  return file;
}

function datasetId(id: string): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
    throw new Error("Invalid dataset ID.");
  return id;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/** FastAPI may return a {success:false,detail} error or a bare payload. */
function unwrap(payload: unknown): Record<string, unknown> {
  const obj = asRecord(payload);
  if (!obj) throw new Error("Unexpected response from the backend.");
  if (obj["success"] === false) {
    const detail = obj["detail"] ?? obj["message"] ?? "Request failed.";
    throw new Error(typeof detail === "string" ? detail : "Request failed.");
  }
  return obj;
}

export interface DatasetRow {
  id: string;
  filename: string | null;
  file_type: string | null;
  file_size: number | null;
  row_count: number | null;
  column_count: number | null;
  created_at: string | null;
  status: string | null;
  raw: Record<string, unknown>;
}

export async function listDatasets(): Promise<DatasetRow[]> {
  const body = unwrap(await apiFetch("/api/v1/analysis/cloud/datasets"));
  const list = body["datasets"];
  if (!Array.isArray(list)) throw new Error("Dataset list is unavailable.");
  return list
    .map((row) => {
      const obj = asRecord(row);
      if (!obj) return null;
      const id = typeof obj["id"] === "string" ? obj["id"] : null;
      if (!id) return null;
      return {
        id,
        filename: typeof obj["filename"] === "string" ? obj["filename"] : null,
        file_type: typeof obj["file_type"] === "string" ? obj["file_type"] : null,
        file_size: typeof obj["file_size"] === "number" ? obj["file_size"] : null,
        row_count: typeof obj["row_count"] === "number" ? obj["row_count"] : null,
        column_count: typeof obj["column_count"] === "number" ? obj["column_count"] : null,
        created_at: typeof obj["created_at"] === "string" ? obj["created_at"] : null,
        status: typeof obj["status"] === "string" ? obj["status"] : null,
        raw: obj,
      } satisfies DatasetRow;
    })
    .filter((r): r is DatasetRow => r !== null);
}

export async function uploadDataset(file: File): Promise<{ id: string }> {
  validateDatasetFile(file);
  const body = new FormData();
  body.append("file", file);
  const data = unwrap(
    await apiFetch("/api/v1/analysis/cloud/datasets/upload", { method: "POST", body }),
  );
  const id = data["dataset_id"];
  if (typeof id !== "string") throw new Error("Upload response did not include a dataset ID.");
  datasetId(id);
  return { id };
}

export async function getDataset(id: string): Promise<Record<string, unknown>> {
  const data = unwrap(await apiFetch(`/api/v1/analysis/cloud/datasets/${datasetId(id)}`));
  const ds = asRecord(data["dataset"]);
  if (!ds || ds["id"] !== id)
    throw new Error("Dataset metadata did not match the requested dataset.");
  return ds;
}

export interface DatasetPreview {
  dataset_id: string;
  rows: number | null;
  columns: number | null;
  column_names: string[];
  preview: Record<string, unknown>[];
  raw: Record<string, unknown>;
}

export async function previewDataset(id: string): Promise<DatasetPreview> {
  const data = unwrap(await apiFetch(`/api/v1/analysis/cloud/datasets/${datasetId(id)}/preview`));
  const columns = data["column_names"];
  const rows = data["preview"];
  if (
    data["dataset_id"] !== id ||
    !Array.isArray(columns) ||
    !columns.every((c) => typeof c === "string") ||
    !Array.isArray(rows) ||
    !rows.every((r) => asRecord(r) !== null)
  ) {
    throw new Error("Unexpected dataset preview response.");
  }
  return {
    dataset_id: id,
    rows: typeof data["rows"] === "number" ? data["rows"] : null,
    columns: typeof data["columns"] === "number" ? data["columns"] : null,
    column_names: columns as string[],
    preview: rows as Record<string, unknown>[],
    raw: data,
  };
}

export async function runDatasetAnalysis(id: string, mode: "profile" | "eda"): Promise<unknown> {
  const data = unwrap(await apiFetch(`/api/v1/analysis/datasets/${datasetId(id)}/${mode}`));
  const result = data[mode === "profile" ? "profile" : "eda_results"] ?? data[mode];
  if (data["dataset_id"] !== undefined && data["dataset_id"] !== id)
    throw new Error("Analysis result did not match the requested dataset.");
  if (result === undefined || result === null) throw new Error("Analysis result is missing.");
  return result;
}

export function fileTypeOf(row: { file_type?: string | null; filename?: string | null }): string {
  return String(
    row.file_type ||
      String(row.filename || "")
        .split(".")
        .pop() ||
      "",
  ).toLowerCase();
}

export function filterDatasets(
  rows: DatasetRow[],
  search: string,
  type: string,
  sorting: "newest" | "name" | "size",
): DatasetRow[] {
  const term = search.trim().toLowerCase();
  const result = rows.filter(
    (row) =>
      String(row.filename || "")
        .toLowerCase()
        .includes(term) &&
      (type === "all" || fileTypeOf(row) === type),
  );
  if (sorting === "name")
    return result.sort((a, b) => String(a.filename || "").localeCompare(String(b.filename || "")));
  if (sorting === "size") return result.sort((a, b) => (b.file_size ?? 0) - (a.file_size ?? 0));
  return result.sort(
    (a, b) => (Date.parse(b.created_at ?? "") || 0) - (Date.parse(a.created_at ?? "") || 0),
  );
}

export function cellText(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v >= 10 ? 0 : 1)} ${units[i]}`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString();
}
