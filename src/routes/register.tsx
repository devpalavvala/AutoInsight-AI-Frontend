import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/workspace/navigation";
import { AuthPage } from "@/components/workspace/auth-page";

export const Route = createFileRoute("/register")({
  head: () =>
    pageHead("Create account", "Secure access to your AutoInsight AI analytics workspace."),
  component: () => <AuthPage register={true} />,
});
