import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

/* ---------- same-origin API proxy ----------
 * Forwards /api/* and /openapi.json to the trusted FastAPI backend configured
 * via the server-only BACKEND_URL env var. The destination is never selectable
 * by the client and the backend URL is never exposed to the browser.
 */

const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "host",
  "content-length",
]);

// Only these response headers are forwarded back to the browser — nothing that
// could leak infrastructure details (server headers, redirects internals, etc.).
const FORWARD_RESPONSE_HEADERS = [
  "content-type",
  "content-disposition",
  "content-range",
  "accept-ranges",
  "cache-control",
  "etag",
  "last-modified",
];

function backendBaseUrl(env: unknown): string | null {
  const fromEnv =
    env && typeof env === "object" ? (env as Record<string, unknown>)["BACKEND_URL"] : undefined;
  const fromProcess = typeof process !== "undefined" ? process.env?.["BACKEND_URL"] : undefined;
  const value = typeof fromEnv === "string" && fromEnv ? fromEnv : fromProcess;
  return typeof value === "string" && value.trim() ? value.trim().replace(/\/+$/, "") : null;
}

function isProxyPath(pathname: string): boolean {
  return pathname === "/openapi.json" || pathname === "/api" || pathname.startsWith("/api/");
}

async function proxyToBackend(request: Request, env: unknown): Promise<Response | null> {
  const base = backendBaseUrl(env);
  if (!base) return null;
  const url = new URL(request.url);
  if (!isProxyPath(url.pathname)) return null;

  const target = `${base}${url.pathname}${url.search}`;
  const headers = new Headers();
  request.headers.forEach((value, key) => {
    if (!HOP_BY_HOP.has(key.toLowerCase())) headers.set(key, value);
  });
  headers.delete("host");
  headers.delete("origin");
  headers.delete("referer");

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
      // @ts-expect-error Node/undici requires duplex for streamed request bodies.
      duplex: hasBody ? "half" : undefined,
      redirect: "follow",
    });
  } catch {
    return Response.json(
      { detail: "The analytics backend is unreachable. Please try again later." },
      { status: 502 },
    );
  }

  const responseHeaders = new Headers();
  for (const name of FORWARD_RESPONSE_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
}

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntry: ServerEntry | undefined;

// Cache the loaded module, not the pending import: on Workers a promise shared across
// requests never settles if the request that created it is cancelled.
async function getServerEntry(): Promise<ServerEntry> {
  if (serverEntry) return serverEntry;
  const m = await import("@tanstack/react-start/server-entry");
  serverEntry = (m.default ?? m) as ServerEntry;
  return serverEntry;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

// Hosting compresses every response at the edge. Never compress a body (gzip, brotli,
// CompressionStream) or set content-encoding here or in a server route: the body gets encoded
// twice and renders garbled.
export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const proxied = await proxyToBackend(request, env);
      if (proxied) return proxied;
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
