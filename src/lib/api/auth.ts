import { useQuery } from "@tanstack/react-query";
import { apiFetch, getApiConfig } from "./client";

// Auth operations on the existing FastAPI backend (/api/v1/auth/*).
// Only real schema-documented calls are made here.

interface LoginResponse {
  access_token?: string;
  token?: string;
  accessToken?: string;
  refresh_token?: string;
  refreshToken?: string;
  data?: { access_token?: string; token?: string; refresh_token?: string };
}

function extractToken(body: LoginResponse): string | null {
  return (
    body.access_token ??
    body.token ??
    body.accessToken ??
    body.data?.access_token ??
    body.data?.token ??
    null
  );
}

function extractRefreshToken(body: LoginResponse): string | null {
  return body.refresh_token ?? body.refreshToken ?? body.data?.refresh_token ?? null;
}

export async function login(
  email: string,
  password: string,
): Promise<{ accessToken: string; refreshToken: string | null }> {
  const body = await apiFetch<LoginResponse>("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  const token = extractToken(body ?? {});
  if (!token) throw new Error("Login succeeded but the response contained no access token.");
  return { accessToken: token, refreshToken: extractRefreshToken(body ?? {}) };
}

export async function fetchCurrentUser(): Promise<unknown> {
  return apiFetch("/api/v1/auth/me");
}

/** Current signed-in user, when a token is stored. */
export function useCurrentUser() {
  return useQuery({
    queryKey: ["auth-me"],
    queryFn: fetchCurrentUser,
    enabled: !!getApiConfig().token,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
}

export function userLabel(payload: unknown): {
  name: string;
  fullName: string;
  email: string;
} | null {
  let obj: Record<string, unknown> | null = null;
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    obj = payload as Record<string, unknown>;
    // Unwrap common envelopes: {user: {...}}, {data: {...}}, {user: {user: {...}}}
    for (const key of ["user", "data", "profile", "account"] as const) {
      const inner = obj[key];
      if (inner && typeof inner === "object" && !Array.isArray(inner)) {
        const innerObj = inner as Record<string, unknown>;
        if (innerObj["email"] || innerObj["full_name"] || innerObj["name"]) {
          obj = innerObj;
          break;
        }
      }
    }
  }
  if (!obj) return null;
  const email = typeof obj["email"] === "string" ? (obj["email"] as string) : "";
  const fullName =
    (typeof obj["full_name"] === "string" && (obj["full_name"] as string)) ||
    (typeof obj["name"] === "string" && (obj["name"] as string)) ||
    "";
  const name = fullName || (typeof obj["username"] === "string" ? obj["username"] : "") || email;
  return name || email ? { name, fullName, email } : null;
}

export async function register(
  fullName: string,
  email: string,
  password: string,
): Promise<{
  token: string | null;
  refreshToken: string | null;
  needsVerification: boolean;
}> {
  const body = await apiFetch<LoginResponse>("/api/v1/auth/register", {
    method: "POST",
    body: JSON.stringify({ full_name: fullName, email, password }),
  });
  const token = extractToken(body ?? {});
  return {
    token,
    refreshToken: extractRefreshToken(body ?? {}),
    needsVerification: !token,
  };
}
