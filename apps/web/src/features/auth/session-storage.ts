import type { EmployeeRole } from '@tour/domain';

export const AUTH_SESSION_STORAGE_KEY = 'tour_auth_session';
export const ACCESS_TOKEN_FRESH_SKEW_MS = 30_000;

export interface StoredAuthEmployee {
  id: string;
  name: string;
  email: string;
  role: EmployeeRole;
}

export interface StoredAuthSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  employee: StoredAuthEmployee;
}

export function parseStoredAuthSession(value: unknown): StoredAuthSession | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const record = value as Partial<StoredAuthSession> & { employee?: Partial<StoredAuthEmployee> };
  if (
    typeof record.accessToken !== 'string' ||
    record.accessToken.trim().length === 0 ||
    typeof record.refreshToken !== 'string' ||
    record.refreshToken.trim().length === 0 ||
    typeof record.expiresAt !== 'string' ||
    Number.isNaN(Date.parse(record.expiresAt)) ||
    !record.employee ||
    typeof record.employee.id !== 'string' ||
    typeof record.employee.name !== 'string' ||
    typeof record.employee.email !== 'string' ||
    typeof record.employee.role !== 'string'
  ) {
    return null;
  }

  return {
    accessToken: record.accessToken,
    refreshToken: record.refreshToken,
    expiresAt: record.expiresAt,
    employee: {
      id: record.employee.id,
      name: record.employee.name,
      email: record.employee.email,
      role: record.employee.role as EmployeeRole,
    },
  };
}

export function isAccessTokenFresh(expiresAt: string, nowMs: number, skewMs = ACCESS_TOKEN_FRESH_SKEW_MS): boolean {
  const expiresAtTime = Date.parse(expiresAt);
  if (Number.isNaN(expiresAtTime)) {
    return false;
  }
  return expiresAtTime - nowMs > skewMs;
}

export function isRejectedRefreshTokenError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return message.includes('Refresh token is missing') || message.includes('Refresh token is invalid');
}

export function shouldClearSessionOnRefreshFailure(input: {
  error: unknown;
  expiresAt: string | null;
  nowMs: number;
}): boolean {
  if (isRejectedRefreshTokenError(input.error)) {
    return true;
  }
  if (input.expiresAt && isAccessTokenFresh(input.expiresAt, input.nowMs)) {
    return false;
  }
  return input.expiresAt == null;
}

export function readAuthSession(): StoredAuthSession | null {
  try {
    const raw = window.localStorage.getItem(AUTH_SESSION_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    return parseStoredAuthSession(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export function writeAuthSession(session: StoredAuthSession): void {
  try {
    window.localStorage.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Private mode or quota failures should not break login.
  }
}

export function clearAuthSession(): void {
  try {
    window.localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage failures while clearing.
  }
}
