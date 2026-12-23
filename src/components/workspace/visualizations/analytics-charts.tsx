import type { ReactNode } from "react";
import { PlotlyFigure, type PlotlyFigureData } from "./plotly-figure";

type Json = unknown;

function asRecord(v: Json): Record<string, Json> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, Json>) : null;
}
function isNum(v: Json): v is number {
  return typeof v === "number" && Number.isFinite(v);
}
function fmtTick(v: number): string {
  return Number.isInteger(v) ? String(v) : Number(v.toPrecision(3)).toString();
}

const MAX_COLS = 6;

function baseLayout(title: string, extra: Record<string, unknown> = {}) {
  return {
    title: { text: title, font: { size: 12 } },
    margin: { l: 50, r: 12, t: 34, b: 45 },
    font: { size: 10 },
    ...extra,
  };
}

/** {column: {histogram: {bin_edges, counts}, shape}} → per-column histograms. */
function distributionFigures(data: Json): PlotlyFigureData[] {
  const obj = asRecord(data);
  if (!obj) return [];
  const figs: PlotlyFigureData[] = [];
  for (const [column, raw] of Object.entries(obj)) {
    if (figs.length >= MAX_COLS) break;
    const d = asRecord(raw);
    const h = asRecord(d?.["histogram"]);
    const edges = h?.["bin_edges"];
    const counts = h?.["counts"];
    if (!Array.isArray(edges) || !Array.isArray(counts) || !counts.length) continue;
    const xs = counts.map((_, i) => {
      const a = edges[i];
      const b = edges[i + 1];
      return isNum(a) && isNum(b) ? (a + b) / 2 : i;
    });
    figs.push({
      data: [
        {
          type: "bar",
          x: xs.map(fmtTick),
          y: counts.map((c) => (isNum(c) ? c : 0)),
          marker: { color: "#6366f1" },
        },
      ],
      layout: baseLayout(column, {
        xaxis: { title: { text: "value", font: { size: 9 } }, tickangle: -30 },
        yaxis: { title: { text: "count", font: { size: 9 } } },
      }),
    });
  }
  return figs;
}

/** {column: {mean, ...}} → mean-per-column bar chart. */
function meanFigure(data: Json): PlotlyFigureData[] {
  const obj = asRecord(data);
  if (!obj) return [];
  const pairs = Object.entries(obj)
    .map(([name, d]) => [name, asRecord(d)?.["mean"]] as const)
    .filter((p): p is readonly [string, number] => isNum(p[1]))
    .slice(0, MAX_COLS);
  if (pairs.length < 2) return [];
  return [
    {
      data: [
        {
          type: "bar",
          x: pairs.map((p) => p[0]),
          y: pairs.map((p) => p[1]),
          marker: { color: "#6366f1" },
        },
      ],
      layout: baseLayout("Mean by column", {
        xaxis: { tickangle: -30 },
        yaxis: { title: { text: "mean", font: { size: 9 } } },
      }),
    },
  ];
}

/** {columns: {column: {any_method_percentage}}} → outlier share per column. */
function outlierFigure(data: Json): PlotlyFigureData[] {
  const obj = asRecord(data);
  if (!obj) return [];
  // Payload may be {columns: {col: stats}, multivariate} or the inner
  // {col: stats} dict directly — try both shapes.
  const candidates = [asRecord(obj["columns"]), obj];
  let pairs: readonly (readonly [string, number])[] = [];
  for (const cols of candidates) {
    if (!cols) continue;
    const found = Object.entries(cols)
      .map(([name, d]) => {
        const r = asRecord(d);
        const pct = r?.["any_method_percentage"] ?? r?.["percentage"];
        return [name, isNum(pct) ? pct : null] as const;
      })
      .filter((p): p is readonly [string, number] => p[1] !== null);
    if (found.length) {
      pairs = found;
      break;
    }
  }
  pairs = pairs.slice(0, MAX_COLS);
  if (!pairs.length) return [];
  return [
    {
      data: [
        {
          type: "bar",
          x: pairs.map((p) => p[0]),
          y: pairs.map((p) => p[1]),
          marker: { color: "#f59e0b" },
        },
      ],
      layout: baseLayout("Outlier share by column (%)", {
        xaxis: { tickangle: -30 },
        yaxis: { title: { text: "% of rows", font: { size: 9 } } },
      }),
    },
  ];
}

/**
 * Renders the visualization engine's analytics sections
 * (distribution / numerical / outlier analysis) as real Plotly charts.
 * Returns null when the payload has no chartable shape so callers can fall
 * back to the generic ResultView.
 */
export function AnalyticsCharts({ data, fallback = null }: { data: Json; fallback?: ReactNode }) {
  const dist = distributionFigures(data);
  const figs = dist.length
    ? dist
    : meanFigure(data).length
      ? meanFigure(data)
      : outlierFigure(data);
  if (!figs.length) return <>{fallback}</>;
  return (
    <div className="analytics-charts">
      {figs.map((f, i) => (
        <PlotlyFigure key={i} figure={f} height={300} />
      ))}
    </div>
  );
}
