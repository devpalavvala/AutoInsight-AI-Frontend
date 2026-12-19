// OpenAPI-driven discovery of analysis endpoints for Module 30.
// Nothing here invents endpoints: every operation below is matched from the
// backend's own /openapi.json schema, and only GET operations that accept a
// dataset identifier in the path are executed.

import { apiFetch, type OpenApiDoc } from "./client";

export interface EndpointInfo {
  path: string;
  method: string;
  summary: string;
  tags: string[];
  /** Path template with the dataset id already substituted. */
  concretePath: string;
  /** True when the schema operation declares a request body. */
  hasRequestBody: boolean;
  /** True when the operation was derived from the schema (always, here). */
  fromSchema: true;
}

const HTTP_METHODS = ["get", "post", "put", "patch", "delete"] as const;

interface RawOp {
  path: string;
  method: string;
  op: Record<string, unknown>;
}

function collectOperations(doc: OpenApiDoc): RawOp[] {
  const ops: RawOp[] = [];
  for (const [path, methods] of Object.entries(doc.paths ?? {})) {
    for (const [method, op] of Object.entries(methods ?? {})) {
      if ((HTTP_METHODS as readonly string[]).includes(method) && op && typeof op === "object") {
        ops.push({ path, method: method.toUpperCase(), op: op as Record<string, unknown> });
      }
    }
  }
  return ops;
}

/** Extract the path-parameter name that identifies a dataset, if any. */
function datasetParamName(path: string): string | null {
  const params = [...path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1] ?? "");
  const dataset = params.find((p) => /dataset|data_?id|file/i.test(p));
  if (dataset) return dataset;
  // Fall back to a lone {id}-style param on a dataset-scoped path.
  const only = params.length === 1 ? params[0] : undefined;
  if (/dataset/i.test(path) && only) return only;
  return null;
}

function describeOp(op: Record<string, unknown>): { summary: string; tags: string[] } {
  const summaryRaw = op["summary"];
  const opIdRaw = op["operationId"];
  const summary =
    typeof summaryRaw === "string" ? summaryRaw : typeof opIdRaw === "string" ? opIdRaw : "";
  const tagsRaw = op["tags"];
  const tags = Array.isArray(tagsRaw)
    ? tagsRaw.filter((t): t is string => typeof t === "string")
    : [];
  return { summary, tags };
}

/** All dataset-scoped operations in the schema, with the id substituted. */
export function datasetEndpoints(doc: OpenApiDoc, datasetId: string): EndpointInfo[] {
  const out: EndpointInfo[] = [];
  for (const { path, method, op } of collectOperations(doc)) {
    if (!/dataset/i.test(path)) continue;
    const param = datasetParamName(path);
    if (!param) continue;
    // Skip operations with other required path params we cannot satisfy.
    const allParams = [...path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1] ?? "");
    if (allParams.some((p) => p !== param)) continue;
    const concretePath = path.replace(`{${param}}`, encodeURIComponent(datasetId));
    const { summary, tags } = describeOp(op);
    out.push({
      path,
      method,
      summary,
      tags,
      concretePath,
      hasRequestBody: op["requestBody"] != null,
      fromSchema: true,
    });
  }
  return out;
}

export type AnalysisTab = "overview" | "cleaning" | "eda" | "stats" | "patterns" | "insights";

export const ANALYSIS_TABS: { id: AnalysisTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "cleaning", label: "Data Cleaning" },
  { id: "eda", label: "Exploratory Data Analysis" },
  { id: "stats", label: "Statistical Intelligence" },
  { id: "patterns", label: "Pattern Detection" },
  { id: "insights", label: "Intelligent Insights" },
];

// Keyword groups used only to *rank* schema endpoints for each tab.
// Ranking never fabricates an endpoint — unmatched tabs simply show no results.
const TAB_PATTERNS: Record<AnalysisTab, RegExp> = {
  overview: /overview|profile|inspect|metadata|dimension|quality|info|shape|missing|duplicate/i,
  cleaning: /clean|missing|imput|duplicate|preprocess|fill|null/i,
  eda: /eda|explor|describe|distribut|skew|kurtosis|unique|categor|summar|statistic/i,
  stats: /correl|pearson|spearman|hypothes|significan|confidence|statistic|relation/i,
  patterns: /outlier|anomal|pattern|relationship|detect/i,
  insights: /insight|finding|recommend|key.?finding|conclusion|interpret/i,
};

const OVERVIEW_EXCLUDE = /correl|outlier|anomal|insight|clean|hypothes/i;

export function endpointsForTab(
  endpoints: EndpointInfo[],
  tab: AnalysisTab,
  limit = 6,
): EndpointInfo[] {
  const scored = endpoints
    .map((ep) => {
      const haystack = `${ep.path} ${ep.summary} ${ep.tags.join(" ")}`;
      let score = TAB_PATTERNS[tab].test(haystack) ? 2 : 0;
      if (tab === "overview" && OVERVIEW_EXCLUDE.test(haystack)) score -= 2;
      return { ep, score };
    })
    .filter((s) => s.score > 0 || (tab === "overview" && s.ep.method === "GET"))
    .sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const picked: EndpointInfo[] = [];
  for (const { ep } of scored) {
    const key = `${ep.method} ${ep.path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(ep);
    if (picked.length >= limit) break;
  }
  return picked;
}

/** Dataset list candidates: GET operations whose path looks like a dataset
 * collection and which take no path parameters. */
export function datasetListEndpoints(doc: OpenApiDoc): EndpointInfo[] {
  const out: EndpointInfo[] = [];
  for (const { path, method, op } of collectOperations(doc)) {
    if (method !== "GET") continue;
    if (!/dataset/i.test(path)) continue;
    if (/\{[^}]+\}/.test(path)) continue;
    const { summary, tags } = describeOp(op);
    out.push({
      path,
      method,
      summary,
      tags,
      concretePath: path,
      hasRequestBody: op["requestBody"] != null,
      fromSchema: true,
    });
  }
  return out;
}

/**
 * Executes a schema operation. GETs always run; POSTs run only when the schema
 * declares no request body (e.g. the backend's /clean operation). Operations
 * with bodies or destructive methods are surfaced but never auto-executed.
 */
export async function runEndpoint(ep: EndpointInfo): Promise<unknown> {
  if (ep.method === "GET") return apiFetch(ep.concretePath);
  if (ep.method === "POST" && !ep.hasRequestBody) {
    return apiFetch(ep.concretePath, { method: "POST" });
  }
  throw new Error(
    ep.hasRequestBody
      ? `Operation ${ep.method} ${ep.path} requires a request body and is not run automatically.`
      : `Operation ${ep.method} ${ep.path} is not supported for automated runs.`,
  );
}

/* ---------- dataset list payload extraction ---------- */

export interface DatasetOption {
  id: string;
  label: string;
}

function unwrapListPayload(value: unknown): unknown {
  let current = value;
  for (let i = 0; i < 4; i++) {
    if (current && typeof current === "object" && !Array.isArray(current)) {
      const obj = current as Record<string, unknown>;
      const key = Object.keys(obj).find((k) => /data|datasets|items|results|records/i.test(k));
      if (key && Object.keys(obj).length <= 4) {
        current = obj[key];
        continue;
      }
    }
    break;
  }
  return current;
}

/** Shape-agnostic extraction of {id,label} pairs from a dataset list payload. */
export function extractDatasets(payload: unknown): DatasetOption[] {
  const v = unwrapListPayload(payload);
  if (!Array.isArray(v)) return [];
  const out: DatasetOption[] = [];
  for (const item of v) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const idKey =
      Object.keys(obj).find((k) => /^(id|dataset_?id|data_?id|file_?id)$/i.test(k)) ??
      Object.keys(obj).find((k) => /id$/i.test(k));
    if (!idKey) continue;
    const id = obj[idKey];
    if (id === null || id === undefined) continue;
    const nameKey = Object.keys(obj).find((k) => /name|filename|file_name|title/i.test(k));
    const label = nameKey ? String(obj[nameKey]) : String(id);
    out.push({ id: String(id), label });
  }
  return out;
}
