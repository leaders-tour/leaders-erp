import { EmployeeRole } from '@tour/domain';
import { describe, expect, it } from 'vitest';
import {
  isAccessTokenFresh,
  parseStoredAuthSession,
  shouldClearSessionOnRefreshFailure,
} from './session-storage';

const NOW = Date.parse('2026-10-26T03:00:00.000Z');

const validSession = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  expiresAt: '2026-10-26T03:30:00.000Z',
  employee: {
    id: 'emp_1',
    name: '대표',
    email: 'ceo@example.com',
    role: EmployeeRole.ADMIN,
  },
};

describe('parseStoredAuthSession', () => {
  it('accepts a complete stored session', () => {
    expect(parseStoredAuthSession(validSession)).toEqual(validSession);
  });

  it('rejects broken or partial storage values', () => {
    expect(parseStoredAuthSession(null)).toBeNull();
    expect(parseStoredAuthSession('{"accessToken":"x"}')).toBeNull();
    expect(parseStoredAuthSession({ ...validSession, refreshToken: '' })).toBeNull();
    expect(parseStoredAuthSession({ ...validSession, expiresAt: 'not-a-date' })).toBeNull();
    expect(parseStoredAuthSession({ ...validSession, employee: { id: 'emp_1' } })).toBeNull();
  });
});

describe('isAccessTokenFresh', () => {
  it('treats tokens inside the 30 second skew as expired', () => {
    expect(isAccessTokenFresh('2026-10-26T03:00:20.000Z', NOW)).toBe(false);
    expect(isAccessTokenFresh('2026-10-26T03:01:00.000Z', NOW)).toBe(true);
  });
});

describe('shouldClearSessionOnRefreshFailure', () => {
  it('keeps a still-valid local session when refresh fails for a network reason', () => {
    expect(
      shouldClearSessionOnRefreshFailure({
        error: new Error('요청에 실패했습니다.'),
        expiresAt: '2026-10-26T03:30:00.000Z',
        nowMs: NOW,
      }),
    ).toBe(false);
  });

  it('keeps an expired local session when refresh fails without a server rejection', () => {
    expect(
      shouldClearSessionOnRefreshFailure({
        error: new Error('Failed to fetch'),
        expiresAt: '2026-10-26T02:50:00.000Z',
        nowMs: NOW,
      }),
    ).toBe(false);
  });

  it('clears only when the server rejects the refresh token', () => {
    expect(
      shouldClearSessionOnRefreshFailure({
        error: new Error('Refresh token is invalid'),
        expiresAt: '2026-10-26T03:30:00.000Z',
        nowMs: NOW,
      }),
    ).toBe(true);
    expect(
      shouldClearSessionOnRefreshFailure({
        error: new Error('Refresh token is missing'),
        expiresAt: null,
        nowMs: NOW,
      }),
    ).toBe(true);
  });
});
