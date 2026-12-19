import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/workspace/navigation";
import { AutomlStudio } from "@/components/workspace/automl/automl-studio";

export const Route = createFileRoute("/automl")({
  head: () =>
    pageHead(
      "AutoML studio",
      "Train, compare, explain and predict with your AutoInsight AI models.",
    ),
  component: AutomlStudio,
});
