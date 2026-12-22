import { createFileRoute } from "@tanstack/react-router";
import { SettingsPage } from "@/components/workspace/tool-pages";
import { pageHead } from "@/components/workspace/navigation";
export const Route = createFileRoute("/settings")({
  head: () =>
    pageHead("Workspace settings", "Explore workspace settings in your AutoInsight AI workspace."),
  component: SettingsPage,
});
