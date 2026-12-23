import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

export interface PlotlyFigureData {
  data?: unknown[];
  layout?: Record<string, unknown>;
}

/**
 * Renders a Plotly figure ({data, layout}) returned by the backend's
 * visualization engine. plotly.js is loaded lazily so the ~3MB bundle only
 * downloads when a chart is actually displayed.
 */
type PlotlyLike = {
  react: (gd: HTMLElement, data: unknown, layout: unknown, config?: unknown) => Promise<unknown>;
  purge: (gd: HTMLElement) => void;
};

export function PlotlyFigure({
  figure,
  height = 420,
}: {
  figure: PlotlyFigureData;
  height?: number;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let cancelled = false;
    let plotly: PlotlyLike | null = null;
    setState("loading");

    const host = hostRef.current;
    void (async () => {
      const mod = (await import("plotly.js-dist-min")) as unknown as {
        default?: PlotlyLike;
      } & PlotlyLike;
      const lib = mod.default ?? mod;
      if (cancelled || !host) return;
      const data = Array.isArray(figure.data) ? figure.data : [];
      const layout = { autosize: true, ...(figure.layout ?? {}) };
      await lib.react(host, data, layout, {
        responsive: true,
        displaylogo: false,
        displayModeBar: true,
      });
      plotly = lib;
      if (!cancelled) setState("ready");
    })().catch(() => {
      if (!cancelled) setState("error");
    });

    return () => {
      cancelled = true;
      if (plotly && host) {
        try {
          plotly.purge(host);
        } catch {
          /* already purged */
        }
      }
    };
  }, [figure]);

  return (
    <div className="plotly-figure" style={{ minHeight: height }}>
      {state === "loading" && (
        <p className="result-note">
          <Loader2 size={12} className="spin" /> Rendering chart…
        </p>
      )}
      {state === "error" && <p className="result-note">The chart could not be rendered.</p>}
      <div ref={hostRef} style={{ width: "100%", height }} />
    </div>
  );
}
