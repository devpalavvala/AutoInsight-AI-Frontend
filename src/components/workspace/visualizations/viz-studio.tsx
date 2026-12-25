import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Database,
  Download,
  Expand,
  Image as ImageIcon,
  Info,
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  PlugZap,
  RefreshCw,
  X,
} from "lucide-react";
import { apiFetch, getApiConfig } from "@/lib/api/client";
import { notifyDownload } from "@/lib/activity-log";
import { useBackend } from "@/lib/api/use-backend";
import {
  VIZ_ENDPOINTS,
  VIZ_ENDPOINT_LABELS,
  endpointQueryParams,
  extractColumns,
  fetchEda,
  fetchPatterns,
  fetchStatistics,
  normalizeVisualizations,
  vizEndpointSupport,
  type VizEndpointKey,
  type VizItem,
} from "@/lib/api/visualizations";
import { ConnectDialog } from "../connect-dialog";
import { AuthButton } from "../auth-button";
import { PageTitle } from "../tool-pages";
import { PlotlyFigure } from "./plotly-figure";
import { AnalyticsCharts } from "./analytics-charts";
import { DatasetSourceBadge } from "../dataset-source";
import { usePersistentState } from "../use-persistent-state";
import { EndpointError, ResultView } from "../analysis/result-view";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
/* ---------- categories ---------- */

type Category =
  "all" | "distribution" | "relationships" | "composition" | "anomalies" | "analytics" | "other";

const CATEGORY_LABELS: Record<Category, string> = {
  all: "All charts",
  distribution: "Distribution",
  relationships: "Relationships",
  composition: "Composition",
  anomalies: "Anomalies",
  analytics: "Analytics",
  other: "Other",
};
const CATEGORY_ORDER: Category[] = [
  "all",
  "distribution",
  "relationships",
  "composition",
  "anomalies",
  "analytics",
  "other",
];

const TYPE_ACRONYMS: Record<string, string> = {
  eda: "EDA",
  api: "API",
  ai: "AI",
  ui: "UI",
  kpi: "KPI",
  csv: "CSV",
  json: "JSON",
};

function typeLabel(t: string): string {
  const key = t.toLowerCase();
  if (TYPE_ACRONYMS[key]) return TYPE_ACRONYMS[key] as string;
  const s = t.replace(/[_-]+/g, " ").trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : t;
}

function categoryOf(item: VizItem): Exclude<Category, "all"> {
  if (item.source !== "visualizations") return "analytics";
  const t = item.type;
  if (/outlier|anomal|novelty|deviation/.test(t)) return "anomalies";
  if (/scatter|line|trend|correl|regression|heatmap|pair/.test(t)) return "relationships";
  if (/bar|pie|donut|treemap|funnel|area/.test(t)) return "composition";
  if (/hist|dist|box|violin|kde|density|qq|strip|swarm/.test(t)) return "distribution";
  return "other";
}

/* ---------- downloads ---------- */

function downloadDataUrl(url: string, filename: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function downloadJson(data: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  downloadDataUrl(url, `${filename}.json`);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Export the rendered Plotly chart as a PNG via Plotly.toImage — the actual
 *  graph, including embedded raster images, at 2x resolution. */
async function downloadPlotlyPng(container: HTMLElement | null, filename: string) {
  const gd = container?.querySelector<HTMLElement>(".js-plotly-plot");
  if (!gd) return false;
  try {
    const mod = (await import("plotly.js-dist-min")) as unknown as {
      default?: { toImage: (gd: HTMLElement, cfg: unknown) => Promise<string> };
      toImage?: (gd: HTMLElement, cfg: unknown) => Promise<string>;
    };
    const lib = mod.default ?? mod;
    if (!lib.toImage) return false;
    const rect = gd.getBoundingClientRect();
    const url = await lib.toImage(gd, {
      format: "png",
      width: Math.max(800, Math.round(rect.width * 2)),
      height: Math.max(500, Math.round(rect.height * 2)),
    });
    downloadDataUrl(url, `${filename}.png`);
    return true;
  } catch {
    return false;
  }
}

function downloadChartPng(container: HTMLElement | null, filename: string) {
  // Prefer Plotly's main plot SVG — modebar icons are <svg> too and may appear
  // earlier in DOM order. Falls back to the first SVG (e.g. Recharts output).
  const svg = container?.querySelector(".main-svg") ?? container?.querySelector("svg");
  if (!svg) return;
  const rect = svg.getBoundingClientRect();
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(Math.max(1, rect.width)));
  clone.setAttribute("height", String(Math.max(1, rect.height)));
  const xml = new XMLSerializer().serializeToString(clone);
  const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.onload = () => {
    const scale = 2;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, rect.width * scale);
    canvas.height = Math.max(1, rect.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    canvas.toBlob((png) => {
      if (!png) return;
      const obj = URL.createObjectURL(png);
      downloadDataUrl(obj, `${filename}.png`);
      setTimeout(() => URL.revokeObjectURL(obj), 5000);
    }, "image/png");
  };
  img.src = url;
}

/* ---------- chart card ---------- */

function VizCard({ item, onExpand }: { item: VizItem; onExpand: (item: VizItem) => void }) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const filename = `${item.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "chart"}`;
  const canDownload = !!item.image || !!item.figure || !!item.data;

  return (
    <section className="panel viz-card" aria-label={item.title}>
      <header className="viz-card-head">
        <div className="viz-card-title">
          <h3>{item.title}</h3>
          <div className="viz-badges">
            <span className="method-badge">{typeLabel(item.type)}</span>
            <span className="viz-source">{VIZ_ENDPOINT_LABELS[item.source]}</span>
          </div>
        </div>
        <div className="viz-card-actions">
          <button
            className="icon-button"
            aria-label={`Expand ${item.title}`}
            onClick={() => onExpand(item)}
          >
            <Expand size={15} />
          </button>
          <button
            className="icon-button"
            aria-label={`Download ${item.title}`}
            disabled={!canDownload}
            onClick={() => {
              const notify = () =>
                notifyDownload({
                  title: "Chart downloaded",
                  detail: item.title,
                  to: "/visualizations",
                });
              if (item.image) {
                downloadDataUrl(item.image, filename);
                notify();
              } else if (item.figure) {
                void downloadPlotlyPng(bodyRef.current, filename).then((ok) => {
                  if (!ok && bodyRef.current?.querySelector("svg"))
                    downloadChartPng(bodyRef.current, filename);
                  notify();
                });
              } else if (bodyRef.current?.querySelector("svg")) {
                downloadChartPng(bodyRef.current, filename);
                notify();
              } else if (item.data !== null && item.data !== undefined) {
                downloadJson(item.data, filename);
                notify();
              }
            }}
          >
            <Download size={15} />
          </button>
        </div>
      </header>
      {item.description && <p className="viz-description">{item.description}</p>}
      <div className="viz-card-body" ref={bodyRef}>
        {item.figure ? (
          <PlotlyFigure figure={item.figure} />
        ) : item.image ? (
          <img src={item.image} alt={item.title} className="viz-image" />
        ) : item.type === "analytics" && item.source === "visualizations" ? (
          <AnalyticsCharts data={item.data} fallback={<ResultView data={item.data} />} />
        ) : item.data !== null && item.data !== undefined ? (
          <ResultView data={item.data} />
        ) : (
          <div className="viz-no-data">
            <ImageIcon size={22} />
            <p>
              The service returned metadata for this visualization without plottable data or an
              image.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

/* ---------- main studio ---------- */

export function VisualizationStudio() {
  const backend = useBackend();
  const { configured, doc, datasets } = backend;
  const queryClient = useQueryClient();
  const [connectOpen, setConnectOpen] = useState(() => !getApiConfig().token);
  const [datasetId, setDatasetId] = usePersistentState("page-state:visualizations:dataset", "");
  const [runDataset, setRunDataset] = usePersistentState<string | null>(
    "page-state:visualizations:run",
    null,
  );
  const [category, setCategory] = useState<Category>("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [params, setParams] = useState<Record<string, string>>({});
  const [expanded, setExpanded] = useState<VizItem | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const modalBodyRef = useRef<HTMLDivElement>(null);

  const selectedDataset = datasetId;
  const runActive = runDataset === selectedDataset && !!selectedDataset;
  const support = useMemo(() => vizEndpointSupport(doc), [doc]);

  const declaredParams = useMemo(() => {
    const all = new Set<string>();
    (Object.keys(VIZ_ENDPOINTS) as VizEndpointKey[]).forEach((key) => {
      endpointQueryParams(doc, key).forEach((p) => {
        if (/col|x|y|feature|var|hue|categor|bin|target/i.test(p)) all.add(p);
      });
    });
    return [...all];
  }, [doc]);

  const queryString = useMemo(() => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v);
    const s = qs.toString();
    return s ? `?${s}` : "";
  }, [params]);

  const queries = useQueries({
    queries: (Object.keys(VIZ_ENDPOINTS) as VizEndpointKey[]).map((key) => ({
      queryKey: ["viz", selectedDataset, key, queryString],
      enabled: runActive && (doc ? support[key] : true),
      staleTime: Infinity,
      retry: 1,
      queryFn: async (): Promise<unknown> => {
        if (key === "visualizations") {
          const path = `${VIZ_ENDPOINTS.visualizations(selectedDataset)}${queryString}`;
          return apiFetch(path);
        }
        if (key === "eda") return fetchEda(selectedDataset);
        if (key === "statistics") return fetchStatistics(selectedDataset);
        return fetchPatterns(selectedDataset);
      },
    })),
  });

  const byKey = Object.fromEntries(
    (Object.keys(VIZ_ENDPOINTS) as VizEndpointKey[]).map((k, i) => [k, queries[i]]),
  ) as Record<VizEndpointKey, (typeof queries)[number]>;

  const vizData = byKey.visualizations.data;
  const vizItems = useMemo<VizItem[]>(
    () => (vizData ? normalizeVisualizations(vizData) : []),
    [vizData],
  );

  // Auxiliary endpoint payloads become analytics cards. The
  // /visualizations response also embeds analysis sections
  // (numerical_analysis, distribution_analysis, outlier_analysis) —
  // surface them as cards so they are not swallowed by chart normalization.
  const auxItems = useMemo<VizItem[]>(() => {
    const items: VizItem[] = [];
    (Object.keys(VIZ_ENDPOINTS) as VizEndpointKey[])
      .filter((key) => key !== "visualizations")
      .forEach((key) => {
        const q = byKey[key];
        if (q?.isSuccess && q.data !== undefined && q.data !== null) {
          items.push({
            id: `${key}-summary`,
            title: `${VIZ_ENDPOINT_LABELS[key]} — dataset summary`,
            type: key,
            description: "Structured result from the analytics engine.",
            image: null,
            imageMime: null,
            figure: null,
            data: q.data,
            raw: q.data,
            source: key,
          });
        }
      });
    const vizResult =
      vizData && typeof vizData === "object" && !Array.isArray(vizData)
        ? ((vizData as Record<string, unknown>)["visualization_results"] ?? vizData)
        : null;
    const vr =
      vizResult && typeof vizResult === "object" && !Array.isArray(vizResult)
        ? (vizResult as Record<string, unknown>)
        : null;
    if (vr) {
      for (const key of [
        "numerical_analysis",
        "distribution_analysis",
        "outlier_analysis",
        "analysis_summary",
      ]) {
        const value = vr[key];
        if (value === undefined || value === null) continue;
        items.push({
          id: `viz-${key}`,
          title: typeLabel(key.replace(/_/g, " ")),
          type: "analytics",
          description: "Analysis section returned by the visualization engine.",
          image: null,
          imageMime: null,
          figure: null,
          data: value,
          raw: value,
          source: "visualizations",
        });
      }
    }
    return items;
  }, [byKey, vizData]);

  const allItems = useMemo(() => [...vizItems, ...auxItems], [vizItems, auxItems]);

  // Parameter/dataset changes create new query keys, so results briefly
  // disappear while refetching. Keep the last rendered items on screen
  // during that window instead of collapsing to the loading empty state.
  const [lastItems, setLastItems] = useState<VizItem[]>([]);
  useEffect(() => {
    // byKey/allItems get fresh identities on unrelated re-renders; bail out
    // with the previous state when nothing actually changed or this loops.
    setLastItems((prev) => {
      if (allItems.length === 0) return prev;
      const same =
        prev.length === allItems.length &&
        prev.every((p, i) => {
          const n = allItems[i];
          return (
            !!n &&
            p.id === n.id &&
            p.source === n.source &&
            p.data === n.data &&
            p.image === n.image &&
            p.figure === n.figure
          );
        });
      return same ? prev : allItems;
    });
  }, [allItems]);

  const busy = queries.some((q) => q.isFetching);
  const anySuccess = queries.some((q) => q.isSuccess);
  // While a parameter change refetches, merge last-known charts with fresh
  // data so cards don't disappear; once settled, show only fresh results.
  const displayItems = useMemo(() => {
    if (!busy || lastItems.length === 0) return allItems;
    const key = (i: VizItem) => `${i.source}-${i.id}`;
    const fresh = new Map(allItems.map((i) => [key(i), i]));
    const lastKeys = new Set(lastItems.map(key));
    const merged = lastItems.map((i) => fresh.get(key(i)) ?? i);
    for (const i of allItems) if (!lastKeys.has(key(i))) merged.push(i);
    return merged;
  }, [allItems, lastItems, busy]);

  const columns = useMemo(() => {
    const eda = byKey.eda?.data;
    return eda ? extractColumns(eda) : [];
  }, [byKey]);

  const presentTypes = useMemo(() => {
    const set = new Set(displayItems.map((i) => i.type));
    return [...set].sort();
  }, [displayItems]);

  const presentCategories = useMemo(
    () =>
      CATEGORY_ORDER.filter((c) => c === "all" || displayItems.some((i) => categoryOf(i) === c)),
    [displayItems],
  );

  const visibleItems = useMemo(
    () =>
      displayItems.filter((i) => {
        if (category !== "all" && categoryOf(i) !== category) return false;
        if (typeFilter !== "all" && i.type !== typeFilter) return false;
        return true;
      }),
    [displayItems, category, typeFilter],
  );

  const errors = (Object.keys(VIZ_ENDPOINTS) as VizEndpointKey[])
    .map((k) => ({ key: k, q: byKey[k] }))
    .filter(({ q }) => q?.isError);

  const runAnalysis = () => {
    if (!selectedDataset) return;
    setRunDataset(selectedDataset);
    queryClient.invalidateQueries({ queryKey: ["viz", selectedDataset] });
  };

  const refreshAll = () => {
    backend.refresh();
    queryClient.invalidateQueries({ queryKey: ["viz"] });
  };

  return (
    <>
      <PageTitle
        label="MODULE 31 · VISUALIZATION STUDIO"
        title="Visualization studio"
        description="Generate and explore interactive charts from your connected dataset using your existing analytics engine."
      >
        <div className="heading-actions">
          <AuthButton onSignIn={() => setConnectOpen(true)} />
        </div>
      </PageTitle>

      {!configured && (
        <div className="connection-strip">
          <span>
            <PlugZap size={17} />
            <strong>Not signed in.</strong> Sign in to generate charts from real data.
          </span>
          <button className="secondary-button" onClick={() => setConnectOpen(true)}>
            Sign in <ArrowRight size={15} />
          </button>
        </div>
      )}

      <div className="tool-toolbar">
        <div>
          <Database size={17} />
          <Select value={selectedDataset} onValueChange={setDatasetId} disabled={!datasets.length}>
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
          <span className={`status-dot ${selectedDataset ? "ok" : "neutral"}`} />
          <DatasetSourceBadge datasetId={selectedDataset} version="cleaned" />
          <div className="viz-endpoint-status">
            {(Object.keys(VIZ_ENDPOINTS) as VizEndpointKey[]).map((key) => {
              const q = byKey[key];
              const supported = doc ? support[key] : true;
              return (
                <span
                  key={key}
                  className={`viz-status ${!supported ? "unsupported" : q?.isError ? "error" : q?.isSuccess ? "ok" : ""}`}
                  title={
                    supported
                      ? VIZ_ENDPOINT_LABELS[key]
                      : `${VIZ_ENDPOINT_LABELS[key]} — not in schema`
                  }
                >
                  {!supported
                    ? "—"
                    : q?.isPending && runActive
                      ? "…"
                      : q?.isError
                        ? "!"
                        : q?.isSuccess
                          ? "✓"
                          : "·"}{" "}
                  {VIZ_ENDPOINT_LABELS[key]}
                </span>
              );
            })}
          </div>
        </div>
        <div className="toolbar-actions">
          <button className="secondary-button" onClick={refreshAll} disabled={!configured}>
            <RefreshCw size={15} /> Refresh
          </button>
        </div>
      </div>

      {declaredParams.length > 0 && columns.length > 0 && (
        <div className="viz-params">
          <Info size={15} />
          <span>Chart parameters supported by your API:</span>
          {declaredParams.map((p) => (
            <Select
              key={p}
              value={params[p] ?? ""}
              onValueChange={(v) =>
                setParams((prev) => ({ ...prev, [p]: v === "__auto__" ? "" : v }))
              }
            >
              <SelectTrigger className="viz-param-select" aria-label={`Parameter ${p}`}>
                <SelectValue placeholder={`${p}: auto`} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__auto__">{p}: auto</SelectItem>
                {columns.map((c) => (
                  <SelectItem key={c} value={c}>
                    {p}: {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ))}
        </div>
      )}

      <div className="tool-tabs viz-tabs" role="tablist" aria-label="Visualization categories">
        {presentCategories.map((c) => (
          <button
            key={c}
            role="tab"
            aria-selected={category === c}
            className={category === c ? "selected" : ""}
            onClick={() => setCategory(c)}
          >
            {CATEGORY_LABELS[c]}
          </button>
        ))}
        {presentTypes.length > 1 && (
          <div className="viz-type-filter">
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="viz-param-select" aria-label="Filter by chart type">
                <SelectValue placeholder="All types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                {presentTypes.map((t) => (
                  <SelectItem key={t} value={t}>
                    {typeLabel(t)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      <div role="tabpanel" aria-label={CATEGORY_LABELS[category]}>
        {!configured || backend.openapiPending ? (
          <EmptyState
            icon={<Loader2 size={30} className="spin" />}
            title={configured ? "Inspecting your API schema…" : "Sign in to begin"}
            body={
              configured
                ? "Checking which visualization features are available."
                : "Charts are generated by your existing FastAPI analytics engine — nothing is simulated."
            }
            action={
              !configured ? (
                <button className="primary-button" onClick={() => setConnectOpen(true)}>
                  Sign in
                </button>
              ) : undefined
            }
          />
        ) : backend.openapiError ? (
          <EmptyState
            icon={<AlertTriangle size={30} />}
            title="Could not load the OpenAPI schema"
            body={backend.openapiError.message}
            action={
              <button className="secondary-button" onClick={refreshAll}>
                <RefreshCw size={15} /> Retry
              </button>
            }
          />
        ) : !selectedDataset ? (
          <EmptyState
            icon={<Database size={30} />}
            title="No datasets available"
            body="The schema exposes no readable dataset list, or it returned no datasets. Upload a dataset to get started."
          />
        ) : !runActive ? (
          <EmptyState
            icon={<BarChart3 size={30} />}
            title={`Ready to visualize “${datasets.find((d) => d.id === selectedDataset)?.label ?? selectedDataset}”`}
            body="Requests visualization, EDA, statistics and pattern analysis for the selected dataset."
            action={
              <button className="primary-button" onClick={runAnalysis}>
                <Play size={16} /> Generate visualizations
              </button>
            }
          />
        ) : busy && !anySuccess && displayItems.length === 0 ? (
          <EmptyState
            icon={<Loader2 size={30} className="spin" />}
            title="Generating visualizations…"
            body="Your analytics engine is building charts. This can take a moment for larger datasets."
          />
        ) : visibleItems.length === 0 ? (
          <EmptyState
            icon={<BarChart3 size={30} />}
            title={errors.length ? "No charts returned" : "Nothing to display for this filter"}
            body={
              errors.length
                ? "Every supported endpoint returned an error — see details below."
                : displayItems.length
                  ? "No items match the selected category or chart type."
                  : "The analysis completed without returning visualizations or results for this dataset."
            }
          />
        ) : (
          <>
            {busy && displayItems.length > 0 && (
              <p className="result-note">
                <Loader2 size={12} className="spin" /> Updating charts with the new parameters…
              </p>
            )}
            <div className="viz-grid">
              {visibleItems.map((item) => (
                <VizCard key={`${item.source}-${item.id}`} item={item} onExpand={setExpanded} />
              ))}
            </div>
          </>
        )}
      </div>

      {errors.length > 0 && runActive && (
        <div className="viz-errors">
          {errors.map(({ key, q }) => (
            <div key={key} className="result-error">
              <AlertTriangle size={15} />
              <span>
                <strong>{VIZ_ENDPOINT_LABELS[key]}:</strong>{" "}
                {q?.error instanceof Error ? q.error.message : "Request failed"}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="tool-info">
        <Info size={16} />
        <span>
          Charts are rendered from actual analysis results. Plotly figures are displayed
          interactively; embedded images and structured analytics sections render as images and
          tables. Customization options not exposed by your API are intentionally unavailable.
        </span>
      </div>

      {expanded && (
        <div
          className="viz-overlay"
          role="dialog"
          aria-modal="true"
          aria-label={expanded.title}
          onClick={() => {
            setExpanded(null);
            setFullscreen(false);
          }}
        >
          <div
            className={`viz-modal ${fullscreen ? "is-fullscreen" : ""}`}
            onClick={(e) => e.stopPropagation()}
          >
            <header className="viz-modal-head">
              <div>
                <h3>{expanded.title}</h3>
                <p>
                  {VIZ_ENDPOINT_LABELS[expanded.source]} · {typeLabel(expanded.type)}
                </p>
              </div>
              <div className="viz-dialog-actions">
                <button
                  className="icon-button"
                  aria-label={fullscreen ? "Exit full screen" : "Full screen"}
                  onClick={() => setFullscreen((f) => !f)}
                >
                  {fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                </button>
                <button
                  className="icon-button"
                  aria-label="Close"
                  onClick={() => {
                    setExpanded(null);
                    setFullscreen(false);
                  }}
                >
                  <X size={16} />
                </button>
              </div>
            </header>
            <div className="viz-expanded-body" ref={modalBodyRef}>
              {expanded.figure ? (
                <PlotlyFigure figure={expanded.figure} height={560} />
              ) : expanded.image ? (
                <img src={expanded.image} alt={expanded.title} />
              ) : expanded.type === "analytics" && expanded.source === "visualizations" ? (
                <AnalyticsCharts
                  data={expanded.data}
                  fallback={<ResultView data={expanded.data} />}
                />
              ) : expanded.data !== null && expanded.data !== undefined ? (
                <ResultView data={expanded.data} />
              ) : (
                <p className="result-note">No plottable data returned for this visualization.</p>
              )}
              <button
                className="secondary-button"
                onClick={() => {
                  const filename =
                    expanded.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "chart";
                  const notify = () =>
                    notifyDownload({
                      title: "Chart downloaded",
                      detail: expanded.title,
                      to: "/visualizations",
                    });
                  if (expanded.image) {
                    downloadDataUrl(expanded.image, filename);
                    notify();
                  } else if (expanded.figure) {
                    void downloadPlotlyPng(modalBodyRef.current, filename).then((ok) => {
                      if (!ok && modalBodyRef.current?.querySelector("svg"))
                        downloadChartPng(modalBodyRef.current, filename);
                      notify();
                    });
                  } else if (modalBodyRef.current?.querySelector("svg")) {
                    downloadChartPng(modalBodyRef.current, filename);
                    notify();
                  } else if (expanded.data !== null && expanded.data !== undefined) {
                    downloadJson(expanded.data, filename);
                    notify();
                  }
                }}
                disabled={!expanded.image && !expanded.figure && expanded.data == null}
              >
                <Download size={15} /> Download
              </button>
            </div>
          </div>
        </div>
      )}

      <ConnectDialog open={connectOpen} onOpenChange={setConnectOpen} />
    </>
  );
}

function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <section className="panel large-empty tool-empty">
      <span className="empty-icon">{icon}</span>
      <h2>{title}</h2>
      <p>{body}</p>
      {action}
    </section>
  );
}
