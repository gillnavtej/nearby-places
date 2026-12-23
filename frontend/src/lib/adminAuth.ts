"use client";
import { ApiError, apiFetch, type Options } from "./api";

let accessToken: string | null = null;
let refreshing: Promise<string | null> | null = null;
const channel = typeof window !== "undefined" && "BroadcastChannel" in window ? new BroadcastChannel("nearby-admin-auth") : null;

// AUTH-5: tabs share fresh access tokens instead of racing to rotate the refresh token.
channel?.addEventListener("message", (e) => {
  if (e.data?.type === "token") accessToken = e.data.token;
  if (e.data?.type === "logout") {
    accessToken = null;
    window.location.href = "/admin/login";
  }
});

export function setAccessToken(token: string | null) {
  accessToken = token;
  if (token) channel?.postMessage({ type: "token", token });
}

async function refresh(): Promise<string | null> {
  if (!refreshing) {
    refreshing = (async () => {
      // Small random delay lets another tab finish and broadcast first.
      await new Promise((r) => setTimeout(r, Math.random() * 150));
      const r = await fetch("/api/auth/refresh", { method: "POST" });
      if (!r.ok) return null;
      const data = await r.json();
      setAccessToken(data.access);
      return data.access as string;
    })().finally(() => {
      setTimeout(() => (refreshing = null), 0);
    });
  }
  return refreshing;
}

function toLogin(reason?: string) {
  const next = encodeURIComponent(window.location.pathname + window.location.search);
  window.location.href = `/admin/login?next=${next}${reason ? `&reason=${reason}` : ""}`;
}

/** Admin API calls: attach token, refresh once on 401, then send to login (AUTH-3, AUTH-7). */
export async function adminFetch<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  if (!accessToken) await refresh();
  try {
    return await apiFetch<T>(path, { ...opts, token: accessToken });
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      const token = await refresh();
      if (!token) {
        toLogin("expired");
        throw e;
      }
      return apiFetch<T>(path, { ...opts, token });
    }
    throw e;
  }
}

export async function login(username: string, password: string) {
  const r = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }) });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new ApiError(r.status, data, Number(r.headers.get("Retry-After")) || undefined);
  setAccessToken(data.access);
  return data.user as { username: string };
}

/** Change password; the route handler stores the new refresh cookie and we keep the new access token. */
export async function changePassword(current: string, next: string, confirm: string) {
  const token = accessToken ?? (await refresh());
  const r = await fetch("/api/auth/change-password", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ current_password: current, new_password: next, new_password_confirm: confirm }),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new ApiError(r.status, data, Number(r.headers.get("Retry-After")) || undefined);
  setAccessToken(data.access);
}

export async function logout() {
  await fetch("/api/auth/logout", { method: "POST", headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {} });
  accessToken = null;
  channel?.postMessage({ type: "logout" });
  window.location.href = "/admin/login";
}

/** Download a protected file (export, error CSV) with the auth header. */
export async function adminDownload(path: string, filename: string) {
  const resp = await adminFetch<Response>(path, { raw: true });
  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
