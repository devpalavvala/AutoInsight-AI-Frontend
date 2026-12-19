import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/workspace/navigation";
import { DatasetDetails } from "@/components/workspace/datasets/dataset-details";

export const Route = createFileRoute("/datasets/$datasetId")({
  head: () => pageHead("Dataset details", "Inspect a dataset and run profiling or EDA."),
  component: DatasetDetailsRoute,
});

function DatasetDetailsRoute() {
  const { datasetId } = Route.useParams();
  return <DatasetDetails datasetId={datasetId} />;
}
