import { useAuthStore } from "../stores/authStore";
import type { Session } from "../types/auth";
export type { Session } from "../types/auth";

export interface HealthResponse {
  status: "ok"; service: string; version: string; database: "connected"; timestamp: string;
}
const configuredOrigin = import.meta.env.VITE_API_URL?.trim().replace(/\/+$/, "") ?? "";
export const apiOrigin = configuredOrigin;
export const apiDocsUrl = configuredOrigin ? configuredOrigin + "/docs"
  : import.meta.env.DEV ? "http://127.0.0.1:8000/docs" : window.location.origin + "/docs";
export class ApiError extends Error {
  constructor(public readonly status: number, message: string) { super(message); this.name = "ApiError"; }
}
let refreshing: Promise<boolean> | null = null;
export function refreshSession(): Promise<boolean> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const response = await fetch(configuredOrigin + "/api/auth/refresh", { method: "POST", credentials: "include" });
      if (!response.ok) { useAuthStore.getState().clear(); return false; }
      const session = await response.json() as Session;
      useAuthStore.getState().setSession(session.access_token, session.email);
      return true;
    } catch { useAuthStore.getState().clear(); return false; }
    finally { refreshing = null; }
  })();
  return refreshing;
}
export async function request<T>(path: string, method = "GET", body?: unknown, signal?: AbortSignal, retry = true): Promise<T> {
  const token = useAuthStore.getState().token;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = "Bearer " + token;
  const response = await fetch(configuredOrigin + "/api" + path, {
    method, credentials: "include", headers, signal, body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 401 && token && retry && !path.startsWith("/auth/")) {
    if (await refreshSession()) return request<T>(path, method, body, signal, false);
  }
  if (!response.ok) {
    let detail = "Request failed. Check that the API is running.";
    try {
      const data = await response.json() as { detail?: unknown };
      if (typeof data.detail === "string") detail = data.detail;
      else if (Array.isArray(data.detail)) detail = "Check the form fields and try again.";
    } catch { /* Proxy errors need not be JSON. */ }
    throw new ApiError(response.status, detail);
  }
  return response.json() as Promise<T>;
}
export const apiGet = <T>(path: string, signal?: AbortSignal) => request<T>(path, "GET", undefined, signal);
export const getHealth = (signal?: AbortSignal) => apiGet<HealthResponse>("/health", signal);
export function socketUrl(symbol: string): string {
  const origin = configuredOrigin || window.location.origin;
  return origin.replace(/^http/, "ws") + "/api/ws/market/" + encodeURIComponent(symbol);
}

