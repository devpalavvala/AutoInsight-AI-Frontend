import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/workspace/navigation";
import { VisualizationStudio } from "@/components/workspace/visualizations/viz-studio";

export const Route = createFileRoute("/visualizations")({
  head: () =>
    pageHead(
      "Visualization studio",
      "Generate interactive charts from your connected AutoInsight AI datasets.",
    ),
  component: VisualizationStudio,
});
