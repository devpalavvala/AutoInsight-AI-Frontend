import { apiFetch, apiFetchBlob, ApiError } from "./client";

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
  // Accept any non-empty single path segment (UUIDs and other backend ID formats).
  if (typeof id !== "string" || !id.trim() || id.includes("/") || id.includes("?"))
    throw new Error("Invalid dataset ID.");
  return id.trim();
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/** FastAPI may return a {success:false,detail} error or a bare payload. */
function unwrap(payload: unknown): Record<string, unknown> {
  const obj = asRecord(payload);
  if (!obj) throw new Error("Unexpected response from the service.");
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
  /** True when the dataset has a persisted cleaned file in storage. */
  has_cleaned: boolean;
  cleaned_row_count: number | null;
  cleaned_column_count: number | null;
  cleaned_at: string | null;
  raw: Record<string, unknown>;
}

export async function listDatasets(): Promise<DatasetRow[]> {
  const body = unwrap(await apiFetch("/api/v1/analysis/cloud/datasets"));
  // Accept common envelope shapes: {datasets:[...]}, {data:[...]}, {items:[...]}, or a bare array.
  let list: unknown = body["datasets"] ?? body["data"] ?? body["items"] ?? body["results"];
  if (list === undefined && Array.isArray(body)) list = body;
  if (!Array.isArray(list)) {
    // Some backends wrap the payload one level deeper, e.g. {success:true, data:{datasets:[...]}}.
    for (const v of Object.values(body)) {
      const inner = asRecord(v);
      if (inner) {
        const candidate = inner["datasets"] ?? inner["data"] ?? inner["items"] ?? inner["results"];
        if (Array.isArray(candidate)) {
          list = candidate;
          break;
        }
      }
    }
  }
  if (!Array.isArray(list)) throw new Error("Dataset list is unavailable.");
  return list
    .map((row) => {
      const obj = asRecord(row);
      if (!obj) return null;
      const pickStr = (...keys: string[]) =>
        keys.map((k) => obj[k]).find((v) => typeof v === "string" && v) as string | undefined;
      const pickNum = (...keys: string[]) =>
        keys.map((k) => obj[k]).find((v) => typeof v === "number" && Number.isFinite(v)) as
          number | undefined;
      const id = pickStr("id", "dataset_id", "uuid", "datasetId");
      if (!id) return null;
      return {
        id,
        filename: pickStr("filename", "name", "file_name", "original_filename") ?? null,
        file_type: pickStr("file_type", "type", "format", "extension") ?? null,
        file_size: pickNum("file_size", "size", "size_bytes", "file_size_bytes") ?? null,
        row_count: pickNum("row_count", "rows", "num_rows") ?? null,
        column_count: pickNum("column_count", "columns", "num_columns") ?? null,
        created_at: pickStr("created_at", "uploaded_at", "createdAt", "timestamp") ?? null,
        status: pickStr("status", "state") ?? null,
        has_cleaned:
          typeof obj["cleaned_storage_path"] === "string" &&
          (obj["cleaned_storage_path"] as string).length > 0,
        cleaned_row_count: pickNum("cleaned_row_count", "clean_rows") ?? null,
        cleaned_column_count: pickNum("cleaned_column_count", "clean_columns") ?? null,
        cleaned_at: pickStr("cleaned_at", "cleanedAt") ?? null,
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
  // Accept dataset_id at top level or nested under dataset/data.
  const nested = asRecord(data["dataset"]) ?? asRecord(data["data"]);
  const id =
    data["dataset_id"] ??
    data["id"] ??
    nested?.["id"] ??
    nested?.["dataset_id"] ??
    (typeof data["dataset"] === "string" ? data["dataset"] : undefined);
  if (typeof id !== "string" || !id.trim())
    throw new Error("Upload response did not include a dataset ID.");
  return { id: id.trim() };
}

export async function getDataset(id: string): Promise<Record<string, unknown>> {
  const data = unwrap(await apiFetch(`/api/v1/analysis/cloud/datasets/${datasetId(id)}`));
  const ds =
    asRecord(data["dataset"]) ??
    asRecord(data["data"]) ??
    (Object.keys(data).length <= 8 ? data : null);
  if (!ds) throw new Error("Dataset metadata response was empty.");
  const returnedId = ds["id"] ?? ds["dataset_id"];
  if (returnedId !== undefined && String(returnedId) !== id)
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

export async function previewDataset(
  id: string,
  datasetVersion: "raw" | "cleaned" = "raw",
): Promise<DatasetPreview> {
  const data = unwrap(
    await apiFetch(
      `/api/v1/analysis/cloud/datasets/${datasetId(id)}/preview?dataset_version=${datasetVersion}`,
    ),
  );
  // Tolerant field discovery — backends vary: column_names|columns|fields,
  // preview|data|sample|rows(array), objects or positional arrays.
  const returnedId = data["dataset_id"] ?? data["id"];
  if (returnedId !== undefined && String(returnedId) !== id)
    throw new Error("Preview did not match the requested dataset.");

  let columns = data["column_names"] ?? data["columns"] ?? data["fields"];
  let rows = data["preview"] ?? data["data"] ?? data["sample"];
  if (!Array.isArray(rows) && Array.isArray(data["rows"])) rows = data["rows"];

  // Positional array rows → objects keyed by column name (once known).
  const normalizeRow = (r: unknown): Record<string, unknown> | null => {
    if (asRecord(r)) return r as Record<string, unknown>;
    if (Array.isArray(r) && Array.isArray(columns)) {
      const obj: Record<string, unknown> = {};
      (columns as unknown[]).forEach((c, i) => {
        if (typeof c === "string") obj[c] = r[i] ?? null;
      });
      return obj;
    }
    return null;
  };

  if (!Array.isArray(rows)) throw new Error("Unexpected dataset preview response.");
  const normalized = rows.map(normalizeRow);
  if (normalized.every((r) => r === null)) throw new Error("Unexpected dataset preview response.");

  // Derive column names from the first object row when not provided.
  if (!Array.isArray(columns) || !columns.every((c) => typeof c === "string")) {
    const first = normalized.find((r) => r !== null);
    columns = first ? Object.keys(first) : [];
  }

  const rowCount =
    typeof data["rows"] === "number" && !Array.isArray(data["rows"])
      ? data["rows"]
      : typeof data["row_count"] === "number"
        ? data["row_count"]
        : null;
  const colCount =
    typeof data["columns"] === "number" && !Array.isArray(data["columns"])
      ? data["columns"]
      : Array.isArray(columns)
        ? columns.length
        : null;

  // Columns may arrive as strings or as {name: ...} descriptors.
  const columnNames = (Array.isArray(columns) ? columns : [])
    .map((c) =>
      typeof c === "string"
        ? c
        : typeof asRecord(c)?.["name"] === "string"
          ? (asRecord(c)?.["name"] as string)
          : null,
    )
    .filter((c): c is string => typeof c === "string" && c.length > 0);

  return {
    dataset_id: id,
    rows: rowCount,
    columns: colCount,
    column_names: columnNames,
    preview: normalized.filter((r): r is Record<string, unknown> => r !== null),
    raw: data,
  };
}

export async function runDatasetAnalysis(
  id: string,
  mode: "profile" | "eda",
  datasetVersion: "raw" | "cleaned" = "raw",
): Promise<unknown> {
  const data = unwrap(
    await apiFetch(
      `/api/v1/analysis/datasets/${datasetId(id)}/${mode}?dataset_version=${datasetVersion}`,
    ),
  );
  const result = data[mode === "profile" ? "profile" : "eda_results"] ?? data[mode];
  if (data["dataset_id"] !== undefined && data["dataset_id"] !== id)
    throw new Error("Analysis result did not match the requested dataset.");
  if (result === undefined || result === null) throw new Error("Analysis result is missing.");
  return result;
}

/* ---------- persisted data cleaning ---------- */

export interface CleanedInfo {
  storagePath: string | null;
  filename: string | null;
  fileFormat: string | null;
  rowCount: number | null;
  columnCount: number | null;
  cleanedAt: string | null;
}

/** Collect the dataset record plus every nested object that mentions cleaning
 * (has a key starting with "clean") — cleaned_* fields may live inside
 * cleaned_file / metadata / details sub-objects. */
function cleanedScopes(root: Record<string, unknown> | null): Record<string, unknown>[] {
  const scopes: Record<string, unknown>[] = [];
  const walk = (node: unknown, depth: number) => {
    if (depth > 5 || !node || typeof node !== "object" || Array.isArray(node)) return;
    const obj = node as Record<string, unknown>;
    let mentionsClean = false;
    for (const [k, v] of Object.entries(obj)) {
      if (/^clean/i.test(k)) {
        mentionsClean = true;
        // The value of a clean* key (e.g. cleaned_file:{...}) is itself a scope.
        if (v && typeof v === "object" && !Array.isArray(v)) scopes.push(v as Record<string, unknown>);
      }
    }
    if (mentionsClean) scopes.push(obj);
    for (const v of Object.values(obj)) walk(v, depth + 1);
  };
  if (root) walk(root, 0);
  return scopes;
}

function pickFromScopes(
  scopes: Record<string, unknown>[],
  keys: string[],
  type: "string" | "number",
): string | number | null {
  const lowered = keys.map((k) => k.toLowerCase());
  for (const scope of scopes) {
    for (const [k, v] of Object.entries(scope)) {
      if (!lowered.includes(k.toLowerCase())) continue;
      if (type === "string" ? typeof v === "string" && v : typeof v === "number" && Number.isFinite(v))
        return v as string | number;
    }
  }
  return null;
}

/** Extract cleaned-dataset metadata from a dataset record (list row, detail
 * payload, or nested under dataset/data/metadata/cleaned_file). Generic keys
 * like filename/row_count are only trusted inside cleaning-scoped objects so
 * the original dataset's own fields are never mistaken for cleaned ones. */
export function getCleanedInfo(metadata: Record<string, unknown> | null | undefined): CleanedInfo {
  const inner = asRecord(metadata?.["dataset"]) ?? asRecord(metadata?.["data"]) ?? metadata ?? null;
  const scopes = cleanedScopes(inner);
  const str = (...keys: string[]) => {
    const v = pickFromScopes(scopes, keys, "string");
    return typeof v === "string" ? v : null;
  };
  const num = (...keys: string[]) => {
    const v = pickFromScopes(scopes, keys, "number");
    return typeof v === "number" ? v : null;
  };
  return {
    storagePath: str("cleaned_storage_path", "clean_storage_path", "storage_path", "file_path"),
    filename: str("cleaned_filename", "clean_filename", "filename"),
    fileFormat: str("cleaned_file_format", "clean_file_format", "file_format", "format"),
    rowCount: num("cleaned_row_count", "clean_row_count", "row_count", "rows"),
    columnCount: num("cleaned_column_count", "clean_column_count", "column_count", "columns"),
    cleanedAt: str("cleaned_at", "cleanedat", "cleaned_timestamp"),
  };
}

export function hasCleanedDataset(metadata: Record<string, unknown> | null | undefined): boolean {
  return !!getCleanedInfo(metadata).storagePath;
}

export interface CleanDatasetResult {
  success: boolean;
  cleaningReport: unknown;
  cleanedPreview: unknown;
  cleanedFile: Record<string, unknown> | null;
  raw: Record<string, unknown>;
}

/** POST /clean — runs cleaning AND persists the cleaned CSV to storage.
 * Rerunning replaces the previously cleaned dataset. */
export async function cleanDataset(id: string): Promise<CleanDatasetResult> {
  const data = unwrap(
    await apiFetch(`/api/v1/analysis/datasets/${datasetId(id)}/clean`, { method: "POST" }),
  );
  const file = asRecord(data["cleaned_file"]);
  return {
    success: data["success"] !== false,
    cleaningReport: data["cleaning_report"] ?? null,
    cleanedPreview: data["cleaned_preview"] ?? null,
    cleanedFile: file,
    raw: data,
  };
}

/** Filename from a Content-Disposition header, RFC 5987 aware. */
export function filenameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const star = /filename\*=(?:UTF-8'')?([^;]+)/i.exec(header);
  if (star?.[1]) {
    try {
      return decodeURIComponent(star[1].trim().replace(/^"|"$/g, ""));
    } catch {
      /* fall through */
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain?.[1]?.trim() || null;
}

/** GET /cleaned/download — streams the persisted cleaned CSV. */
export async function downloadCleanedDataset(
  id: string,
): Promise<{ blob: Blob; filename: string }> {
  try {
    const { blob, headers } = await apiFetchBlob(
      `/api/v1/analysis/datasets/${datasetId(id)}/cleaned/download`,
    );
    const filename =
      filenameFromDisposition(headers.get("Content-Disposition")) ?? "dataset_cleaned.csv";
    return { blob, filename };
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) {
      throw new Error("This dataset has not been cleaned yet.");
    }
    throw e;
  }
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
