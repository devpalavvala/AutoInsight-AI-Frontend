import { createFileRoute, Navigate } from "@tanstack/react-router";
import { Dashboard } from "@/components/workspace/dashboard";
import { pageHead } from "@/components/workspace/navigation";
import { getApiConfig } from "@/lib/api/client";

function IndexRoute() {
  // Signed-out visitors start at the login page; signed-in users see the
  // workspace overview.
  if (!getApiConfig().token) return <Navigate to="/login" />;
  return <Dashboard />;
}

export const Route = createFileRoute("/")({
  head: () =>
    pageHead(
      "Overview",
      "Your intelligent workspace for datasets, automated analysis and machine learning.",
    ),
  component: IndexRoute,
});
