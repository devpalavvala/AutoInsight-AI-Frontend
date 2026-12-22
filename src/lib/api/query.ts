import { apiFetch } from "./client";

// Dataset query engine — verified endpoint:
//   POST /api/v1/analysis/datasets/{id}/query
//   Form fields: question (required), top_k (optional, 1-20)
// The backend uses FastAPI Form() — the body MUST be
// application/x-www-form-urlencoded (URLSearchParams), never JSON.
// The engine detects the question intent deterministically; intents it
// does not recognize fall back to RAG inside the backend (source: "rag").

const BASE = "/api/v1/analysis/datasets";

function enc(id: string): string {
  return encodeURIComponent(id);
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
function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

export type QuerySource = "pandas" | "rag" | "unknown";

export interface QueryAnswer {
  datasetId: string | null;
  question: string;
  /** Backend intent label, e.g. row_count, mean, correlation, overview. */
  intent: string | null;
  /** "pandas" for deterministic analytics, "rag" for knowledge fallback. */
  source: QuerySource;
  detectedColumns: string[];
  /** Raw `result` payload — shape depends on intent (see QueryResultView). */
  result: unknown;
  raw: Record<string, unknown>;
}

export async function runDatasetQuery(
  datasetId: string,
  question: string,
  topK = 5,
): Promise<QueryAnswer> {
  const body = new URLSearchParams({ question, top_k: String(topK) });
  const payload = await apiFetch(`${BASE}/${enc(datasetId)}/query`, {
    method: "POST",
    body,
  });
  const obj = asRecord(payload);
  // Envelope: { success, message, query_results: {...} } — unwrap defensively.
  let qr = obj?.["query_results"];
  if (qr === undefined || qr === null) qr = obj?.["result"] ?? obj?.["data"] ?? payload;
  const q = asRecord(qr) ?? {};
  const result = q["result"];
  const sourceRaw = str(q["source"]);
  return {
    datasetId: str(q["dataset_id"]),
    question: str(q["question"]) ?? question,
    intent: str(q["intent"]),
    source: sourceRaw === "pandas" || sourceRaw === "rag" ? sourceRaw : "unknown",
    detectedColumns: arr(q["detected_columns"]).filter((c): c is string => typeof c === "string"),
    result,
    raw: q,
  };
}

/* ---------- structured result helpers ---------- */

export interface StatItem {
  label: string;
  value: string;
}

export interface QueryTable {
  columns: string[];
  rows: (string | number | null)[][];
}

const OP_LABELS: Record<string, string> = {
  mean: "Mean",
  sum: "Sum",
  maximum: "Maximum",
  minimum: "Minimum",
  median: "Median",
  standard_deviation: "Standard deviation",
};

export function operationLabel(op: string | null): string {
  if (!op) return "Value";
  return OP_LABELS[op] ?? op.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function fmtNum(v: unknown): string {
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return "—";
    return Number.isInteger(v)
      ? String(v)
      : v.toLocaleString(undefined, { maximumFractionDigits: 4 });
  }
  if (v === null || v === undefined) return "—";
  return String(v);
}

/** Extract displayable scalar stats for simple count/aggregate intents. */
export function scalarStats(result: unknown): StatItem[] {
  const r = asRecord(result);
  if (!r) return [];
  const stats: StatItem[] = [];
  const push = (label: string, v: unknown) => {
    if (v !== undefined && v !== null) stats.push({ label, value: fmtNum(v) });
  };
  push("Total rows", r["total_rows"]);
  push("Total columns", r["total_columns"]);
  push("Duplicate rows", r["duplicate_rows"]);
  push("Missing cells", r["missing_cells"]);
  push("Unique values", r["unique_count"]);
  push("Correlation", r["correlation"]);
  push("Paired records", r["paired_records"]);
  return stats;
}

/** Aggregation result: {column, operation, value, valid_records, excluded_records}. */
export function aggregationView(result: unknown): {
  column: string | null;
  operation: string | null;
  value: string;
  valid: number | null;
  excluded: number | null;
} | null {
  const r = asRecord(result);
  if (!r || r["value"] === undefined) return null;
  if (typeof r["operation"] !== "string" && typeof r["column"] !== "string") return null;
  return {
    column: str(r["column"]),
    operation: str(r["operation"]),
    value: fmtNum(r["value"]),
    valid: num(r["valid_records"]),
    excluded: num(r["excluded_records"]),
  };
}

/** Group-by result → table. */
export function groupByTable(result: unknown): {
  table: QueryTable;
  totalGroups: number | null;
  truncated: boolean;
  target: string | null;
  group: string | null;
  operation: string | null;
} | null {
  const r = asRecord(result);
  const records = arr(r?.["records"]);
  if (!r || records.length === 0) return null;
  const first = asRecord(records[0]);
  if (!first || !("group" in first) || !("value" in first)) return null;
  return {
    table: {
      columns: [str(r["group_column"]) ?? "Group", operationLabel(str(r["operation"]))],
      rows: records.map((rec) => {
        const o = asRecord(rec) ?? {};
        return [fmtNum(o["group"]), fmtNum(o["value"])];
      }),
    },
    totalGroups: num(r["total_groups"]),
    truncated: r["truncated"] === true,
    target: str(r["target_column"]),
    group: str(r["group_column"]),
    operation: str(r["operation"]),
  };
}

/** Missing-values result → table of per-column counts. */
export function missingTable(result: unknown): {
  table: QueryTable;
  total: number | null;
  columnsWithMissing: number | null;
} | null {
  const r = asRecord(result);
  const details = arr(r?.["details"]);
  if (!r || details.length === 0) return null;
  return {
    table: {
      columns: ["Column", "Missing", "Percentage"],
      rows: details.map((d) => {
        const o = asRecord(d) ?? {};
        const pct = num(o["missing_percentage"]);
        return [
          str(o["column"]) ?? "—",
          fmtNum(o["missing_count"]),
          pct === null ? "—" : `${pct}%`,
        ];
      }),
    },
    total: num(r["total_missing_cells"]),
    columnsWithMissing: num(r["columns_with_missing_values"]),
  };
}

/** Unique-values result → count + values list info. */
export function uniqueView(result: unknown): {
  column: string | null;
  count: number | null;
  values: unknown[];
  truncated: boolean;
} | null {
  const r = asRecord(result);
  if (!r || r["unique_count"] === undefined) return null;
  return {
    column: str(r["column"]),
    count: num(r["unique_count"]),
    values: arr(r["values"]),
    truncated: r["truncated"] === true,
  };
}

/** Column-name list result. */
export function columnList(result: unknown): string[] {
  const r = asRecord(result);
  return arr(r?.["columns"]).filter((c): c is string => typeof c === "string");
}

/** Overview result → ordered stat items. */
export function overviewStats(result: unknown): StatItem[] {
  const r = asRecord(result);
  if (!r) return [];
  const stats: StatItem[] = [];
  const push = (label: string, v: unknown) => {
    if (v !== undefined && v !== null) stats.push({ label, value: fmtNum(v) });
  };
  push("Rows", r["rows"]);
  push("Columns", r["columns"]);
  push("Missing cells", r["missing_cells"]);
  push("Duplicate rows", r["duplicate_rows"]);
  return stats;
}

/** Correlation result → stat items + direction. */
export function correlationView(result: unknown): {
  c1: string | null;
  c2: string | null;
  method: string | null;
  value: string;
  paired: number | null;
  direction: string | null;
} | null {
  const r = asRecord(result);
  if (!r || r["correlation"] === undefined) return null;
  return {
    c1: str(r["column_1"]),
    c2: str(r["column_2"]),
    method: str(r["method"]),
    value: fmtNum(r["correlation"]),
    paired: num(r["paired_records"]),
    direction: str(r["direction"]),
  };
}
