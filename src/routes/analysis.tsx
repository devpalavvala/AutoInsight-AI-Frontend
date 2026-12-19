import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/workspace/navigation";
import { AnalysisWorkspace } from "@/components/workspace/analysis/analysis-workspace";

export const Route = createFileRoute("/analysis")({
  head: () =>
    pageHead(
      "Data analysis",
      "Run automated data analysis against your connected AutoInsight AI datasets.",
    ),
  component: AnalysisWorkspace,
});
