'use client';

import { useCallback } from 'react';
import { localRequest } from './local/backend';
import { LOCAL_MODE, useAppSession } from './session';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function apiFetch<T>(path: string, token: string | undefined, init: RequestInit = {}): Promise<T> {
  if (LOCAL_MODE) return localRequest<T>(path, init);
  const isForm = init.body instanceof FormData;
  const res = await fetch(`${API_URL}/api/v1${path}`, {
    ...init,
    headers: {
      ...(isForm ? {} : { 'content-type': 'application/json' }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
  }).catch(() => {
    throw new ApiError(0, 'Can’t reach the server. Check your connection and try again.');
  });
  // Signed out elsewhere, password changed, or account deleted: the session is over.
  if (res.status === 401 && token) {
    const { signOut } = await import('next-auth/react');
    void signOut({ callbackUrl: '/login' });
    throw new ApiError(401, 'Your session has ended. Sign in again.');
  }
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = Array.isArray(body?.errors) ? body.errors.map((e: { message: string }) => e.message).join(', ') : body?.message;
    throw new ApiError(res.status, (res.status === 429 && !/quota|limit/i.test(String(msg)) ? 'You’re doing that a lot. Wait a little and try again.' : msg) || `Request failed (${res.status})`);
  }
  return body as T;
}

/** Returns a fetcher bound to the current session token. */
export function useApi() {
  const { token } = useAppSession();
  return useCallback(<T,>(path: string, init?: RequestInit) => apiFetch<T>(path, token, init), [token]);
}

export function useToken() {
  const { token, ready, user } = useAppSession();
  // Whose data this browser keeps: the signed-in person, or "local" in the browser edition.
  return { token, ready, owner: LOCAL_MODE ? 'local' : (user?.email ?? '') };
}

/** Triggers a browser download for a presigned (or blob) URL. */
export function download(url: string, fileName: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
