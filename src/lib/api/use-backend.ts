import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchOpenApi, isApiConfigured, type OpenApiDoc } from "./client";
import {
  datasetListEndpoints,
  extractDatasets,
  runEndpoint,
  type DatasetOption,
  type EndpointInfo,
} from "./analysis";
import { listDatasets } from "./datasets";

export interface BackendState {
  configured: boolean;
  doc: OpenApiDoc | undefined;
  openapiPending: boolean;
  openapiError: Error | null;
  datasets: DatasetOption[];
  datasetsPending: boolean;
  datasetListEndpoints: EndpointInfo[];
  refresh: () => void;
}

/** Shared backend state: OpenAPI schema inspection + dataset list discovery. */
export function useBackend(): BackendState {
  const configured = isApiConfigured();
  const openapiQuery = useQuery({
    queryKey: ["openapi"],
    queryFn: fetchOpenApi,
    enabled: configured,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  const doc = openapiQuery.data;
  const listEndpoints = useMemo(() => (doc ? datasetListEndpoints(doc) : []), [doc]);

  const datasetsQuery = useQuery({
    queryKey: ["datasets", listEndpoints.map((e) => e.path).join("|")],
    enabled: configured && !!doc,
    staleTime: Infinity,
    queryFn: async () => {
      for (const ep of listEndpoints.slice(0, 4)) {
        try {
          const payload = await runEndpoint(ep);
          const datasets = extractDatasets(payload);
          if (datasets.length) return { datasets };
        } catch {
          /* try next candidate */
        }
      }
      // Fallback: the verified cloud dataset list endpoint with tolerant
      // response parsing — covers payload shapes OpenAPI sniffing misses.
      try {
        const rows = await listDatasets();
        return {
          datasets: rows.map((r): DatasetOption => ({ id: r.id, label: r.filename || r.id })),
        };
      } catch {
        return { datasets: [] as DatasetOption[] };
      }
    },
  });

  return {
    configured,
    doc,
    openapiPending: openapiQuery.isPending,
    openapiError: openapiQuery.error instanceof Error ? openapiQuery.error : null,
    datasets: datasetsQuery.data?.datasets ?? [],
    datasetsPending: datasetsQuery.isPending,
    datasetListEndpoints: listEndpoints,
    refresh: () => {
      openapiQuery.refetch();
      datasetsQuery.refetch();
    },
  };
}
