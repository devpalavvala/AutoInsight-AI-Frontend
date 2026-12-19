import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/workspace/navigation";
import { DatasetsPage } from "@/components/workspace/datasets/datasets-page";

export const Route = createFileRoute("/datasets")({
  head: () =>
    pageHead("Dataset library", "Upload, organize and inspect your AutoInsight AI datasets."),
  component: DatasetsPage,
});
