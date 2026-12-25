import { useEffect, useMemo, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import type { LucideIcon } from "lucide-react";
import { BrainCircuit, Download, FileSpreadsheet, FileText } from "lucide-react";
import { getApiConfig } from "@/lib/api/client";
import { useBackend } from "@/lib/api/use-backend";
import { listDatasets } from "@/lib/api/datasets";
import { listReports, normalizeReports } from "@/lib/api/reports";
import { discoverAutomlOps, listModels, normalizeModels, type SavedModel } from "@/lib/api/automl";
import { readActivityLog, type LocalActivityEvent } from "@/lib/activity-log";

export interface ActivityItem {
  key: string;
  icon: LucideIcon;
  title: string;
  detail: string;
  at: string | null;
  to?: string;
}

/**
 * Real workspace activity feed — dataset uploads and trained models only.
 * No fabricated entries; shared by the dashboard panel and the topbar
 * notification center (React Query dedupes the underlying requests).
 */
export function useWorkspaceActivity() {
  const signedIn = !!getApiConfig().token;
  const backend = useBackend();

  const datasetsQuery = useQuery({
    queryKey: ["dataset-library"],
    enabled: signedIn,
    staleTime: 30 * 1000,
    retry: 1,
    queryFn: listDatasets,
  });
  const datasets = useMemo(() => datasetsQuery.data ?? [], [datasetsQuery.data]);

  const automlOps = backend.doc ? discoverAutomlOps(backend.doc) : null;
  const modelsQuery = useQuery({
    queryKey: ["automl-models"],
    enabled: signedIn && !!automlOps?.models,
    staleTime: 60 * 1000,
    retry: 0,
    queryFn: () => listModels(automlOps!),
  });
  const backendModels = useMemo(
    () => (modelsQuery.data ? normalizeModels(modelsQuery.data) : []),
    [modelsQuery.data],
  );

  // Models trained in this browser are persisted by AutoML Studio under
  // "autointel.automlModels" (the API exposes no model-list route). Read them
  // here so the dashboard count, recent-models panel and activity feed reflect
  // real training runs. Re-read on window focus since same-tab localStorage
  // writes do not fire storage events.
  const [sessionModels, setSessionModels] = useState<SavedModel[]>(() => readSessionModels());
  // Local events (downloads, exports) recorded in this browser.
  const [localEvents, setLocalEvents] = useState<LocalActivityEvent[]>(() => readActivityLog());
  useEffect(() => {
    const refresh = () => {
      setSessionModels(readSessionModels());
      setLocalEvents(readActivityLog());
    };
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener("autointel:activity", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("autointel:activity", refresh);
    };
  }, []);

  // Saved reports are per-dataset — fetch the library for recent datasets so
  // "Report generated" entries show up in the activity feed and notifications.
  // Shares the ["reports", id] cache key with the report center, so generating
  // a report invalidates this feed too.
  const reportQueries = useQueries({
    queries: datasets.slice(0, 6).map((d) => ({
      queryKey: ["reports", d.id],
      enabled: signedIn && !!d.id,
      staleTime: 60 * 1000,
      retry: 0,
      queryFn: () => listReports(d.id),
    })),
  });
  const reports = useMemo(
    () => reportQueries.flatMap((q) => (q.data ? normalizeReports(q.data) : [])),
    // Recompute when any report query refetches (dataUpdatedAt changes).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reportQueries.map((q) => q.dataUpdatedAt).join(",")],
  );

  const models = useMemo(() => {
    const seen = new Set<string>();
    return [...backendModels, ...sessionModels].filter((m) => {
      if (seen.has(m.id)) return false;
      seen.add(m.id);
      return true;
    });
  }, [backendModels, sessionModels]);
  const modelCount = models.length > 0 || modelsQuery.data ? models.length : null;

  const activity = useMemo<ActivityItem[]>(() => {
    const items: ActivityItem[] = [];
    for (const d of datasets.slice(0, 10)) {
      items.push({
        key: `ds-${d.id}`,
        icon: FileSpreadsheet,
        title: "Dataset uploaded",
        detail: d.filename || "Unnamed dataset",
        at: d.created_at,
        to: `/datasets/${d.id}`,
      });
    }
    for (const m of models.slice(0, 10)) {
      items.push({
        key: `model-${m.id}`,
        icon: BrainCircuit,
        title: "Model trained",
        detail: m.name,
        at: m.trainedAt,
        to: "/automl",
      });
    }
    for (const r of reports.slice(0, 10)) {
      items.push({
        key: `report-${r.id}`,
        icon: FileText,
        title: "Report generated",
        detail: r.name,
        at: r.createdAt,
        to: "/reports",
      });
    }
    for (const e of localEvents.slice(0, 15)) {
      items.push({
        key: e.id,
        icon: Download,
        title: e.title,
        detail: e.detail ?? "",
        at: e.at,
        ...(e.to ? { to: e.to } : {}),
      });
    }
    return items
      .sort((a, b) => (Date.parse(b.at ?? "") || 0) - (Date.parse(a.at ?? "") || 0))
      .slice(0, 12);
  }, [datasets, models, reports, localEvents]);

  return {
    signedIn,
    datasets,
    datasetsQuery,
    models,
    modelCount,
    activity,
  };
}

function readSessionModels(): SavedModel[] {
  try {
    const raw = localStorage.getItem("autointel.automlModels");
    const parsed = raw ? (JSON.parse(raw) as SavedModel[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
