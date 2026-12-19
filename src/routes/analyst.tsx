import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/workspace/navigation";
import { AnalystPage } from "@/components/workspace/analyst/analyst-page";

export const Route = createFileRoute("/analyst")({
  head: () =>
    pageHead(
      "AI Analyst",
      "Conversational dataset analysis powered by your AutoInsight AI backend.",
    ),
  component: AnalystPage,
});
