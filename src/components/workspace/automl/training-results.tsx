import { useMemo } from "react";
import { AlertTriangle, Crown, Info } from "lucide-react";
import type { TrainingResult, CandidateModel } from "@/lib/api/automl";
import { metricLabel } from "@/lib/utils";
import { PlotlyFigure, type PlotlyFigureData } from "../visualizations/plotly-figure";

/* ---------- helpers ---------- */

const CLASSIFICATION_KEYS = /acc|precision|recall|f1|auc|log_loss|logloss/i;
const REGRESSION_KEYS = /mae|mse|rmse|r2|r²|mape|medae/i;
// Metrics where a lower value is better.
const LOWER_IS_BETTER = /mse|rmse|mae|mape|medae|log_loss|logloss|error/i;

function isClassification(result: TrainingResult): boolean {
  if (result.taskType && /class/i.test(result.taskType)) return true;
  if (result.taskType && /regress/i.test(result.taskType)) return false;
  const keys = [
    ...Object.keys(result.metrics),
    ...result.candidates.flatMap((c) => Object.keys(c.metrics)),
  ];
  return keys.some((k) => CLASSIFICATION_KEYS.test(k));
}

function fmtMetric(v: number): string {
  return Number.isInteger(v) ? v.toLocaleString() : v.toPrecision(4);
}

function bestDirection(metric: string): "higher" | "lower" {
  return LOWER_IS_BETTER.test(metric) ? "lower" : "higher";
}

/** Pick the backend's selection metric: weighted F1 for classification,
 * RMSE for regression, falling back to whatever the backend reports. */
function selectionMetric(
  result: TrainingResult,
): { key: string; direction: "higher" | "lower" } | null {
  const cls = isClassification(result);
  const preferred = cls
    ? ["weighted_f1", "f1_weighted", "f1", "accuracy", "roc_auc", "auc"]
    : ["rmse", "mae", "mse", "r2", "mape"];
  const allKeys = [
    ...new Set([
      ...Object.keys(result.metrics),
      ...result.candidates.flatMap((c) => Object.keys(c.metrics)),
    ]),
  ];
  for (const p of preferred) {
    const hit = allKeys.find((k) => k.toLowerCase() === p || k.toLowerCase().includes(p));
    if (hit) return { key: hit, direction: bestDirection(hit) };
  }
  return allKeys.length
    ? { key: allKeys[0] ?? "", direction: bestDirection(allKeys[0] ?? "") }
    : null;
}

function candidateScore(c: CandidateModel, key: string | null): number | null {
  if (!key) return null;
  const direct = c.metrics[key];
  if (direct !== undefined) return direct;
  const lk = key.toLowerCase();
  const hit = Object.keys(c.metrics).find((k) => k.toLowerCase() === lk);
  return hit ? (c.metrics[hit] ?? null) : null;
}

/* ---------- metric cards ---------- */

function MetricCards({ result }: { result: TrainingResult }) {
  const cls = isClassification(result);
  const wanted = cls ? CLASSIFICATION_KEYS : REGRESSION_KEYS;
  const entries = Object.entries(result.metrics).filter(([k]) => wanted.test(k));
  if (!entries.length) {
    const any = Object.entries(result.metrics);
    if (!any.length) return null;
    return (
      <div className="stat-grid">
        {any.slice(0, 8).map(([k, v]) => (
          <div className="stat-card result-stat" key={k}>
            <span className="stat-top">{k.replace(/_/g, " ")}</span>
            <strong className="stat-value">{fmtMetric(v)}</strong>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="stat-grid">
      {entries.map(([k, v]) => (
        <div className="stat-card result-stat" key={k}>
          <span className="stat-top">{k.replace(/_/g, " ")}</span>
          <strong className="stat-value">{fmtMetric(v)}</strong>
        </div>
      ))}
    </div>
  );
}

/* ---------- comparison ---------- */

function ComparisonChart({
  result,
  metricKey,
}: {
  result: TrainingResult;
  metricKey: string | null;
}) {
  const figure = useMemo<PlotlyFigureData | null>(() => {
    const data = result.candidates
      .map((c) => ({ name: c.name, score: candidateScore(c, metricKey), status: c.status }))
      .filter((d): d is { name: string; score: number; status: string } => d.score !== null)
      .slice(0, 12);
    if (data.length < 2) return null;
    const metric = metricKey ? metricLabel(metricKey) : "Score";
    return {
      data: [
        {
          type: "bar",
          x: data.map((d) => d.name),
          y: data.map((d) => d.score),
          marker: { color: "#6366f1" },
          hovertemplate: "%{x}<br>%{y:.4f}<extra></extra>",
        },
      ],
      layout: {
        margin: { l: 55, r: 12, t: 30, b: 80 },
        font: { size: 10 },
        showlegend: false,
        xaxis: { tickangle: -35, tickfont: { size: 9 } },
        yaxis: { title: { text: metric, font: { size: 9 } }, tickfont: { size: 10 } },
      },
    };
  }, [result.candidates, metricKey]);
  if (!figure) return null;
  return (
    <div className="viz-chart">
      <PlotlyFigure figure={figure} height={280} />
    </div>
  );
}

function CandidatesTable({
  result,
  metricKey,
  direction,
}: {
  result: TrainingResult;
  metricKey: string | null;
  direction: "higher" | "lower";
}) {
  const metricNames = useMemo(() => {
    const set = new Set<string>();
    result.candidates.forEach((c) => Object.keys(c.metrics).forEach((k) => set.add(k)));
    return [...set].slice(0, 8);
  }, [result.candidates]);

  const bestScore = useMemo(() => {
    const scores = result.candidates
      .map((c) => candidateScore(c, metricKey))
      .filter((s): s is number => s !== null);
    if (!scores.length) return null;
    return direction === "higher" ? Math.max(...scores) : Math.min(...scores);
  }, [result.candidates, metricKey, direction]);

  return (
    <div className="result-table-wrap">
      <table className="result-table">
        <thead>
          <tr>
            <th>Model</th>
            <th>Status</th>
            {metricKey && (
              <th>
                {metricKey.replace(/_/g, " ")}
                {direction === "higher" ? " ↑" : " ↓"}
              </th>
            )}
            {metricNames
              .filter((m) => m !== metricKey)
              .slice(0, 4)
              .map((m) => (
                <th key={m}>{m.replace(/_/g, " ")}</th>
              ))}
            <th>CV folds</th>
            <th>CV score</th>
            <th>Train rows</th>
            <th>Test rows</th>
          </tr>
        </thead>
        <tbody>
          {result.candidates.map((c, i) => {
            const score = candidateScore(c, metricKey);
            const isBest = score !== null && bestScore !== null && score === bestScore;
            const failed = /fail|error/i.test(c.status);
            return (
              <tr key={i} className={failed ? "row-failed" : ""}>
                <td>
                  {isBest && <Crown size={12} className="best-icon" aria-label="Selected model" />}
                  {c.name}
                  {result.selectedModel === c.name && (
                    <span className="selected-tag">selected</span>
                  )}
                </td>
                <td>{c.status}</td>
                {metricKey && <td>{score !== null ? fmtMetric(score) : "—"}</td>}
                {metricNames
                  .filter((m) => m !== metricKey)
                  .slice(0, 4)
                  .map((m) => (
                    <td key={m}>
                      {c.metrics[m] !== undefined ? fmtMetric(c.metrics[m] ?? 0) : "—"}
                    </td>
                  ))}
                <td>{c.cvFolds ?? "—"}</td>
                <td>{c.cvScore !== null ? fmtMetric(c.cvScore) : "—"}</td>
                <td>{c.trainRows?.toLocaleString() ?? "—"}</td>
                <td>{c.testRows?.toLocaleString() ?? "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ---------- confusion matrix ---------- */

function ConfusionMatrix({ matrix }: { matrix: NonNullable<TrainingResult["confusionMatrix"]> }) {
  const max = Math.max(...matrix.values.flat(), 1);
  const figure = useMemo<PlotlyFigureData>(() => {
    const height = Math.max(220, matrix.labels.length * 44 + 80);
    return {
      data: [
        {
          type: "heatmap",
          z: matrix.values,
          x: matrix.labels,
          y: matrix.labels,
          text: matrix.values.map((row) => row.map((v) => String(v))),
          texttemplate: "%{text}",
          textfont: { size: 11 },
          colorscale: [
            [0, "rgba(99, 102, 241, 0.06)"],
            [1, "#6366f1"],
          ],
          hovertemplate: "actual %{y}<br>predicted %{x}<br>count %{z}<extra></extra>",
        },
      ],
      layout: {
        height,
        margin: { l: 90, r: 20, t: 20, b: 60 },
        font: { size: 10 },
        xaxis: { title: { text: "Predicted", font: { size: 9 } }, tickangle: -30 },
        yaxis: { title: { text: "Actual", font: { size: 9 } }, autorange: "reversed" },
      },
    };
  }, [matrix]);
  return (
    <>
      <PlotlyFigure figure={figure} height={Math.max(220, matrix.labels.length * 44 + 80)} />
      <div className="result-table-wrap">
      <table className="result-table heatmap">
        <thead>
          <tr>
            <th />
            {matrix.labels.map((l) => (
              <th key={l} className="heatmap-col">
                {l}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.values.map((row, i) => (
            <tr key={i}>
              <th className="heatmap-row">{matrix.labels[i] ?? `#${i + 1}`}</th>
              {row.map((cell, j) => (
                <td
                  key={j}
                  className="heatmap-cell"
                  style={{
                    background: `color-mix(in oklch, var(--primary) ${Math.round((cell / max) * 60)}%, transparent)`,
                  }}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </>
  );
}

function ClassificationReport({ report }: { report: Record<string, unknown> }) {
  const rows = Object.entries(report)
    .filter(([, v]) => v && typeof v === "object" && !Array.isArray(v))
    .map(([label, metrics]) => {
      const m = metrics as Record<string, unknown>;
      return {
        label,
        precision: typeof m["precision"] === "number" ? (m["precision"] as number) : null,
        recall: typeof m["recall"] === "number" ? (m["recall"] as number) : null,
        f1:
          typeof m["f1-score"] === "number"
            ? (m["f1-score"] as number)
            : typeof m["f1"] === "number"
              ? (m["f1"] as number)
              : null,
        support: typeof m["support"] === "number" ? (m["support"] as number) : null,
      };
    });
  if (!rows.length) return null;
  return (
    <div className="result-table-wrap">
      <table className="result-table">
        <thead>
          <tr>
            <th>Class</th>
            <th>Precision</th>
            <th>Recall</th>
            <th>F1</th>
            <th>Support</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <td>{r.label}</td>
              <td>{r.precision !== null ? r.precision.toFixed(3) : "—"}</td>
              <td>{r.recall !== null ? r.recall.toFixed(3) : "—"}</td>
              <td>{r.f1 !== null ? r.f1.toFixed(3) : "—"}</td>
              <td>{r.support ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------- explainability ---------- */

function ImportanceChart({
  title,
  items,
}: {
  title: string;
  items: { name: string; value: number }[];
}) {
  const count = useMemo(() => {
    const data = [...items]
      .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
      .slice(0, 15);
    return data.length;
  }, [items]);
  const figure = useMemo<PlotlyFigureData | null>(() => {
    const data = [...items]
      .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
      .slice(0, 15)
      .reverse();
    if (!data.length) return null;
    return {
      data: [
        {
          type: "bar",
          orientation: "h",
          y: data.map((d) => d.name),
          x: data.map((d) => d.value),
          marker: {
            color: data.map((d) => (d.value < 0 ? "#f59e0b" : "#6366f1")),
          },
          hovertemplate: "%{y}<br>%{x:.4f}<extra></extra>",
        },
      ],
      layout: {
        title: { text: title, font: { size: 12 } },
        margin: { l: 130, r: 40, t: 34, b: 40 },
        font: { size: 10 },
        showlegend: false,
        xaxis: { zeroline: true, tickfont: { size: 9 } },
        yaxis: { automargin: true, tickfont: { size: 9 } },
      },
    };
  }, [title, items]);
  if (!figure) return null;
  return (
    <div className="viz-chart">
      <PlotlyFigure figure={figure} height={Math.max(220, count * 26)} />
    </div>
  );
}

/* ---------- top-level ---------- */

export function TrainingResults({ result }: { result: TrainingResult }) {
  const cls = isClassification(result);
  const sel = selectionMetric(result);
  const hasCandidates = result.candidates.length > 0;
  const hasMetrics = Object.keys(result.metrics).length > 0 || hasCandidates;
  const hasXai = result.featureImportance.length > 0 || result.permutationImportance.length > 0;
  const hasConfusion = !!result.confusionMatrix;

  if (!hasMetrics && !hasXai && !hasConfusion) {
    return (
      <section className="panel large-empty tool-empty">
        <span className="empty-icon">
          <Info size={30} />
        </span>
        <h2>Training completed</h2>
        <p>The service returned a response without candidate metrics or explanations.</p>
      </section>
    );
  }

  return (
    <div className="automl-results">
      {result.selectedModel && (
        <div className="selected-model-strip">
          <Crown size={16} />
          <span>
            Selected model: <strong>{result.selectedModel}</strong>
          </span>
          {result.taskType && (
            <span className="method-badge">
              {result.taskType.charAt(0).toUpperCase() + result.taskType.slice(1)}
            </span>
          )}
          {sel && (
            <span className="viz-source">
              Selection metric: {metricLabel(sel.key)} ({sel.direction} is better)
            </span>
          )}
        </div>
      )}

      {hasCandidates && (
        <section className="panel endpoint-card">
          <header className="endpoint-head">
            <div>
              <span className="method-badge">COMPARE</span>
              <h3 className="endpoint-title">Model comparison</h3>
            </div>
          </header>
          <div className="endpoint-body">
            <ComparisonChart result={result} metricKey={sel?.key ?? null} />
            <CandidatesTable
              result={result}
              metricKey={sel?.key ?? null}
              direction={sel?.direction ?? "higher"}
            />
            <p className="result-note">
              {result.candidates.filter((c) => /fail|error/i.test(c.status)).length} candidate(s)
              failed during training.
            </p>
          </div>
        </section>
      )}

      {hasMetrics && (
        <section className="panel endpoint-card">
          <header className="endpoint-head">
            <div>
              <span className="method-badge">{cls ? "CLASSIFICATION" : "REGRESSION"}</span>
              <h3 className="endpoint-title">Evaluation metrics</h3>
            </div>
          </header>
          <div className="endpoint-body">
            <MetricCards result={result} />
          </div>
        </section>
      )}

      {cls && hasConfusion && (
        <section className="panel endpoint-card">
          <header className="endpoint-head">
            <div>
              <span className="method-badge">MATRIX</span>
              <h3 className="endpoint-title">Confusion matrix</h3>
            </div>
          </header>
          <div className="endpoint-body">
            <ConfusionMatrix matrix={result.confusionMatrix!} />
          </div>
        </section>
      )}

      {cls && result.classificationReport && (
        <section className="panel endpoint-card">
          <header className="endpoint-head">
            <div>
              <span className="method-badge">REPORT</span>
              <h3 className="endpoint-title">Classification report</h3>
            </div>
          </header>
          <div className="endpoint-body">
            <ClassificationReport report={result.classificationReport} />
          </div>
        </section>
      )}

      <section className="panel endpoint-card">
        <header className="endpoint-head">
          <div>
            <span className="method-badge">XAI</span>
            <h3 className="endpoint-title">Explainable AI</h3>
          </div>
        </header>
        <div className="endpoint-body">
          {hasXai ? (
            <>
              <ImportanceChart title="Feature importance" items={result.featureImportance} />
              <ImportanceChart
                title="Permutation importance"
                items={result.permutationImportance}
              />
              {!result.featureImportance.length && (
                <p className="result-note">
                  Feature importance was not returned; showing permutation importance only.
                </p>
              )}
              {!result.permutationImportance.length && result.featureImportance.length > 0 && (
                <p className="result-note">
                  Permutation importance was not returned by the backend.
                </p>
              )}
            </>
          ) : (
            <div className="viz-no-data">
              <AlertTriangle size={22} />
              <p>
                Feature or permutation importance was not returned for this run. SHAP-style
                explanations are only shown when the engine provides them.
              </p>
            </div>
          )}
        </div>
      </section>

      <details className="result-raw">
        <summary>Raw training response</summary>
        <pre className="result-json">{JSON.stringify(result.raw, null, 2)}</pre>
      </details>
    </div>
  );
}
