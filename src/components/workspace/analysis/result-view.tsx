import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, Braces } from "lucide-react";

// Generic renderer for real backend payloads. It never invents fields: it
// inspects the JSON the API returned and chooses the richest faithful view —
// stat cards, tables, charts or a raw JSON fallback.

type Json = unknown;

const WRAPPER_KEYS = ["data", "result", "results", "payload", "response", "output"];

function unwrap(value: Json): Json {
  let current = value;
  for (let i = 0; i < 4; i++) {
    if (current && typeof current === "object" && !Array.isArray(current)) {
      const keys = Object.keys(current as Record<string, Json>);
      const wrapper = keys.find((k) => WRAPPER_KEYS.includes(k.toLowerCase()));
      if (wrapper && keys.length <= 3) {
        current = (current as Record<string, Json>)[wrapper];
        continue;
      }
    }
    break;
  }
  return current;
}

function isPrimitive(v: Json): boolean {
  return v === null || ["string", "number", "boolean"].includes(typeof v);
}

function isNumeric(v: Json): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function pick(obj: Record<string, Json>, keys: string[]): Json | undefined {
  for (const k of keys) {
    const direct = obj[k];
    if (direct !== undefined) return direct;
    const lower = Object.keys(obj).find((key) => key.toLowerCase() === k);
    if (lower !== undefined) return obj[lower];
  }
  return undefined;
}

function fmt(value: Json): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "number")
    return Number.isInteger(value) ? value.toLocaleString() : value.toPrecision(6);
  if (typeof value === "boolean") return value ? "true" : "false";
  const s = String(value);
  return s.length > 80 ? `${s.slice(0, 77)}…` : s;
}

/* ---------------- tables ---------------- */

interface TableModel {
  kind: "table";
  columns: string[];
  rows: Json[][];
}

function toTable(value: Json): TableModel | null {
  const v = unwrap(value);
  // { columns: [...], rows/data: [[...]] }
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const obj = v as Record<string, Json>;
    const cols = pick(obj, ["columns", "fields", "headers"]);
    const rowsRaw = pick(obj, ["rows", "data", "records", "values"]);
    if (Array.isArray(cols) && cols.every((c) => typeof c === "string") && Array.isArray(rowsRaw)) {
      const columns = cols as string[];
      const rows = rowsRaw.map((r) =>
        Array.isArray(r) ? r : columns.map((c) => (r as Record<string, Json>)?.[c]),
      );
      if (rows.every((r) => Array.isArray(r)))
        return { kind: "table", columns, rows: rows as Json[][] };
    }
  }
  // Array of uniform objects → tabular view.
  if (
    Array.isArray(v) &&
    v.length > 0 &&
    v.every((r) => r && typeof r === "object" && !Array.isArray(r))
  ) {
    const keys = [...new Set(v.flatMap((r) => Object.keys(r as Record<string, Json>)))];
    if (keys.length > 0 && keys.length <= 40) {
      return {
        kind: "table",
        columns: keys,
        rows: v.map((r) => keys.map((k) => (r as Record<string, Json>)[k])),
      };
    }
  }
  return null;
}

function DataTable({ model, maxRows = 200 }: { model: TableModel; maxRows?: number }) {
  const rows = model.rows.slice(0, maxRows);
  return (
    <div className="result-table-wrap">
      <table className="result-table">
        <thead>
          <tr>
            {model.columns.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {model.columns.map((c, j) => (
                <td key={c} title={fmt(r[j])}>
                  {fmt(r[j])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {model.rows.length > maxRows && (
        <p className="result-note">
          Showing {maxRows} of {model.rows.length} rows.
        </p>
      )}
    </div>
  );
}

/* ---------------- stat cards ---------------- */

function prettyValue(v: Json): string {
  const s = fmt(v);
  // Humanize backend enum strings like "moderately_right_skewed".
  if (typeof v === "string" && /^[a-z][a-z0-9]*(_[a-z0-9]+)+$/.test(v)) {
    return s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return s;
}

function ScalarCards({ value }: { value: Record<string, Json> }) {
  const entries = Object.entries(value).filter(([, v]) => isPrimitive(v));
  if (!entries.length) return null;
  return (
    <div className="stat-grid">
      {entries.map(([k, v]) => (
        <div className="stat-card result-stat" key={k}>
          <span className="stat-top">{k.replace(/_/g, " ")}</span>
          <strong className="stat-value">{prettyValue(v)}</strong>
        </div>
      ))}
    </div>
  );
}

/* ---------------- charts ---------------- */

interface SeriesModel {
  kind: "chart";
  chart: "bar" | "line" | "pie";
  data: Record<string, Json>[];
  xKey: string;
  yKeys: string[];
}

function toSeries(value: Json): SeriesModel | null {
  const v = unwrap(value);
  if (!v || typeof v !== "object") return null;
  const obj = v as Record<string, Json>;
  // { labels: [...], values: [...], series: [...] } shapes
  const labels = pick(obj, ["labels", "categories", "x", "index", "indexes"]);
  const values = pick(obj, ["values", "data", "y", "series", "datasets"]);
  if (Array.isArray(labels) && Array.isArray(values) && labels.length === values.length) {
    const numeric = values.every((x) => isNumeric(x) || (Array.isArray(x) && x.every(isNumeric)));
    if (!numeric) return null;
    const data = labels.map((l, i) => {
      const val = values[i];
      return Array.isArray(val)
        ? { name: fmt(l), ...Object.fromEntries(val.map((n, j) => [`s${j}`, n])) }
        : { name: fmt(l), value: val };
    });
    const yKeys = Array.isArray(values[0]) ? values[0].map((_, j) => `s${j}`) : ["value"];
    return {
      kind: "chart",
      chart: values.length > 8 && !Array.isArray(values[0]) ? "line" : "bar",
      data,
      xKey: "name",
      yKeys,
    };
  }
  // Array of {label/name, value} records.
  if (Array.isArray(v)) {
    const recs = v.filter((r) => r && typeof r === "object" && !Array.isArray(r)) as Record<
      string,
      Json
    >[];
    if (recs.length >= 2 && recs.length <= 200) {
      const keys = [...new Set(recs.flatMap((r) => Object.keys(r)))];
      const labelKey = keys.find((k) => /label|name|category|bin|group/i.test(k)) ?? keys[0];
      const numKeys = keys.filter(
        (k) => k !== labelKey && recs.every((r) => isNumeric(r[k]) || r[k] === null),
      );
      if (labelKey && numKeys.length > 0) {
        return {
          kind: "chart",
          chart: numKeys.length === 1 && recs.length > 10 ? "line" : "bar",
          data: recs.map((r) => ({ ...r, __label: fmt(r[labelKey]) })),
          xKey: "__label",
          yKeys: numKeys.slice(0, 4),
        };
      }
    }
  }
  // Plain numeric maps {name: value} — e.g. category counts — become a bar
  // chart. Statistical measure maps (mean/std/min…) stay as stat cards since
  // mixing units in one chart is misleading.
  const STAT_KEY =
    /^(count|sum|mean|avg|average|median|mode|std|variance|std_?dev|min|max|minimum|maximum|range|q\d|skewness|kurtosis|percent|percentage|pct|p_?value|correlation|score)$/i;
  const entries = Object.entries(obj);
  if (
    entries.length >= 3 &&
    entries.length <= 40 &&
    entries.every(([, v]) => isNumeric(v)) &&
    !entries.every(([k]) => STAT_KEY.test(k))
  ) {
    return {
      kind: "chart",
      chart: "bar",
      data: entries.map(([k, v]) => ({ name: k.replace(/_/g, " "), value: v as number })),
      xKey: "name",
      yKeys: ["value"],
    };
  }
  return null;
}

const PALETTE = [
  "var(--primary)",
  "#38bdf8",
  "#a78bfa",
  "#34d399",
  "#fbbf24",
  "#f472b6",
  "#fb923c",
];

function ChartTip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { name?: string; value?: Json; color?: string }[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      {label !== undefined && <strong>{label}</strong>}
      {payload.map((p, i) => (
        <div key={i}>
          <span style={{ color: p.color }}>{p.name}</span>: {fmt(p.value)}
        </div>
      ))}
    </div>
  );
}

function SeriesChart({ model }: { model: SeriesModel }) {
  if (model.chart === "pie") {
    return (
      <ResponsiveContainer width="100%" height={260}>
        <PieChart>
          <Pie
            data={model.data}
            dataKey={model.yKeys[0] ?? "value"}
            nameKey={model.xKey}
            innerRadius={55}
            outerRadius={95}
            paddingAngle={2}
          >
            {model.data.map((_, i) => (
              <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
            ))}
          </Pie>
          <Tooltip content={<ChartTip />} />
        </PieChart>
      </ResponsiveContainer>
    );
  }
  const Comp = model.chart === "line" ? LineChart : BarChart;
  return (
    <ResponsiveContainer width="100%" height={260}>
      <Comp data={model.data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
        <XAxis
          dataKey={model.xKey}
          tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
          interval="preserveStartEnd"
        />
        <YAxis tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} width={48} />
        <Tooltip content={<ChartTip />} cursor={{ fill: "var(--accent)" }} />
        {model.yKeys.map((k, i) =>
          model.chart === "line" ? (
            <Line
              key={k}
              type="monotone"
              dataKey={k}
              stroke={PALETTE[i % PALETTE.length]}
              strokeWidth={2}
              dot={false}
            />
          ) : (
            <Bar
              key={k}
              dataKey={k}
              fill={PALETTE[i % PALETTE.length]}
              radius={[3, 3, 0, 0]}
              maxBarSize={28}
            />
          ),
        )}
      </Comp>
    </ResponsiveContainer>
  );
}

/* ---------------- matrix / correlation heatmap ---------------- */

interface MatrixModel {
  kind: "matrix";
  rowLabels: string[];
  colLabels: string[];
  values: number[][];
}

function toMatrix(value: Json): MatrixModel | null {
  const v = unwrap(value);
  if (!v || typeof v !== "object") return null;
  const obj = v as Record<string, Json>;
  const matrix = pick(obj, [
    "matrix",
    "correlation_matrix",
    "correlations",
    "covariance",
    "pearson",
    "spearman",
  ]);
  // Array-of-arrays form.
  if (Array.isArray(matrix) && matrix.length > 0) {
    const rows = matrix as Json[][];
    if (rows.every((r) => Array.isArray(r) && r.every(isNumeric))) {
      const firstRow = rows[0] ?? [];
      const labelsRaw = pick(obj, ["columns", "labels", "index", "variables"]);
      const labels = Array.isArray(labelsRaw) ? labelsRaw : firstRow.map((_, j) => `#${j + 1}`);
      const cols = labels.map(fmt);
      const rowLabels = labels.length === rows.length ? cols : rows.map((_, i) => `#${i + 1}`);
      return { kind: "matrix", rowLabels, colLabels: cols, values: rows as number[][] };
    }
    return null;
  }
  // Nested-dict form {row: {col: number}} — the backend's matrix_to_json shape.
  if (matrix && typeof matrix === "object") {
    const m = matrix as Record<string, Record<string, Json>>;
    const rowLabels = Object.keys(m);
    const colLabels = [...new Set(rowLabels.flatMap((r) => Object.keys(m[r] ?? {})))];
    if (
      rowLabels.length > 0 &&
      colLabels.length > 0 &&
      rowLabels.every((r) => colLabels.every((c) => isNumeric(m[r]?.[c])))
    ) {
      return {
        kind: "matrix",
        rowLabels,
        colLabels,
        values: rowLabels.map((r) => colLabels.map((c) => m[r]?.[c] as number)),
      };
    }
  }
  return null;
}

function MatrixHeatmap({ model }: { model: MatrixModel }) {
  const maxAbs = Math.max(...model.values.flat().map(Math.abs), 1e-9);
  return (
    <div className="result-table-wrap">
      <table className="result-table heatmap">
        <thead>
          <tr>
            <th />
            {model.colLabels.map((c) => (
              <th key={c} className="heatmap-col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {model.values.map((row, i) => (
            <tr key={i}>
              <th className="heatmap-row">{model.rowLabels[i] ?? `#${i + 1}`}</th>
              {row.map((cell, j) => {
                const intensity = Math.min(Math.abs(cell) / maxAbs, 1);
                return (
                  <td
                    key={j}
                    className="heatmap-cell"
                    style={{
                      background: `color-mix(in oklch, var(--primary) ${Math.round(intensity * 55)}%, transparent)`,
                    }}
                    title={`${model.rowLabels[i] ?? i} × ${model.colLabels[j] ?? j}: ${fmt(cell)}`}
                  >
                    {fmt(cell)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------------- list ---------------- */

function ListView({ value }: { value: Json }) {
  const items = Array.isArray(value) ? value : [];
  // Primitive arrays (e.g. outlier_values) render as compact chips.
  if (items.length > 0 && items.every(isPrimitive)) {
    return (
      <div className="result-chips">
        {items.slice(0, 100).map((item, i) => (
          <span className="result-chip" key={i}>
            {fmt(item)}
          </span>
        ))}
        {items.length > 100 && <span className="result-note">…and {items.length - 100} more</span>}
      </div>
    );
  }
  return (
    <ul className="result-list">
      {items.slice(0, 100).map((item, i) => (
        <li key={i}>
          {typeof item === "object" && item !== null ? (
            <ScalarCards value={item as Record<string, Json>} />
          ) : (
            fmt(item)
          )}
        </li>
      ))}
      {items.length > 100 && <li className="result-note">…and {items.length - 100} more items.</li>}
    </ul>
  );
}

/* ---------------- envelope sections ---------------- */

const META_KEY =
  /^(success|succeeded|ok|dataset_?id|id|message|msg|status|detail|error|timestamp|created_?at|updated_?at)$/i;

function humanize(key: string): string {
  const s = key.replace(/_/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Backend envelopes like {success, dataset_id, eda_results: {...}} carry the
 * real payload under module-specific keys. When every non-meta value is an
 * object/array, return them as labeled sections to render recursively. */
function sectionEntries(data: Json): [string, Json][] | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const obj = data as Record<string, Json>;
  const nonMeta = Object.keys(obj).filter((k) => !META_KEY.test(k));
  if (!nonMeta.length || nonMeta.length > 12) return null;
  if (
    !nonMeta.every((k) => {
      const x = obj[k];
      return x !== null && typeof x === "object";
    })
  )
    return null;
  // Tabular shapes ({columns:[], rows:[]}) are handled by toTable — only split
  // when at least one section is a plain object.
  if (!nonMeta.some((k) => !Array.isArray(obj[k]))) return null;
  return nonMeta.map((k) => [k, obj[k] as Json]);
}

/* ---------------- top-level ---------------- */

function JsonFallback({ value }: { value: Json }) {
  return (
    <pre className="result-json">
      <Braces size={14} /> {JSON.stringify(value, null, 2)}
    </pre>
  );
}

export function ResultView({ data }: { data: Json }) {
  const view = useMemo(() => {
    const matrix = toMatrix(data);
    if (matrix) return <MatrixHeatmap model={matrix} />;
    const table = toTable(data);
    const series = toSeries(data);
    const v = unwrap(data);
    const sections = sectionEntries(data);
    const vObj =
      v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, Json>) : null;
    // Mixed objects (primitives + nested payloads, e.g. categorical_analysis
    // columns) render primitives as cards and each nested field recursively.
    const nested =
      vObj && !sections
        ? Object.entries(vObj).filter(([, x]) => x !== null && typeof x === "object")
        : [];
    return (
      <>
        {table && <DataTable model={table} />}
        {series && <SeriesChart model={series} />}
        {sections?.map(([key, value]) => (
          <div className="result-section" key={key}>
            <h4 className="result-section-title">{humanize(key)}</h4>
            <ResultView data={value} />
          </div>
        ))}
        {!table && !series && vObj && <ScalarCards value={vObj} />}
        {!table &&
          !series &&
          nested.map(([key, value]) => (
            <div className="result-section" key={key}>
              <h4 className="result-section-title">{humanize(key)}</h4>
              <ResultView data={value} />
            </div>
          ))}
        {!table && !series && Array.isArray(v) && <ListView value={v} />}
        {!table && !series && (!v || typeof v !== "object") && (
          <p className="result-note">{fmt(v)}</p>
        )}
        {!table &&
          !series &&
          v &&
          typeof v === "object" &&
          Object.keys(v as object).length === 0 && (
            <p className="result-note">The endpoint returned an empty result.</p>
          )}
        <details className="result-raw">
          <summary>Raw response</summary>
          <JsonFallback value={data} />
        </details>
      </>
    );
  }, [data]);
  return <div className="result-view">{view}</div>;
}

export function EndpointError({ error }: { error: unknown }) {
  return (
    <div className="result-error">
      <AlertTriangle size={16} />
      <span>{error instanceof Error ? error.message : "Request failed"}</span>
    </div>
  );
}
