import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { LucideIcon } from "lucide-react";
import { BrainCircuit, FileSpreadsheet } from "lucide-react";
import { getApiConfig } from "@/lib/api/client";
import { useBackend } from "@/lib/api/use-backend";
import { listDatasets } from "@/lib/api/datasets";
import { discoverAutomlOps, listModels, normalizeModels } from "@/lib/api/automl";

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
  const modelCount = modelsQuery.data ? normalizeModels(modelsQuery.data).length : null;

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
    if (modelsQuery.data) {
      for (const m of normalizeModels(modelsQuery.data).slice(0, 10)) {
        items.push({
          key: `model-${m.id}`,
          icon: BrainCircuit,
          title: "Model trained",
          detail: m.name,
          at: m.trainedAt,
        });
      }
    }
    return items
      .sort((a, b) => (Date.parse(b.at ?? "") || 0) - (Date.parse(a.at ?? "") || 0))
      .slice(0, 12);
  }, [datasets, modelsQuery.data]);

  return {
    signedIn,
    datasets,
    datasetsQuery,
    modelCount,
    activity,
  };
}
