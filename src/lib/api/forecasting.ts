import { apiFetch } from "./client";

// Module 33 — forecasting on the existing FastAPI backend.
// Endpoint verified against /openapi.json:
//   GET /api/v1/analysis/datasets/{dataset_id}/forecast
//   query: target_column (required), date_column, periods, frequency,
//          aggregation, seasonal_period

export const FORECAST_PATH = "/api/v1/analysis/datasets";

export function forecastPath(datasetId: string): string {
  return `${FORECAST_PATH}/${encodeURIComponent(datasetId)}/forecast`;
}

export interface ForecastParams {
  targetColumn: string;
  dateColumn?: string | undefined;
  periods?: number | undefined;
  frequency?: string | undefined;
  aggregation?: string | undefined;
  seasonalPeriod?: number | null | undefined;
}

export function forecastQueryString(p: ForecastParams): string {
  const qs = new URLSearchParams();
  qs.set("target_column", p.targetColumn);
  if (p.dateColumn) qs.set("date_column", p.dateColumn);
  if (p.periods != null) qs.set("periods", String(p.periods));
  if (p.frequency) qs.set("frequency", p.frequency);
  if (p.aggregation) qs.set("aggregation", p.aggregation);
  if (p.seasonalPeriod != null) qs.set("seasonal_period", String(p.seasonalPeriod));
  return qs.toString();
}

export async function fetchForecast(datasetId: string, params: ForecastParams): Promise<unknown> {
  const qs = forecastQueryString(params);
  return apiFetch(`${forecastPath(datasetId)}?${qs}&dataset_version=cleaned`);
}

/* ---------- response normalization ---------- */

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function str(v: unknown): string | null {
  return typeof v === "string" && v ? v : null;
}

export interface SeriesPoint {
  date: string;
  value: number;
  lower?: number | null;
  upper?: number | null;
}

export interface ForecastData {
  history: SeriesPoint[];
  forecast: SeriesPoint[];
  /** Names of interval fields actually returned by the backend. */
  intervalFields: string[];
  model: Record<string, unknown> | null;
  metrics: Record<string, number>;
  modelComparison: Record<string, unknown>[];
  failedModels: string[];
  detectedDateColumns: string[];
  trend: string | null;
  seasonality: unknown;
  raw: unknown;
}

function toPoint(item: unknown): SeriesPoint | null {
  const obj = asRecord(item);
  if (!obj) return null;
  const date = str(obj["date"] ?? obj["ds"] ?? obj["timestamp"] ?? obj["time"] ?? obj["x"]);
  const value = num(
    obj["value"] ??
      obj["y"] ??
      obj["actual"] ??
      obj["predicted"] ??
      obj["prediction"] ??
      obj["forecast"] ??
      obj["mean"],
  );
  if (!date || value === null) return null;
  const lower = num(obj["lower"] ?? obj["lower_bound"] ?? obj["yhat_lower"] ?? obj["pi_lower"]);
  const upper = num(obj["upper"] ?? obj["upper_bound"] ?? obj["yhat_upper"] ?? obj["pi_upper"]);
  return { date, value, lower, upper };
}

function toSeries(v: unknown): SeriesPoint[] {
  if (!Array.isArray(v)) return [];
  return v.map(toPoint).filter((p): p is SeriesPoint => p !== null);
}

function findKey(obj: Record<string, unknown>, re: RegExp): unknown {
  const key = Object.keys(obj).find((k) => re.test(k));
  return key ? obj[key] : undefined;
}

/** Unwrap the forecast_results property specifically, then fall back. */
export function normalizeForecast(payload: unknown): ForecastData {
  const root = asRecord(payload) ?? {};
  const fr = asRecord(root["forecast_results"]) ?? root;

  // History candidates — backend returns historical_data[].actual.
  const historyRaw =
    fr["historical"] ??
    fr["history"] ??
    fr["historical_data"] ??
    fr["historical_values"] ??
    fr["train"] ??
    fr["actuals"] ??
    findKey(fr, /histor|actual|train|observed/i);
  const history = toSeries(historyRaw);

  // Forecast candidates — backend returns forecast_data[].predicted.
  const forecastRaw =
    fr["predictions"] ??
    fr["forecast"] ??
    fr["forecast_data"] ??
    fr["future"] ??
    fr["yhat"] ??
    fr["forecast_values"] ??
    findKey(fr, /forecast|predict|future|yhat/i);
  const forecast = toSeries(forecastRaw);

  // Interval fields actually present on forecast points.
  const intervalFields = new Set<string>();
  for (const item of Array.isArray(forecastRaw) ? forecastRaw : []) {
    const obj = asRecord(item);
    if (!obj) continue;
    for (const k of Object.keys(obj)) {
      if (/lower|upper|bound|interval|pi_|conf/i.test(k)) intervalFields.add(k);
    }
  }

  // Model info: backend returns best_model (string) + model_comparison rows.
  const modelComparison = (Array.isArray(fr["model_comparison"]) ? fr["model_comparison"] : [])
    .map(asRecord)
    .filter((r): r is Record<string, unknown> => r !== null);
  const failedModels = (Array.isArray(fr["failed_models"]) ? fr["failed_models"] : [])
    .map((f) => (typeof f === "string" ? f : str(asRecord(f)?.["model"])))
    .filter((f): f is string => typeof f === "string");
  const detectedDateColumns = (
    Array.isArray(fr["detected_date_columns"]) ? fr["detected_date_columns"] : []
  ).filter((c): c is string => typeof c === "string");
  const model: Record<string, unknown> = {
    ...(asRecord(fr["model"] ?? fr["model_info"] ?? root["model"]) ?? {}),
    ...(str(fr["best_model"])
      ? { best_model: fr["best_model"], selection_metric: fr["selection_metric"] }
      : {}),
    ...(str(fr["date_column"]) ? { date_column: fr["date_column"] } : {}),
    ...(str(fr["target_column"]) ? { target_column: fr["target_column"] } : {}),
    ...(str(fr["frequency"]) ? { frequency: fr["frequency"] } : {}),
    ...(str(fr["aggregation"]) ? { aggregation: fr["aggregation"] } : {}),
  };
  const hasModelInfo = Object.keys(model).length > 0;

  const metricsRaw = asRecord(
    fr["metrics"] ??
      fr["evaluation"] ??
      fr["evaluation_metrics"] ??
      fr["summary"] ??
      root["metrics"],
  );
  const metrics: Record<string, number> = {};
  if (metricsRaw) {
    for (const [k, v] of Object.entries(metricsRaw)) {
      const n = num(v);
      if (n !== null) metrics[k] = n;
    }
  }
  // Best model's own scores (backend sorts model_comparison by MAE ascending).
  const bestRow = modelComparison[0];
  if (bestRow) {
    for (const [k, v] of Object.entries(bestRow)) {
      const n = num(v);
      if (n !== null && !(k in metrics)) metrics[k] = n;
    }
  }
  const trend = str(fr["trend"] ?? fr["detected_trend"] ?? root["trend"]);
  const seasonality = fr["seasonality"] ?? fr["seasonal"] ?? root["seasonality"] ?? null;

  return {
    history,
    forecast,
    intervalFields: [...intervalFields],
    model: hasModelInfo ? model : null,
    metrics,
    modelComparison,
    failedModels,
    detectedDateColumns,
    trend,
    seasonality,
    raw: payload,
  };
}

/* ---------- column info (name + dtype when the EDA payload provides it) ---------- */

export interface ColumnInfo {
  name: string;
  dtype: string | null;
}

/** Authoritative column list from a dataset profile payload
 *  (profile_dataset → column_details: [{name, detected_type, data_type}]). */
export function extractProfileColumns(payload: unknown): ColumnInfo[] {
  const seen = new Map<string, string | null>();
  const collect = (value: unknown, depth: number) => {
    if (depth > 4 || seen.size >= 200) return;
    const obj = asRecord(value);
    if (!obj) return;
    for (const [k, val] of Object.entries(obj)) {
      if (/column_?details|columns|fields|schema/i.test(k) && Array.isArray(val)) {
        for (const item of val) {
          const rec = asRecord(item);
          if (!rec) continue;
          const name = rec["name"] ?? rec["column"] ?? rec["column_name"];
          if (typeof name !== "string" || !name || seen.has(name)) continue;
          const dtype = rec["detected_type"] ?? rec["dtype"] ?? rec["data_type"] ?? rec["type"];
          seen.set(name, typeof dtype === "string" ? dtype : null);
        }
      }
      collect(val, depth + 1);
    }
  };
  collect(payload, 0);
  return [...seen.entries()].map(([name, dtype]) => ({ name, dtype }));
}

export function extractColumnInfo(payload: unknown): ColumnInfo[] {
  const seen = new Map<string, string | null>();
  const add = (name: unknown, dtype: unknown) => {
    if (typeof name !== "string" || !name.trim() || seen.size >= 80) return;
    if (!seen.has(name)) seen.set(name, typeof dtype === "string" ? dtype : null);
  };
  const walk = (value: unknown, depth: number) => {
    if (depth > 5 || seen.size >= 80) return;
    const obj = asRecord(value);
    if (obj) {
      // Explicit column descriptors: {name|column, dtype|type}.
      for (const key of ["columns", "fields", "dtypes", "schema", "column_info"]) {
        const arr = obj[key];
        if (!Array.isArray(arr)) continue;
        for (const item of arr) {
          const rec = asRecord(item);
          if (rec) {
            add(
              rec["name"] ?? rec["column"] ?? rec["field"],
              rec["dtype"] ?? rec["type"] ?? rec["data_type"],
            );
          } else {
            add(item, null);
          }
        }
      }
      for (const v of Object.values(obj)) walk(v, depth + 1);
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value.slice(0, 30)) {
        const rec = asRecord(item);
        if (rec) {
          add(
            rec["name"] ?? rec["column"],
            rec["dtype"] ?? rec["type"] ?? rec["data_type"] ?? rec["kind"],
          );
        }
      }
    }
  };
  walk(payload, 0);
  return [...seen.entries()].map(([name, dtype]) => ({ name, dtype }));
}
