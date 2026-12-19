import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/workspace/navigation";
import { AssistantPage } from "@/components/workspace/assistant/assistant-page";

export const Route = createFileRoute("/assistant")({
  head: () => pageHead("AI assistant", "Ask questions grounded in your AutoInsight AI datasets."),
  component: AssistantPage,
});
