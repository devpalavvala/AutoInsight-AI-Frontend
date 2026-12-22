import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/analyst")({
  beforeLoad: () => {
    throw redirect({ to: "/insights" });
  },
});
