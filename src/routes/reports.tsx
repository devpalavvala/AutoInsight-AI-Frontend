import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/workspace/navigation";
import { ReportCenter } from "@/components/workspace/reports/report-center";

export const Route = createFileRoute("/reports")({
  head: () => pageHead("Reports", "Generate, browse and download AutoInsight AI reports."),
  component: ReportCenter,
});
