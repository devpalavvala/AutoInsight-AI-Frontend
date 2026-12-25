import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Database,
  Download,
  Info,
  Loader2,
  Play,
  PlugZap,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import { getApiConfig } from "@/lib/api/client";
import { notifyDownload } from "@/lib/activity-log";
import { useBackend } from "@/lib/api/use-backend";
import { ConnectDialog } from "../connect-dialog";
import { AuthButton } from "../auth-button";
import { PageTitle } from "../tool-pages";
import { EndpointError } from "../analysis/result-view";
import { previewDataset, runDatasetAnalysis } from "@/lib/api/datasets";
import {
  extractProfileColumns,
  fetchForecast,
  normalizeForecast,
  type ColumnInfo,
  type ForecastData,
} from "@/lib/api/forecasting";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DatasetSourceBadge } from "../dataset-source";
import { usePersistentState } from "../use-persistent-state";
const FREQUENCIES = [
  { value: "D", label: "Daily (D)" },
  { value: "W", label: "Weekly (W)" },
  { value: "MS", label: "Monthly, start (MS)" },
  { value: "QS", label: "Quarterly, start (QS)" },
  { value: "YS", label: "Yearly, start (YS)" },
];
const AGGREGATIONS = [
  { value: "sum", label: "Sum" },
  { value: "mean", label: "Mean" },
  { value: "min", label: "Min" },
  { value: "max", label: "Max" },
  { value: "count", label: "Count" },
];

function looksLikeDate(dtype: string | null, name: string): boolean {
  if (dtype && /date|time|datetime/i.test(dtype)) return true;
  return /date|time|_at$|_on$|day|month|year/i.test(name);
}
function looksNumeric(dtype: string | null): boolean {
  return !dtype || /int|float|num|double|decimal/i.test(dtype);
}

/* ---------- chart ---------- */

function ForecastChart({ data }: { data: ForecastData }) {
  const chartData = useMemo(() => {
    const map = new Map<string, Record<string, number | string | null>>();
    for (const p of data.history) map.set(p.date, { date: p.date, history: p.value });
    for (const p of data.forecast) {
      const row = map.get(p.date) ?? { date: p.date };
      row["forecast"] = p.value;
      if (p.lower !== null && p.lower !== undefined) row["lower"] = p.lower;
      if (p.upper !== null && p.upper !== undefined) row["upper"] = p.upper;
      map.set(p.date, row);
    }
    return [...map.values()].sort((a, b) => String(a["date"]).localeCompare(String(b["date"])));
  }, [data]);

  const boundary = data.forecast[0]?.date ?? null;
  const hasIntervals = data.forecast.some((p) => p.lower !== null && p.lower !== undefined);

  return (
    <div className="viz-chart forecast-chart">
      <ResponsiveContainer width="100%" height={320}>
        <ComposedChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fontSize: 9, fill: "var(--muted-foreground)" }}
            minTickGap={30}
          />
          <YAxis tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} width={55} />
          <Tooltip
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <div className="chart-tooltip">
                  <strong>{label}</strong>
                  {payload
                    .filter((p) => p.value !== null && p.value !== undefined)
                    .map((p, i) => (
                      <div key={i}>
                        <span style={{ color: p.color }}>{p.name}</span>:{" "}
                        {typeof p.value === "number" ? p.value.toPrecision(6) : String(p.value)}
                      </div>
                    ))}
                </div>
              ) : null
            }
          />
          <Legend wrapperStyle={{ fontSize: 10 }} />
          {hasIntervals && (
            <>
              <Line
                type="monotone"
                dataKey="lower"
                name="Lower interval"
                stroke="#94a3b8"
                strokeDasharray="4 4"
                dot={false}
                strokeWidth={1}
                connectNulls
              />
              <Line
                type="monotone"
                dataKey="upper"
                name="Upper interval"
                stroke="#94a3b8"
                strokeDasharray="4 4"
                dot={false}
                strokeWidth={1}
                connectNulls
              />
            </>
          )}
          <Line
            type="monotone"
            dataKey="history"
            name="Historical"
            stroke="var(--primary)"
            strokeWidth={2}
            dot={false}
            connectNulls={false}
          />
          <Line
            type="monotone"
            dataKey="forecast"
            name="Forecast"
            stroke="#f59e0b"
            strokeWidth={2}
            strokeDasharray="7 5"
            dot={{ r: 2 }}
            connectNulls={false}
          />
          {boundary && (
            <ReferenceLine
              x={boundary}
              stroke="var(--muted-foreground)"
              strokeDasharray="3 3"
              label={{
                value: "Forecast start",
                position: "top",
                fontSize: 9,
                fill: "var(--muted-foreground)",
              }}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ---------- summary ---------- */

function SummaryCards({ data }: { data: ForecastData }) {
  const lastHist = data.history[data.history.length - 1]?.value ?? null;
  const nextFc = data.forecast[0]?.value ?? null;
  const change = lastHist !== null && nextFc !== null ? nextFc - lastHist : null;
  const changePct =
    change !== null && lastHist !== null && lastHist !== 0
      ? (change / Math.abs(lastHist)) * 100
      : null;

  return (
    <div className="stat-grid">
      <div className="stat-card result-stat">
        <span className="stat-top">Last historical value</span>
        <strong className="stat-value">{lastHist !== null ? lastHist.toPrecision(6) : "—"}</strong>
      </div>
      <div className="stat-card result-stat">
        <span className="stat-top">Next forecast value</span>
        <strong className="stat-value">{nextFc !== null ? nextFc.toPrecision(6) : "—"}</strong>
      </div>
      <div className="stat-card result-stat">
        <span className="stat-top">Predicted change</span>
        <strong className="stat-value">
          {change !== null
            ? `${change >= 0 ? "+" : ""}${change.toPrecision(4)}${changePct !== null ? ` (${changePct >= 0 ? "+" : ""}${changePct.toFixed(1)}%)` : ""}`
            : "—"}
        </strong>
      </div>
      <div className="stat-card result-stat">
        <span className="stat-top">Historical points</span>
        <strong className="stat-value">{data.history.length.toLocaleString()}</strong>
      </div>
      <div className="stat-card result-stat">
        <span className="stat-top">Forecast points</span>
        <strong className="stat-value">{data.forecast.length.toLocaleString()}</strong>
      </div>
      {data.trend && (
        <div className="stat-card result-stat">
          <span className="stat-top">Detected trend</span>
          <strong className="stat-value">{data.trend}</strong>
        </div>
      )}
      {Object.entries(data.metrics)
        .slice(0, 4)
        .map(([k, v]) => (
          <div className="stat-card result-stat" key={k}>
            <span className="stat-top">{k.replace(/_/g, " ")}</span>
            <strong className="stat-value">{v.toPrecision(4)}</strong>
          </div>
        ))}
    </div>
  );
}

/* ---------- main ---------- */

export function ForecastStudio() {
  const backend = useBackend();
  const queryClient = useQueryClient();
  const { configured, doc, datasets } = backend;
  const [connectOpen, setConnectOpen] = useState(() => !getApiConfig().token);
  const [datasetId, setDatasetId] = usePersistentState("page-state:forecasting:dataset", "");
  const [dateColumn, setDateColumn] = useState("");
  const [targetColumn, setTargetColumn] = useState("");
  const [periods, setPeriods] = useState("12");
  const [frequency, setFrequency] = useState("MS");
  const [aggregation, setAggregation] = useState("sum");
  const [seasonalPeriod, setSeasonalPeriod] = useState("12");
  const [result, setResult] = useState<ForecastData | null>(null);

  const selectedDataset = datasetId;

  // Column names/types come from the dataset profile (authoritative
  // column_details), with the preview endpoint as fallback.
  const columnsQuery = useQuery({
    queryKey: ["forecast-columns", selectedDataset],
    enabled: !!selectedDataset && configured,
    staleTime: 5 * 60 * 1000,
    retry: 1,
    queryFn: async (): Promise<ColumnInfo[]> => {
      try {
        const profile = await runDatasetAnalysis(selectedDataset, "profile");
        const cols = extractProfileColumns(profile);
        if (cols.length) return cols;
      } catch {
        // fall through to preview
      }
      const preview = await previewDataset(selectedDataset);
      return preview.column_names.map((name) => ({ name, dtype: null }));
    },
  });
  const columns = useMemo<ColumnInfo[]>(() => columnsQuery.data ?? [], [columnsQuery.data]);
  const dateColumns = useMemo(
    () => columns.filter((c) => looksLikeDate(c.dtype, c.name)),
    [columns],
  );
  const numericColumns = useMemo(() => columns.filter((c) => looksNumeric(c.dtype)), [columns]);

  const forecastMutation = useMutation({
    mutationFn: () =>
      fetchForecast(selectedDataset, {
        targetColumn,
        dateColumn: dateColumn && dateColumn !== "__auto__" ? dateColumn : undefined,
        periods: periods ? parseInt(periods, 10) : undefined,
        frequency: frequency || undefined,
        aggregation: aggregation || undefined,
        seasonalPeriod: seasonalPeriod.trim() === "" ? null : parseInt(seasonalPeriod, 10),
      }),
    onSuccess: (payload) => setResult(normalizeForecast(payload)),
  });

  // Backend constraints: periods 1–365, seasonal_period 2–365 when provided.
  const periodsValid =
    periods.trim() === "" ||
    (Number.isInteger(Number(periods)) && Number(periods) >= 1 && Number(periods) <= 365);
  const seasonalValid =
    seasonalPeriod.trim() === "" ||
    (Number.isInteger(Number(seasonalPeriod)) &&
      Number(seasonalPeriod) >= 2 &&
      Number(seasonalPeriod) <= 365);
  const canGenerate =
    !!selectedDataset &&
    !!targetColumn &&
    periodsValid &&
    seasonalValid &&
    !forecastMutation.isPending;

  const downloadCsv = () => {
    if (!result) return;
    const rows = [
      ...result.history.map((p) => ({ type: "historical", ...p })),
      ...result.forecast.map((p) => ({ type: "forecast", ...p })),
    ];
    const keys = ["type", "date", "value", "lower", "upper"];
    const esc = (v: unknown) => {
      const s = v === null || v === undefined ? "" : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = [
      keys.join(","),
      ...rows.map((r) => keys.map((k) => esc((r as Record<string, unknown>)[k])).join(",")),
    ].join("\n");
    notifyDownload({
      title: "Forecast exported",
      detail: `forecast-${selectedDataset}.csv`,
      to: "/forecasting",
    });
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `forecast-${selectedDataset}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <PageTitle
        label="MODULE 33 · TIME-SERIES FORECASTING"
        title="Forecasting studio"
        description="Generate forecasts with your existing forecasting engine — estimates based on historical data, not guaranteed outcomes."
      >
        <div className="heading-actions">
          <button
            className="secondary-button"
            onClick={() => {
              backend.refresh();
              queryClient.invalidateQueries({ queryKey: ["forecast-columns"] });
            }}
            disabled={!configured}
          >
            <RefreshCw size={15} /> Refresh
          </button>
          <AuthButton onSignIn={() => setConnectOpen(true)} />
          <button
            className="primary-button"
            disabled={!canGenerate}
            onClick={() => forecastMutation.mutate()}
          >
            {forecastMutation.isPending ? (
              <Loader2 size={16} className="spin" />
            ) : (
              <Play size={16} />
            )}
            {forecastMutation.isPending ? "Forecasting…" : "Generate forecast"}
          </button>
        </div>
      </PageTitle>

      {!configured && (
        <div className="connection-strip">
          <span>
            <PlugZap size={17} />
            <strong>Not signed in.</strong> Sign in to generate forecasts from your datasets.
          </span>
          <button className="secondary-button" onClick={() => setConnectOpen(true)}>
            Sign in <ArrowRight size={15} />
          </button>
        </div>
      )}

      <div className="automl-grid">
        <section className="panel training-config">
          <header className="endpoint-head">
            <div>
              <span className="method-badge">CONFIG</span>
              <h3 className="endpoint-title">Forecast configuration</h3>
            </div>
          </header>
          <div className="endpoint-body config-body">
            <div className="config-field">
              <Label>Dataset</Label>
              <Select
                value={selectedDataset}
                onValueChange={(v) => {
                  setDatasetId(v);
                  setDateColumn("");
                  setTargetColumn("");
                }}
                disabled={!datasets.length}
              >
                <SelectTrigger
                  className={`dataset-select ${selectedDataset ? "has-value" : ""}`}
                  aria-label="Select dataset"
                >
                  <SelectValue
                    placeholder={backend.datasetsPending ? "Loading datasets…" : "Select a dataset"}
                  />
                </SelectTrigger>
                <SelectContent>
                  {datasets.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <DatasetSourceBadge datasetId={selectedDataset} version="cleaned" />
            </div>
            <div className="config-field">
              <Label>Date column</Label>
              <Select value={dateColumn} onValueChange={setDateColumn} disabled={!columns.length}>
                <SelectTrigger aria-label="Date column">
                  <SelectValue
                    placeholder={dateColumns.length ? "Auto-detect" : "Select date column"}
                  />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__auto__">Auto-detect</SelectItem>
                  {(dateColumns.length ? dateColumns : columns).map((c) => (
                    <SelectItem key={c.name} value={c.name}>
                      {c.name}
                      {c.dtype ? ` (${c.dtype})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {columnsQuery.isError && (
                <p className="result-note">
                  <AlertTriangle size={11} />{" "}
                  {columnsQuery.error instanceof Error
                    ? columnsQuery.error.message
                    : "Could not load columns."}
                </p>
              )}
            </div>
            <div className="config-field">
              <Label>Numerical target column</Label>
              <Select
                value={targetColumn}
                onValueChange={setTargetColumn}
                disabled={!numericColumns.length}
              >
                <SelectTrigger aria-label="Target column">
                  <SelectValue
                    placeholder={numericColumns.length ? "Select target" : "No columns detected"}
                  />
                </SelectTrigger>
                <SelectContent>
                  {numericColumns.map((c) => (
                    <SelectItem key={c.name} value={c.name}>
                      {c.name}
                      {c.dtype ? ` (${c.dtype})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {!numericColumns.length && !columnsQuery.isPending && !columnsQuery.isError && (
                <p className="result-note">
                  No numeric columns detected in this dataset's profile.
                </p>
              )}
            </div>
            <div className="config-field">
              <Label htmlFor="fc-periods">Forecast periods</Label>
              <Input
                id="fc-periods"
                type="number"
                min={1}
                max={365}
                value={periods}
                onChange={(e) => setPeriods(e.target.value)}
              />
              {!periodsValid && <p className="result-note">Enter an integer between 1 and 365.</p>}
            </div>
            <div className="config-field">
              <Label>Frequency</Label>
              <Select value={frequency} onValueChange={setFrequency}>
                <SelectTrigger aria-label="Forecast frequency">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FREQUENCIES.map((f) => (
                    <SelectItem key={f.value} value={f.value}>
                      {f.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="config-field">
              <Label>Aggregation</Label>
              <Select value={aggregation} onValueChange={setAggregation}>
                <SelectTrigger aria-label="Aggregation method">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {AGGREGATIONS.map((a) => (
                    <SelectItem key={a.value} value={a.value}>
                      {a.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="config-field">
              <Label htmlFor="fc-seasonal">Seasonal period</Label>
              <Input
                id="fc-seasonal"
                type="number"
                min={2}
                max={365}
                placeholder="e.g. 12"
                value={seasonalPeriod}
                onChange={(e) => setSeasonalPeriod(e.target.value)}
              />
              {!seasonalValid && (
                <p className="result-note">Enter an integer between 2 and 365, or leave empty.</p>
              )}
            </div>
            {forecastMutation.isError != null && forecastMutation.error != null && (
              <EndpointError error={forecastMutation.error} />
            )}
          </div>
        </section>

        <div className="automl-results-col">
          {forecastMutation.isPending ? (
            <section className="panel large-empty tool-empty">
              <span className="empty-icon">
                <Loader2 size={30} className="spin" />
              </span>
              <h2>Generating forecast…</h2>
              <p>
                Your forecasting engine is processing the time series. Duplicate requests are
                prevented while running.
              </p>
            </section>
          ) : result ? (
            <>
              {result.history.length === 0 && result.forecast.length === 0 ? (
                <section className="panel large-empty tool-empty">
                  <span className="empty-icon">
                    <AlertTriangle size={30} />
                  </span>
                  <h2>No forecast data returned</h2>
                  <p>The endpoint responded but contained no historical or forecast series.</p>
                </section>
              ) : (
                <>
                  <section className="panel endpoint-card">
                    <header className="endpoint-head">
                      <div>
                        <span className="method-badge">FORECAST</span>
                        <h3 className="endpoint-title">Forecast vs history</h3>
                      </div>
                      <button className="secondary-button" onClick={downloadCsv}>
                        <Download size={15} /> Export CSV
                      </button>
                    </header>
                    <div className="endpoint-body">
                      <ForecastChart data={result} />
                      <p className="result-note">
                        <TrendingUp size={11} /> Solid line: historical observations · Dashed line:
                        predictions. Intervals shown only when available.
                      </p>
                    </div>
                  </section>
                  <section className="panel endpoint-card">
                    <header className="endpoint-head">
                      <div>
                        <span className="method-badge">SUMMARY</span>
                        <h3 className="endpoint-title">Forecast summary</h3>
                      </div>
                    </header>
                    <div className="endpoint-body">
                      <SummaryCards data={result} />
                    </div>
                  </section>
                  {result.model && Object.keys(result.model).length > 0 && (
                    <section className="panel endpoint-card">
                      <header className="endpoint-head">
                        <div>
                          <span className="method-badge">MODEL</span>
                          <h3 className="endpoint-title">Model information</h3>
                        </div>
                      </header>
                      <div className="endpoint-body">
                        <div className="stat-grid">
                          {modelEntriesSafe(result).map(([k, v]) => (
                            <div className="stat-card result-stat" key={k}>
                              <span className="stat-top">{k.replace(/_/g, " ")}</span>
                              <strong className="stat-value">{String(v)}</strong>
                            </div>
                          ))}
                        </div>
                        {result.seasonality != null && (
                          <p className="result-note">
                            Seasonality:{" "}
                            {typeof result.seasonality === "string"
                              ? result.seasonality
                              : JSON.stringify(result.seasonality)}
                          </p>
                        )}
                        {result.failedModels.length > 0 && (
                          <p className="result-note">
                            <AlertTriangle size={11} /> Models that failed during comparison:{" "}
                            {result.failedModels.join(", ")}
                          </p>
                        )}
                        {result.modelComparison.length > 0 && (
                          <div className="result-table-wrap">
                            <table className="result-table">
                              <thead>
                                <tr>
                                  {Object.keys(result.modelComparison[0] ?? {})
                                    .filter((k) => k !== "error")
                                    .slice(0, 6)
                                    .map((k) => (
                                      <th key={k}>{k.replace(/_/g, " ")}</th>
                                    ))}
                                </tr>
                              </thead>
                              <tbody>
                                {result.modelComparison.slice(0, 10).map((row, i) => (
                                  <tr key={i}>
                                    {Object.keys(result.modelComparison[0] ?? {})
                                      .filter((k) => k !== "error")
                                      .slice(0, 6)
                                      .map((k) => {
                                        const v = row[k];
                                        return (
                                          <td key={k}>
                                            {typeof v === "number"
                                              ? v.toPrecision(5)
                                              : String(v ?? "—")}
                                          </td>
                                        );
                                      })}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </section>
                  )}
                  {result.forecast.length > 0 && (
                    <section className="panel endpoint-card">
                      <header className="endpoint-head">
                        <div>
                          <span className="method-badge">TABLE</span>
                          <h3 className="endpoint-title">Forecast results</h3>
                        </div>
                      </header>
                      <div className="endpoint-body">
                        <div className="result-table-wrap">
                          <table className="result-table">
                            <thead>
                              <tr>
                                <th>Date</th>
                                <th>Predicted value</th>
                                {result.intervalFields.length > 0 && <th>Interval</th>}
                              </tr>
                            </thead>
                            <tbody>
                              {result.forecast.map((p, i) => (
                                <tr key={i}>
                                  <td>{p.date}</td>
                                  <td>{p.value.toPrecision(6)}</td>
                                  <td>
                                    {p.lower !== null &&
                                    p.lower !== undefined &&
                                    p.upper !== null &&
                                    p.upper !== undefined
                                      ? `${p.lower.toPrecision(4)} – ${p.upper.toPrecision(4)}`
                                      : "—"}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </section>
                  )}
                </>
              )}
            </>
          ) : (
            <section className="panel large-empty tool-empty">
              <span className="empty-icon">
                <CalendarClock size={30} />
              </span>
              <h2>Ready to forecast</h2>
              <p>
                Choose a dataset, date and target column, then generate. Forecasts are statistical
                estimates from historical patterns — not guaranteed future outcomes.
              </p>
            </section>
          )}
        </div>
      </div>

      <div className="tool-info">
        <Info size={16} />
        <span>
          Forecasts are produced by your forecasting engine. Prediction intervals, model details and
          metrics appear only when available.
        </span>
      </div>

      <ConnectDialog open={connectOpen} onOpenChange={setConnectOpen} />
    </>
  );
}

function modelEntriesSafe(data: ForecastData): [string, unknown][] {
  return data.model ? Object.entries(data.model).slice(0, 8) : [];
}
