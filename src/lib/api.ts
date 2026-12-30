import type { CafeState } from '../types.ts';

// Hold session Bearer token strictly in memory (never localStorage/sessionStorage).
let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  const res = await fetch(url, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;
  if (!res.ok) {
    const errMsg = data?.error || `Request failed (${res.status})`;
    const err = new Error(errMsg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export interface AuthStatus {
  envConfigured: boolean;
  needsSetup: boolean;
}

export interface AuthResponse {
  token: string;
  loginId: string;
  envConfigured: boolean;
}

export const api = {
  getAuthStatus: () => apiFetch<AuthStatus>('/api/auth/status'),
  setupAdmin: (loginId: string, password: string) =>
    apiFetch<AuthResponse>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify({ loginId, password }),
    }),
  login: (loginId: string, password: string) =>
    apiFetch<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ loginId, password }),
    }),
  logout: () => apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  changeCredentials: (currentPassword: string, newLoginId: string, newPassword: string) =>
    apiFetch<{ ok: boolean; loginId: string; token: string }>('/api/auth/change-credentials', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newLoginId, newPassword }),
    }),
  getState: () => apiFetch<CafeState>('/api/state'),
  saveState: (state: CafeState) =>
    apiFetch<{ ok: boolean; updatedAt: string }>('/api/state', {
      method: 'PUT',
      body: JSON.stringify(state),
    }),
  clearTestData: () => apiFetch<CafeState>('/api/state/clear-test-data', { method: 'POST' }),
  resetSampleState: () => apiFetch<CafeState>('/api/state/reset-sample', { method: 'POST' }),
};
