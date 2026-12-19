import { defineConfig, loadEnv } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";
import { nitro } from "nitro/vite";

// AutoInsight AI — standalone Vite + TanStack Start configuration.
// The FastAPI backend destination is a server-only env var (BACKEND_URL);
// it is never exposed to the browser through VITE_* variables.
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const backendUrl = (env["BACKEND_URL"] ?? process.env["BACKEND_URL"] ?? "").replace(/\/+$/, "");

  const plugins = [
    tailwindcss(),
    tsConfigPaths({ projects: ["./tsconfig.json"] }),
    tanstackStart({
      server: { entry: "server" },
      importProtection: {
        behavior: "error",
        client: { files: ["**/server/**"], specifiers: ["server-only"] },
      },
    }),
  ];

  // Nitro builds the deployable server bundle. NITRO_PRESET selects the target
  // (vercel by default; node-server for a plain Node host, cloudflare-module, …).
  if (command === "build") {
    plugins.push(nitro({ preset: process.env["NITRO_PRESET"] ?? "vercel" }));
  }
  plugins.push(viteReact());

  return {
    plugins,
    resolve: {
      alias: { "@": `${process.cwd()}/src` },
      dedupe: [
        "react",
        "react-dom",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "@tanstack/react-query",
        "@tanstack/query-core",
      ],
    },
    optimizeDeps: {
      include: [
        "react",
        "react-dom",
        "react-dom/client",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
      ],
      ignoreOutdatedRequests: true,
    },
    server: {
      host: "::",
      port: 8080,
      ...(backendUrl
        ? {
            // Same-origin dev proxy → trusted FastAPI backend. Paths are
            // forwarded unchanged (/api/v1/…, /openapi.json).
            proxy: {
              "/api": { target: backendUrl, changeOrigin: true },
              "/openapi.json": { target: backendUrl, changeOrigin: true },
            },
          }
        : {}),
    },
  };
});
