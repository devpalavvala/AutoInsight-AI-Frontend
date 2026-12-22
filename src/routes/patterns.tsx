import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/workspace/navigation";
import { PatternsPage } from "@/components/workspace/patterns/patterns-page";

export const Route = createFileRoute("/patterns")({
  head: () =>
    pageHead("Pattern intelligence", "Detect clusters, anomalies and trends in your datasets."),
  component: PatternsPage,
});
