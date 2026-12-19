import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/workspace/navigation";
import { ForecastStudio } from "@/components/workspace/forecasting/forecast-studio";

export const Route = createFileRoute("/forecasting")({
  head: () =>
    pageHead(
      "Forecasting studio",
      "Generate time-series forecasts with your AutoInsight AI backend.",
    ),
  component: ForecastStudio,
});
