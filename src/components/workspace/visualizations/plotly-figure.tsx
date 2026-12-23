import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

export interface PlotlyFigureData {
  data?: unknown[];
  layout?: Record<string, unknown>;
}

type PlotlyLike = {
  react: (gd: HTMLElement, data: unknown, layout: unknown, config?: unknown) => Promise<unknown>;
  purge: (gd: HTMLElement) => void;
};

const RENDER_TIMEOUT_MS = 20000;

function figureSignature(figure: PlotlyFigureData): string {
  try {
    return JSON.stringify({ d: figure.data ?? null, l: figure.layout ?? null });
  } catch {
    // Circular/unserializable payload — treat every render as new.
    return `${Date.now()}-${Math.random()}`;
  }
}

/**
 * Renders a Plotly figure ({data, layout}) returned by the backend's
 * visualization engine. plotly.js is loaded lazily so the ~3MB bundle only
 * downloads when a chart is actually displayed.
 *
 * The effect depends on a content signature, not object identity — parent
 * re-renders that hand us a fresh-but-identical figure object don't purge
 * and redraw the chart (that caused flicker and, with a naive guard, empty
 * charts).
 */
export function PlotlyFigure({
  figure,
  height = 420,
}: {
  figure: PlotlyFigureData;
  height?: number;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const figureRef = useRef(figure);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  const sig = useMemo(() => figureSignature(figure), [figure]);
  useEffect(() => {
    figureRef.current = figure;
  }, [figure]);

  useEffect(() => {
    let cancelled = false;
    let plotly: PlotlyLike | null = null;
    const host = hostRef.current;
    const current = figureRef.current;
    setState("loading");

    const timeout = setTimeout(() => {
      if (!cancelled) setState("error");
    }, RENDER_TIMEOUT_MS);

    void (async () => {
      const mod = (await import("plotly.js-dist-min")) as unknown as {
        default?: PlotlyLike;
      } & PlotlyLike;
      const lib = mod.default ?? mod;
      if (cancelled || !host) return;
      const data = Array.isArray(current.data) ? current.data : [];
      const layout = { autosize: true, ...(current.layout ?? {}) };
      await lib.react(host, data, layout, {
        responsive: true,
        displaylogo: false,
        displayModeBar: true,
        // Keep zoom/pan tools; drop export/share buttons. The DOM sweep
        // below catches any share/cloud button Plotly adds regardless of name.
        modeBarButtonsToRemove: ["toImage", "sendDataToCloud"],
      });
      // Belt-and-suspenders: remove any remaining modebar button whose
      // tooltip mentions sharing or cloud upload (e.g. "Share chart",
      // "Send data to cloud", "Download plot as a png").
      host.querySelectorAll<HTMLElement>(".modebar-btn[data-title]").forEach((btn) => {
        const title = (btn.dataset["title"] ?? "").toLowerCase();
        if (/share|cloud|download|export/.test(title)) btn.style.display = "none";
      });
      plotly = lib;
      if (!cancelled) setState("ready");
    })().catch(() => {
      if (!cancelled) setState("error");
    });

    return () => {
      cancelled = true;
      clearTimeout(timeout);
      if (plotly && host) {
        try {
          plotly.purge(host);
        } catch {
          /* already purged */
        }
      }
    };
    // sig captures figure content; figureRef always holds the latest figure.
  }, [sig]);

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
