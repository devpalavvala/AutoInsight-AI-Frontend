import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/workspace/navigation";
import { InsightsPage } from "@/components/workspace/insights/insights-page";

export const Route = createFileRoute("/insights")({
  head: () =>
    pageHead(
      "AI Insights",
      "Conversational analysis, dataset evidence and deterministic queries in one workspace.",
    ),
  component: InsightsPage,
});
