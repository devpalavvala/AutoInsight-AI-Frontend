// Centralized API client for the existing AutoInsight AI FastAPI backend.
//
// All requests use same-origin relative paths (e.g. "/api/v1/..."). The
// browser never sees the backend URL: a server-side proxy (src/server.ts in
// production, the Vite dev proxy locally) forwards them to the trusted
// FastAPI backend configured via the server-only BACKEND_URL env var.
// Only the bearer token is stored client-side (localStorage).

const TOKEN_KEY = "autointel.apiToken";
const REFRESH_KEY = "autointel.refreshToken";
const LEGACY_BASE_URL_KEY = "autointel.apiBaseUrl";

export interface ApiConfig {
  token: string | null;
}

// Drop the legacy user-supplied base URL — the destination is fixed server-side.
if (typeof localStorage !== "undefined") {
  localStorage.removeItem(LEGACY_BASE_URL_KEY);
}

export function getApiConfig(): ApiConfig {
  const token =
    (typeof localStorage !== "undefined" ? localStorage.getItem(TOKEN_KEY)?.trim() : "") || null;
  return { token };
}

/** The API is always reachable at the same origin; sign-in state is what matters. */
export function isApiConfigured(): boolean {
  return true;
}

const AUTH_EVENT = "autointell:auth-changed";

export function setApiConfig(token: string): void {
  if (token.trim()) localStorage.setItem(TOKEN_KEY, token.trim());
  else localStorage.removeItem(TOKEN_KEY);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(AUTH_EVENT));
}

export function setAuthTokens(accessToken: string, refreshToken?: string | null): void {
  setApiConfig(accessToken);
  if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken);
}

export function getRefreshToken(): string | null {
  return (
    (typeof localStorage !== "undefined" ? localStorage.getItem(REFRESH_KEY)?.trim() : "") || null
  );
}

export function clearApiConfig(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(LEGACY_BASE_URL_KEY);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(AUTH_EVENT));
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function authHeaders(init?: RequestInit): Headers {
  const headers = new Headers(init?.headers);
  const { token } = getApiConfig();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init?.body != null && typeof init.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return headers;
}

function errorDetail(response: Response, body: unknown): string {
  if (body && typeof body === "object") {
    const detail = (body as { detail?: unknown }).detail;
    if (typeof detail === "string") return detail;
    if (detail) return JSON.stringify(detail);
  }
  return response.statusText || "Request failed";
}

let refreshPromise: Promise<boolean> | null = null;

/** Exchange the stored refresh token for a new access token. */
function refreshSession(): Promise<boolean> {
  refreshPromise ??= (async () => {
    const refreshToken = getRefreshToken();
    if (!refreshToken) return false;
    try {
      const response = await fetch("/api/v1/auth/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (!response.ok) {
        // Only a definitive auth rejection (400/401/403) means the session is
        // truly dead. Transient failures — cold starts, 5xx, gateway errors —
        // must NOT log the user out; the next request will retry the refresh.
        if ([400, 401, 403].includes(response.status)) {
          clearApiConfig();
        }
        return false;
      }
      const body = (await response.json()) as Record<string, unknown>;
      const nested =
        body["data"] && typeof body["data"] === "object"
          ? (body["data"] as Record<string, unknown>)
          : null;
      const token =
        body["access_token"] ??
        body["accessToken"] ??
        body["token"] ??
        nested?.["access_token"] ??
        nested?.["token"];
      if (typeof token !== "string" || !token) return false;
      const nextRefresh =
        (typeof body["refresh_token"] === "string" && body["refresh_token"]) ||
        (typeof body["refreshToken"] === "string" && body["refreshToken"]) ||
        refreshToken;
      setAuthTokens(token, nextRefresh);
      return true;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export async function apiFetch<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  const doFetch = () => fetch(path, { ...init, headers: authHeaders(init) });
  let response = await doFetch();
  // Access tokens expire — silently refresh once and retry on 401.
  if (response.status === 401 && getRefreshToken() && (await refreshSession())) {
    response = await doFetch();
  }
  if (!response.ok) {
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(response.status, `${response.status} ${errorDetail(response, body)}`);
  }
  const text = await response.text();
  return (text ? JSON.parse(text) : null) as T;
}

export async function apiFetchBlob(path: string): Promise<{ blob: Blob; headers: Headers }> {
  const doFetch = () => fetch(path, { headers: authHeaders() });
  let response = await doFetch();
  if (response.status === 401 && getRefreshToken() && (await refreshSession())) {
    response = await doFetch();
  }
  if (!response.ok) {
    let body: unknown = null;
    try {
      body = await response.clone().json();
    } catch {
      /* binary or empty error body */
    }
    throw new ApiError(response.status, `${response.status} ${errorDetail(response, body)}`);
  }
  return { blob: await response.blob(), headers: response.headers };
}

export interface OpenApiDoc {
  openapi?: string;
  info?: { title?: string; version?: string };
  paths?: Record<string, Record<string, unknown>>;
  components?: { schemas?: Record<string, unknown> };
}

export async function fetchOpenApi(): Promise<OpenApiDoc> {
  const response = await fetch("/openapi.json");
  if (!response.ok)
    throw new ApiError(response.status, `Could not load OpenAPI schema (${response.status})`);
  return (await response.json()) as OpenApiDoc;
}
