import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";

/**
 * Kept-alive pages never remount, so React Query won't refetch on revisit.
 * The shell dispatches "route-activated" (CustomEvent, detail = pathname)
 * whenever navigation lands on a page; this hook invalidates the given
 * query-key prefixes only when the activated route matches `path`, giving
 * fresh data while preserving all local UI state.
 *
 * `path` may be an exact route ("/analysis") or a trailing-slash prefix
 * ("/datasets/") for parameterized routes.
 */
export function useRefreshOnActivate(path: string | string[], queryKeys: string[]) {
  const queryClient = useQueryClient();
  const pathsKey = (Array.isArray(path) ? path : [path]).join("|");
  useEffect(() => {
    const paths = pathsKey.split("|");
    const onActivate = (e: Event) => {
      const target = (e as CustomEvent<string>).detail;
      const hit = paths.some(
        (p) =>
          target === p || (p.endsWith("/") && typeof target === "string" && target.startsWith(p)),
      );
      if (!hit) return;
      for (const key of queryKeys) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    };
    window.addEventListener("route-activated", onActivate);
    return () => window.removeEventListener("route-activated", onActivate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryClient, pathsKey, queryKeys.join("|")]);
}
