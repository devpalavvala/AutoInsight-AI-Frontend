import { useQuery } from "@tanstack/react-query";
import { apiFetch, getApiConfig } from "./client";

// Auth operations on the existing FastAPI backend (/api/v1/auth/*).
// Only real schema-documented calls are made here.

interface LoginResponse {
  access_token?: string;
  token?: string;
  accessToken?: string;
  data?: { access_token?: string; token?: string };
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

export async function login(email: string, password: string): Promise<string> {
  const body = await apiFetch<LoginResponse>("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  const token = extractToken(body ?? {});
  if (!token) throw new Error("Login succeeded but the response contained no access token.");
  return token;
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

export function userLabel(payload: unknown): { name: string; email: string } | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const obj = payload as Record<string, unknown>;
  const email = typeof obj["email"] === "string" ? (obj["email"] as string) : "";
  const name =
    (typeof obj["full_name"] === "string" && (obj["full_name"] as string)) ||
    (typeof obj["name"] === "string" && (obj["name"] as string)) ||
    email;
  return name || email ? { name, email } : null;
}

export async function register(
  fullName: string,
  email: string,
  password: string,
): Promise<{ token: string | null; needsVerification: boolean }> {
  const body = await apiFetch<LoginResponse>("/api/v1/auth/register", {
    method: "POST",
    body: JSON.stringify({ full_name: fullName, email, password }),
  });
  const token = extractToken(body ?? {});
  return { token, needsVerification: !token };
}
