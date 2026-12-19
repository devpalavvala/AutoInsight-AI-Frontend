import { useMemo, useRef, useState, type ReactNode } from "react";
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
  Play,
  PlugZap,
  RefreshCw,
} from "lucide-react";
import { apiFetch, getApiConfig } from "@/lib/api/client";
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
import { PageTitle } from "../tool-pages";
import { EndpointError, ResultView } from "../analysis/result-view";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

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

function downloadChartPng(container: HTMLElement | null, filename: string) {
  const svg = container?.querySelector("svg");
  if (!svg) return;
  const rect = svg.getBoundingClientRect();
  const xml = new XMLSerializer().serializeToString(svg);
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
  const canDownload = !!item.image || !!item.data;

  return (
    <section className="panel viz-card" aria-label={item.title}>
      <header className="viz-card-head">
        <div className="viz-card-title">
          <h3>{item.title}</h3>
          <div className="viz-badges">
            <span className="method-badge">{item.type}</span>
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
              if (item.image) downloadDataUrl(item.image, filename);
              else downloadChartPng(bodyRef.current, filename);
            }}
          >
            <Download size={15} />
          </button>
        </div>
      </header>
      {item.description && <p className="viz-description">{item.description}</p>}
      <div className="viz-card-body" ref={bodyRef}>
        {item.image ? (
          <img src={item.image} alt={item.title} className="viz-image" />
        ) : item.data !== null && item.data !== undefined ? (
          <ResultView data={item.data} />
        ) : (
          <div className="viz-no-data">
            <ImageIcon size={22} />
            <p>
              The backend returned metadata for this visualization without plottable data or an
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
  const [datasetId, setDatasetId] = useState("");
  const [runDataset, setRunDataset] = useState<string | null>(null);
  const [category, setCategory] = useState<Category>("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [params, setParams] = useState<Record<string, string>>({});
  const [expanded, setExpanded] = useState<VizItem | null>(null);

  const selectedDataset = datasetId || datasets[0]?.id || "";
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

  // Auxiliary endpoint payloads become analytics cards.
  const auxItems = useMemo<VizItem[]>(() => {
    const items: VizItem[] = [];
    (["eda", "statistics", "patterns"] as VizEndpointKey[]).forEach((key) => {
      const q = byKey[key];
      if (q?.isSuccess && q.data !== undefined && q.data !== null) {
        items.push({
          id: `${key}-summary`,
          title: `${VIZ_ENDPOINT_LABELS[key]} — dataset summary`,
          type: key,
          description: "Structured result from the backend analytics engine.",
          image: null,
          imageMime: null,
          data: q.data,
          raw: q.data,
          source: key,
        });
      }
    });
    return items;
  }, [byKey]);

  const allItems = useMemo(() => [...vizItems, ...auxItems], [vizItems, auxItems]);

  const columns = useMemo(() => {
    const eda = byKey.eda?.data;
    return eda ? extractColumns(eda) : [];
  }, [byKey]);

  const presentTypes = useMemo(() => {
    const set = new Set(allItems.map((i) => i.type));
    return [...set].sort();
  }, [allItems]);

  const presentCategories = useMemo(
    () => CATEGORY_ORDER.filter((c) => c === "all" || allItems.some((i) => categoryOf(i) === c)),
    [allItems],
  );

  const visibleItems = useMemo(
    () =>
      allItems.filter((i) => {
        if (category !== "all" && categoryOf(i) !== category) return false;
        if (typeFilter !== "all" && i.type !== typeFilter) return false;
        return true;
      }),
    [allItems, category, typeFilter],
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

  const busy = queries.some((q) => q.isFetching);
  const anySuccess = queries.some((q) => q.isSuccess);

  return (
    <>
      <PageTitle
        label="MODULE 31 · VISUALIZATION STUDIO"
        title="Visualization studio"
        description="Generate and explore interactive charts from your connected dataset using your existing analytics engine."
      >
        <div className="heading-actions">
          <button className="secondary-button" onClick={() => setConnectOpen(true)}>
            <PlugZap size={16} /> Sign in
          </button>
          <button
            className="primary-button"
            onClick={runAnalysis}
            disabled={!selectedDataset || busy}
          >
            {busy ? <Loader2 size={16} className="spin" /> : <Play size={16} />}
            {runActive ? "Regenerate" : "Generate visualizations"}
          </button>
        </div>
      </PageTitle>

      {!configured && (
        <div className="connection-strip">
          <span>
            <PlugZap size={17} />
            <strong>Not signed in.</strong> Sign in to generate charts
            from real data.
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
            <SelectTrigger className="dataset-select" aria-label="Select dataset">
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
                    {t}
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
                ? "Reading /openapi.json to verify the visualization endpoints your backend supports."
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
            body="The schema exposes no readable dataset list, or it returned no datasets. Register a dataset through your existing backend first."
          />
        ) : !runActive ? (
          <EmptyState
            icon={<BarChart3 size={30} />}
            title={`Ready to visualize “${datasets.find((d) => d.id === selectedDataset)?.label ?? selectedDataset}”`}
            body="Requests the backend's visualization, EDA, statistics and pattern endpoints for the selected dataset."
            action={
              <button className="primary-button" onClick={runAnalysis}>
                <Play size={16} /> Generate visualizations
              </button>
            }
          />
        ) : busy && !anySuccess ? (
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
                : allItems.length
                  ? "No items match the selected category or chart type."
                  : "The backend completed without returning visualizations or analytics payloads for this dataset."
            }
          />
        ) : (
          <div className="viz-grid">
            {visibleItems.map((item) => (
              <VizCard key={`${item.source}-${item.id}`} item={item} onExpand={setExpanded} />
            ))}
          </div>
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
          Charts are rendered from actual backend responses. Base64 chart images are displayed as
          images; structured payloads are plotted interactively with Recharts. Customization options
          not exposed by your API are intentionally unavailable.
        </span>
      </div>

      <Dialog open={!!expanded} onOpenChange={(o) => !o && setExpanded(null)}>
        <DialogContent className="viz-expanded-dialog">
          <DialogHeader>
            <DialogTitle>{expanded?.title}</DialogTitle>
            <DialogDescription>
              {expanded ? `${VIZ_ENDPOINT_LABELS[expanded.source]} · ${expanded.type}` : ""}
            </DialogDescription>
          </DialogHeader>
          {expanded && (
            <div className="viz-expanded-body">
              {expanded.image ? (
                <img src={expanded.image} alt={expanded.title} />
              ) : expanded.data !== null && expanded.data !== undefined ? (
                <ResultView data={expanded.data} />
              ) : (
                <p className="result-note">No plottable data returned for this visualization.</p>
              )}
              <button
                className="secondary-button"
                onClick={() => {
                  const filename = `${expanded.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "chart"}`;
                  if (expanded.image) downloadDataUrl(expanded.image, filename);
                }}
                disabled={!expanded.image}
              >
                <Download size={15} /> Download image
              </button>
              {!expanded.image && (
                <p className="result-note">
                  PNG export is available from the chart card's download button.
                </p>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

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
