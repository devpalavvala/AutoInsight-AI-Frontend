import { apiFetch, type OpenApiDoc } from "./client";

// Module 31 — visualization endpoints on the existing FastAPI backend.
// Paths are the documented operations; they are verified against the live
// OpenAPI schema before use (see vizEndpointSupport).

const BASE = "/api/v1/analysis/datasets";

export const VIZ_ENDPOINTS = {
  visualizations: (id: string) => `${BASE}/${encodeURIComponent(id)}/visualizations`,
  eda: (id: string) => `${BASE}/${encodeURIComponent(id)}/eda`,
  statistics: (id: string) => `${BASE}/${encodeURIComponent(id)}/statistics`,
  patterns: (id: string) => `${BASE}/${encodeURIComponent(id)}/patterns`,
} as const;

export type VizEndpointKey = keyof typeof VIZ_ENDPOINTS;

export const VIZ_ENDPOINT_LABELS: Record<VizEndpointKey, string> = {
  visualizations: "Generated visualizations",
  eda: "Exploratory analysis",
  statistics: "Statistics",
  patterns: "Pattern detection",
};

export interface VizItem {
  id: string;
  title: string;
  /** Backend-reported chart type, lowercased, e.g. "histogram", "scatter". */
  type: string;
  description: string;
  /** data: URL when the backend returned a base64 chart image. */
  image: string | null;
  imageMime: string | null;
  /** Plotly figure payload ({data, layout}) returned by the backend. */
  figure: { data?: unknown[]; layout?: Record<string, unknown> } | null;
  /** Structured payload for interactive rendering. */
  data: unknown;
  /** Original backend object, for metadata-only fallbacks. */
  raw: unknown;
  /** Endpoint the item came from. */
  source: VizEndpointKey;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function pickString(obj: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === "string" && v.trim()) return v;
  }
  return "";
}

/** Detect base64 / data-URL chart images in a payload. */
function detectImage(obj: Record<string, unknown>): { url: string; mime: string } | null {
  const candidates: [string, string][] = [
    ["image_base64", "image/png"],
    ["image", "image/png"],
    ["plot_base64", "image/png"],
    ["chart_base64", "image/png"],
    ["base64", "image/png"],
    ["png_base64", "image/png"],
    ["svg_base64", "image/svg+xml"],
  ];
  for (const [key, fallbackMime] of candidates) {
    const raw = obj[key];
    if (typeof raw !== "string" || !raw.trim()) continue;
    if (raw.startsWith("data:")) {
      const mime = raw.slice(5, raw.indexOf(";")) || fallbackMime;
      return { url: raw, mime };
    }
    // Raw base64 payload.
    const mime = key.includes("svg")
      ? "image/svg+xml"
      : key.includes("jpg") || key.includes("jpeg")
        ? "image/jpeg"
        : fallbackMime;
    return { url: `data:${mime};base64,${raw}`, mime };
  }
  return null;
}

const DATA_KEYS = ["data", "chart_data", "plot_data", "series", "values", "result", "payload"];
const FIGURE_KEYS = ["figure", "plotly", "plotly_figure", "chart"];
const META_KEYS = new Set([
  "id",
  "title",
  "name",
  "type",
  "chart_type",
  "visualization_type",
  "kind",
  "description",
  "image",
  "image_base64",
  "plot_base64",
  "chart_base64",
  "base64",
  "png_base64",
  "svg_base64",
  "mime",
  "format",
  "figure",
  "plotly",
  "plotly_figure",
  "chart",
  "renderer",
  "sampled",
  "sample_size",
  "x_column",
  "y_column",
]);

function normalizeItem(raw: unknown, index: number, source: VizEndpointKey): VizItem | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  const image = detectImage(obj);
  const title =
    pickString(obj, ["title", "name", "label"]) ||
    pickString(obj, ["chart_type", "type", "visualization_type"]) ||
    `${VIZ_ENDPOINT_LABELS[source]} ${index + 1}`;
  const type = (
    pickString(obj, ["chart_type", "visualization_type", "type", "kind"]) || "chart"
  ).toLowerCase();
  const description = pickString(obj, ["description", "caption", "summary"]);

  // Plotly figure payload ({data, layout}) — the backend's chart contract.
  let figure: VizItem["figure"] = null;
  for (const k of FIGURE_KEYS) {
    const candidate = asRecord(obj[k]);
    if (candidate && (Array.isArray(candidate["data"]) || asRecord(candidate["layout"]))) {
      const fig: { data?: unknown[]; layout?: Record<string, unknown> } = {};
      if (Array.isArray(candidate["data"])) fig.data = candidate["data"];
      const layout = asRecord(candidate["layout"]);
      if (layout) fig.layout = layout;
      figure = fig;
      break;
    }
  }

  // Structured data: prefer an explicit data field, otherwise the object
  // itself minus metadata keys (still real backend fields).
  let data: unknown = null;
  for (const k of DATA_KEYS) {
    if (obj[k] !== undefined) {
      data = obj[k];
      break;
    }
  }
  if (data === null && !image && !figure) {
    const rest = Object.fromEntries(Object.entries(obj).filter(([k]) => !META_KEYS.has(k)));
    if (Object.keys(rest).length) data = rest;
  }

  const id = pickString(obj, ["id", "key", "name"]) || `${source}-${index}`;
  return {
    id,
    title,
    type,
    description,
    image: image?.url ?? null,
    imageMime: image?.mime ?? null,
    figure,
    data,
    raw,
    source,
  };
}

function unwrapItems(payload: unknown): unknown[] {
  let current = payload;
  for (let i = 0; i < 4; i++) {
    const obj = asRecord(current);
    if (!obj) break;
    const keys = Object.keys(obj);
    // Prefer a key holding the chart array itself (e.g. visualization_results.charts).
    const arrKey = keys.find(
      (k) =>
        /charts?|visuali[sz]ations|plots|items|results?|payload|data/i.test(k) &&
        Array.isArray(obj[k]),
    );
    if (arrKey) {
      current = obj[arrKey];
      continue;
    }
    // Otherwise descend one level into a container object
    // (e.g. {visualization_results: {charts: [...]}}).
    const objKey = keys.find(
      (k) => /visuali[sz]ation|results?|payload|data|charts?/i.test(k) && asRecord(obj[k]) !== null,
    );
    if (!objKey) break;
    current = obj[objKey];
  }
  return Array.isArray(current) ? current : current == null ? [] : [current];
}

/** Normalize a raw /visualizations payload into VizItems (synchronous). */
export function normalizeVisualizations(payload: unknown): VizItem[] {
  return unwrapItems(payload)
    .map((item, i) => normalizeItem(item, i, "visualizations"))
    .filter((v): v is VizItem => v !== null);
}

export async function fetchVisualizations(datasetId: string): Promise<VizItem[]> {
  const payload = await apiFetch(`${VIZ_ENDPOINTS.visualizations(datasetId)}?dataset_version=cleaned`);
  return normalizeVisualizations(payload);
}

export async function fetchEda(datasetId: string): Promise<unknown> {
  return apiFetch(`${VIZ_ENDPOINTS.eda(datasetId)}?dataset_version=cleaned`);
}

export async function fetchStatistics(datasetId: string): Promise<unknown> {
  return apiFetch(`${VIZ_ENDPOINTS.statistics(datasetId)}?dataset_version=cleaned`);
}

export async function fetchPatterns(datasetId: string): Promise<unknown> {
  return apiFetch(`${VIZ_ENDPOINTS.patterns(datasetId)}?dataset_version=cleaned`);
}

/* ---------- column & parameter discovery ---------- */

/** Best-effort column names from an EDA/statistics payload. */
export function extractColumns(payload: unknown): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (v: unknown) => {
    if (typeof v === "string" && v.trim() && !seen.has(v) && out.length < 60) {
      seen.add(v);
      out.push(v);
    }
  };
  const walk = (value: unknown, depth: number) => {
    if (depth > 4 || out.length >= 60) return;
    const obj = asRecord(value);
    if (obj) {
      for (const key of ["columns", "fields", "features", "variables", "column_names"]) {
        const arr = obj[key];
        if (Array.isArray(arr)) arr.forEach(push);
      }
      for (const v of Object.values(obj)) walk(v, depth + 1);
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value.slice(0, 50)) {
        const rec = asRecord(item);
        if (rec) Object.keys(rec).forEach(push);
      }
    }
  };
  walk(payload, 0);
  return out;
}

const VIZ_PATH_REGEX: Record<VizEndpointKey, RegExp> = {
  visualizations: /\/api\/v1\/analysis\/datasets\/[^/]+\/visualizations\/?$/,
  eda: /\/api\/v1\/analysis\/datasets\/[^/]+\/eda\/?$/,
  statistics: /\/api\/v1\/analysis\/datasets\/[^/]+\/statistics\/?$/,
  patterns: /\/api\/v1\/analysis\/datasets\/[^/]+\/patterns\/?$/,
};

/** Query parameter names declared for an endpoint in the live schema. */
export function endpointQueryParams(doc: OpenApiDoc | undefined, key: VizEndpointKey): string[] {
  const paths = doc?.paths ?? {};
  for (const [path, methods] of Object.entries(paths)) {
    if (!VIZ_PATH_REGEX[key].test(path)) continue;
    const get = methods?.["get"] as Record<string, unknown> | undefined;
    const params = [
      ...(Array.isArray(get?.["parameters"]) ? (get["parameters"] as unknown[]) : []),
      ...(Array.isArray((methods as Record<string, unknown>)?.["parameters"])
        ? ((methods as Record<string, unknown>)["parameters"] as unknown[])
        : []),
    ];
    return params
      .map((p) => asRecord(p)?.["name"])
      .filter((n): n is string => typeof n === "string");
  }
  return [];
}

/* ---------- OpenAPI support check ---------- */

/** Returns which of the four documented paths exist in the live schema. */
export function vizEndpointSupport(doc: OpenApiDoc | undefined): Record<VizEndpointKey, boolean> {
  const paths = Object.keys(doc?.paths ?? {});
  const result = {} as Record<VizEndpointKey, boolean>;
  (Object.keys(VIZ_PATH_REGEX) as VizEndpointKey[]).forEach((key) => {
    result[key] = paths.some((p) => VIZ_PATH_REGEX[key].test(p));
  });
  return result;
}
