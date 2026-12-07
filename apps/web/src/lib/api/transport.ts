import { ApiError } from "./types";

const TOKEN_KEY = "dcms.api.token";

export function clinicApiEnabled() {
  return process.env.NEXT_PUBLIC_USE_CLINIC_API === "1";
}

export function getAuthToken() {
  if (typeof window === "undefined") return null;
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token: string) {
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearAuthToken() {
  sessionStorage.removeItem(TOKEN_KEY);
}

type FetchOptions = {
  method?: string;
  auth?: boolean;
  body?: unknown;
};

export async function reloadClinicState(): Promise<void> {
  const { reloadClinicStateFromServer } = await import("./db");
  await reloadClinicStateFromServer();
}

export async function apiFetch<T>(path: string, options: FetchOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (options.auth) {
    const token = getAuthToken();
    if (!token) throw new ApiError(401, "UNAUTHENTICATED");
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(path, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    credentials: "include",
  });

  if (!response.ok) {
    let code = "HTTP_ERROR";
    try {
      const payload = (await response.json()) as { error?: { code?: string } };
      code = payload.error?.code ?? code;
    } catch {
      // ignore
    }
    throw new ApiError(response.status, code);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}