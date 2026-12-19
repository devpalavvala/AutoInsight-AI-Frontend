import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/components/workspace/navigation";
import { AuthPage } from "@/components/workspace/auth-page";

export const Route = createFileRoute("/login")({
  head: () => pageHead("Sign in", "Secure access to your AutoInsight AI analytics workspace."),
  component: () => <AuthPage register={false} />,
});
