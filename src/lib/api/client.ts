// Centralized API client for the existing AutoInsight AI FastAPI backend.
//
// All requests use same-origin relative paths (e.g. "/api/v1/..."). The
// browser never sees the backend URL: a server-side proxy (src/server.ts in
// production, the Vite dev proxy locally) forwards them to the trusted
// FastAPI backend configured via the server-only BACKEND_URL env var.
// Only the bearer token is stored client-side (localStorage).

const TOKEN_KEY = "autointel.apiToken";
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

export function setApiConfig(token: string): void {
  if (token.trim()) localStorage.setItem(TOKEN_KEY, token.trim());
  else localStorage.removeItem(TOKEN_KEY);
}

export function clearApiConfig(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(LEGACY_BASE_URL_KEY);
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

export async function apiFetch<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...init, headers: authHeaders(init) });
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
  const response = await fetch(path, { headers: authHeaders() });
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
