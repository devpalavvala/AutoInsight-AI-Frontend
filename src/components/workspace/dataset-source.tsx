import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Database, Sparkles } from "lucide-react";
import { getCleanedInfo, getDataset, type CleanedInfo } from "@/lib/api/datasets";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type DatasetVersion = "raw" | "cleaned";

export function datasetVersionLabel(version: DatasetVersion): string {
  return version === "cleaned" ? "Cleaned" : "Original / uncleaned";
}

export function useDatasetVersion(datasetId: string, defaultVersion: DatasetVersion = "raw") {
  const storageKey = `dataset-version:${datasetId}`;
  const [version, setVersionState] = useState<DatasetVersion>(() => {
    if (typeof sessionStorage === "undefined") return defaultVersion;
    return sessionStorage.getItem(storageKey) === "cleaned" ? "cleaned" : defaultVersion;
  });

  useEffect(() => {
    if (!datasetId || typeof sessionStorage === "undefined") return;
    const stored = sessionStorage.getItem(storageKey);
    setVersionState(stored === "cleaned" ? "cleaned" : defaultVersion);
  }, [datasetId, storageKey, defaultVersion]);

  const setVersion = (next: DatasetVersion) => {
    setVersionState(next);
    if (typeof sessionStorage !== "undefined") sessionStorage.setItem(storageKey, next);
  };

  return [version, setVersion] as const;
}

export function DatasetVersionSelector({
  datasetId,
  value,
  onChange,
  hasCleaned,
  loading = false,
}: {
  datasetId: string;
  value: DatasetVersion;
  onChange: (version: DatasetVersion) => void;
  hasCleaned: boolean;
  loading?: boolean;
}) {
  useEffect(() => {
    if (value === "cleaned" && !hasCleaned) onChange("raw");
  }, [value, hasCleaned, onChange]);

  return (
    <div className="dataset-version-selector">
      <Select
        value={value}
        onValueChange={(next) => onChange(next === "cleaned" ? "cleaned" : "raw")}
        disabled={loading}
      >
        <SelectTrigger
          className={`dataset-select ${value ? "has-value" : ""}`}
          aria-label={`Dataset version for ${datasetId}`}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="raw">Original / uncleaned</SelectItem>
          <SelectItem value="cleaned" disabled={!hasCleaned}>
            {hasCleaned ? "Cleaned" : "Cleaned (cleaning required)"}
          </SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

export interface DatasetSource {
  /** True while dataset metadata is loading. */
  loading: boolean;
  /** True when a persisted cleaned dataset exists for this dataset. */
  hasCleaned: boolean;
  cleaned: CleanedInfo;
}

/** Shared dataset-source state — queries the same ["dataset-meta", id] cache
 * entry used by the dataset details page, so cleaning updates propagate. */
export function useDatasetSource(datasetId: string): DatasetSource {
  const query = useQuery({
    queryKey: ["dataset-meta", datasetId],
    queryFn: () => getDataset(datasetId),
    enabled: !!datasetId,
    staleTime: 30 * 1000,
    retry: 1,
  });
  const cleaned = getCleanedInfo(query.data ?? null);
  return {
    loading: !!datasetId && query.isPending,
    hasCleaned: !!cleaned.storagePath,
    cleaned,
  };
}

/** Small badge shown in toolbars: which data version engines will use. */
export function DatasetSourceBadge({
  datasetId,
  version = "raw",
}: {
  datasetId: string;
  version?: DatasetVersion;
}) {
  const { loading, hasCleaned } = useDatasetSource(datasetId);
  if (!datasetId || loading) return null;
  if (version === "cleaned" && !hasCleaned) {
    return <span className="source-badge source-original">Cleaned unavailable</span>;
  }
  return (
    <span
      className={`source-badge ${version === "cleaned" ? "source-cleaned" : "source-original"}`}
    >
      {version === "cleaned" ? <Sparkles size={12} /> : <Database size={12} />}
      {datasetVersionLabel(version)}
    </span>
  );
}
