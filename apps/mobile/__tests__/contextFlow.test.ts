import React from 'react';
import { Text, View } from 'react-native';
import { act, render, screen, waitFor } from '@testing-library/react-native';

import { AuthProvider } from '../src/auth/AuthContext';
import { SESSION_STORAGE_KEY, sessionManager } from '../src/auth/sessionManager';
import { contextApi, contextManager, OrgContextProvider, useOrgContext } from '../src/context';
import { mockSecureStore, mockSecureStoreBacking } from '../jest.setup';

const UUID_COMPANY_A = '11111111-1111-4111-8111-111111111111';
const UUID_COMPANY_B = '11111111-1111-4111-8111-222222222222';
const UUID_BRANCH_A = '22222222-2222-4222-8222-111111111111';
const UUID_BRANCH_B = '22222222-2222-4222-8222-222222222222';
const UUID_OUTLET_A = '33333333-3333-4333-8333-111111111111';
const UUID_OUTLET_B = '33333333-3333-4333-8333-222222222222';
const UUID_FY_A = '44444444-4444-4444-8444-111111111111';
const UUID_FY_B = '44444444-4444-4444-8444-222222222222';

function makeFakeJwt(payload: Record<string, unknown>): string {
  const encode = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
  return `${encode({ alg: 'EdDSA', typ: 'at+jwt', kid: 'k1' })}.${encode(payload)}.fakesig`;
}

function jsonResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  const responseHeaders = new Headers({
    'content-type': status >= 400 ? 'application/problem+json' : 'application/json',
    ...headers,
  });
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: responseHeaders,
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    clone() {
      return jsonResponse(status, body, headers);
    },
  } as unknown as Response;
}

function problemResponse(status: number, code: string, requestId = 'req-ctx-1'): Response {
  return jsonResponse(
    status,
    { code, status, request_id: requestId, retryable: status === 503 },
    { 'X-Request-ID': requestId },
  );
}

async function seedAuthenticatedSession(mockFetch: jest.Mock, sid = 'sid-ctx-1') {
  const access = makeFakeJwt({ sid });
  mockFetch.mockResolvedValueOnce(
    jsonResponse(200, {
      access,
      refresh: `ref-${sid}`,
      token_type: 'Bearer',
      expires_in: 300,
    }),
  );
  await sessionManager.login('weaver', 'pw');
  mockFetch.mockClear();
  mockSecureStore.setItemAsync.mockClear();
}

describe('T05.4 context API client & state machine (src/context)', () => {
  const mockFetch = jest.fn();
  let originalFetch: typeof fetch;

  beforeEach(async () => {
    mockSecureStoreBacking.clear();
    jest.clearAllMocks();
    originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    contextManager.resetContextState();
    await sessionManager.logout();
    mockSecureStoreBacking.clear();
    jest.clearAllMocks();
  });

  afterEach(() => {
    contextManager.resetContextState();
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  describe('initial load, memory-only storage, and selected state', () => {
    it('reads GET /api/v1/context on auth ready and keeps selection in memory only (never SecureStore)', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-selected-1');
      mockFetch.mockResolvedValueOnce(
        jsonResponse(200, {
          state: 'selected',
          company: UUID_COMPANY_A,
          branch: UUID_BRANCH_A,
          outlet: UUID_OUTLET_A,
          financial_year: UUID_FY_A,
        }),
      );

      await contextManager.loadInitialContext('sid-selected-1');

      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(String(mockFetch.mock.calls[0][0])).toMatch(/\/api\/v1\/context$/);

      const snap = contextManager.getSnapshot();
      expect(snap.status).toBe('selected');
      expect(snap.selection).toEqual({
        company: UUID_COMPANY_A,
        branch: UUID_BRANCH_A,
        outlet: UUID_OUTLET_A,
        financial_year: UUID_FY_A,
      });

      // Selection must NEVER be written to SecureStore
      expect(mockSecureStore.setItemAsync).not.toHaveBeenCalled();
      const storedValues = Array.from(mockSecureStoreBacking.entries());
      expect(storedValues.every(([k]) => k === SESSION_STORAGE_KEY)).toBe(true);
    });

    it('accepts state: selected with outlet: null when outlets are disabled', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-no-outlets');
      mockFetch.mockResolvedValueOnce(
        jsonResponse(200, {
          state: 'selected',
          company: UUID_COMPANY_A,
          branch: UUID_BRANCH_A,
          outlet: null,
          financial_year: UUID_FY_A,
        }),
      );

      await contextManager.loadInitialContext('sid-no-outlets');

      expect(contextManager.getSnapshot().status).toBe('selected');
      expect(contextManager.getSnapshot().selection?.outlet).toBeNull();
    });
  });

  describe('options walker, auto_selected, skipped, and PUT /api/v1/context', () => {
    it('walks company -> branch -> outlet -> financial_year -> complete with chosen query params only', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-walk-1');

      mockFetch
        .mockResolvedValueOnce(jsonResponse(200, { state: 'none' }))
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'ok',
            level: 'company',
            selected: { company: null, branch: null, outlet: null, financial_year: null },
            auto_selected: [],
            skipped: [],
            options: [
              { id: UUID_COMPANY_A, code: 'C01', name: 'Surat Mills' },
              { id: UUID_COMPANY_B, code: 'C02', name: 'Vapi Dyeing' },
            ],
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'ok',
            level: 'branch',
            selected: { company: UUID_COMPANY_A, branch: null, outlet: null, financial_year: null },
            auto_selected: [],
            skipped: [],
            options: [
              { id: UUID_BRANCH_A, code: 'B01', name: 'Main Plant' },
              { id: UUID_BRANCH_B, code: 'B02', name: 'Unit 2' },
            ],
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'ok',
            level: 'outlet',
            selected: {
              company: UUID_COMPANY_A,
              branch: UUID_BRANCH_A,
              outlet: null,
              financial_year: null,
            },
            auto_selected: [],
            skipped: [],
            options: [
              { id: UUID_OUTLET_A, code: 'O01', name: 'Showroom A' },
              { id: UUID_OUTLET_B, code: 'O02', name: 'Showroom B' },
            ],
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'ok',
            level: 'financial_year',
            selected: {
              company: UUID_COMPANY_A,
              branch: UUID_BRANCH_A,
              outlet: UUID_OUTLET_A,
              financial_year: null,
            },
            auto_selected: [],
            skipped: [],
            options: [
              { id: UUID_FY_A, label: '2025-26', start_date: '2025-04-01', end_date: '2026-03-31' },
              { id: UUID_FY_B, label: '2026-27', start_date: '2026-04-01', end_date: '2027-03-31' },
            ],
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'ok',
            level: 'complete',
            selected: {
              company: UUID_COMPANY_A,
              branch: UUID_BRANCH_A,
              outlet: UUID_OUTLET_A,
              financial_year: UUID_FY_A,
            },
            auto_selected: [],
            skipped: [],
            options: [],
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'selected',
            company: UUID_COMPANY_A,
            branch: UUID_BRANCH_A,
            outlet: UUID_OUTLET_A,
            financial_year: UUID_FY_A,
          }),
        );

      await contextManager.loadInitialContext('sid-walk-1');
      expect(contextManager.getSnapshot().status).toBe('needs_selection');
      expect(contextManager.getSnapshot().currentStep?.level).toBe('company');
      expect(String(mockFetch.mock.calls[1][0])).toMatch(/\/api\/v1\/context\/options$/);

      await contextManager.selectOption('company', UUID_COMPANY_A);
      expect(String(mockFetch.mock.calls[2][0])).toBe(
        `http://127.0.0.1:18000/api/v1/context/options?company=${UUID_COMPANY_A}`,
      );
      expect(contextManager.getSnapshot().currentStep?.level).toBe('branch');

      await contextManager.selectOption('branch', UUID_BRANCH_A);
      expect(String(mockFetch.mock.calls[3][0])).toBe(
        `http://127.0.0.1:18000/api/v1/context/options?company=${UUID_COMPANY_A}&branch=${UUID_BRANCH_A}`,
      );
      expect(contextManager.getSnapshot().currentStep?.level).toBe('outlet');

      await contextManager.selectOption('outlet', UUID_OUTLET_A);
      expect(String(mockFetch.mock.calls[4][0])).toBe(
        `http://127.0.0.1:18000/api/v1/context/options?company=${UUID_COMPANY_A}&branch=${UUID_BRANCH_A}&outlet=${UUID_OUTLET_A}`,
      );
      expect(contextManager.getSnapshot().currentStep?.level).toBe('financial_year');

      await contextManager.selectOption('financial_year', UUID_FY_A);
      expect(String(mockFetch.mock.calls[5][0])).toBe(
        `http://127.0.0.1:18000/api/v1/context/options?company=${UUID_COMPANY_A}&branch=${UUID_BRANCH_A}&outlet=${UUID_OUTLET_A}&financial_year=${UUID_FY_A}`,
      );

      const putCall = mockFetch.mock.calls[6] as [string, RequestInit];
      expect(putCall[0]).toMatch(/\/api\/v1\/context$/);
      expect(putCall[1].method).toBe('PUT');
      expect(JSON.parse(putCall[1].body as string)).toEqual({
        company: UUID_COMPANY_A,
        branch: UUID_BRANCH_A,
        outlet: UUID_OUTLET_A,
        financial_year: UUID_FY_A,
      });

      const snap = contextManager.getSnapshot();
      expect(snap.status).toBe('selected');
      expect(snap.labels).toMatchObject({
        company: 'Surat Mills',
        branch: 'Main Plant',
        outlet: 'Showroom A',
        financial_year: '2025-26',
      });
    });

    it('honors server auto_selected and skipped (outlet: null) without client rule re-implementation', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-skip-1');

      mockFetch
        .mockResolvedValueOnce(jsonResponse(200, { state: 'none' }))
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'ok',
            level: 'financial_year',
            selected: {
              company: UUID_COMPANY_A,
              branch: UUID_BRANCH_A,
              outlet: null,
              financial_year: null,
            },
            auto_selected: ['company', 'branch'],
            skipped: ['outlet'],
            options: [
              { id: UUID_FY_A, label: '2025-26', start_date: '2025-04-01', end_date: '2026-03-31' },
            ],
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'ok',
            level: 'complete',
            selected: {
              company: UUID_COMPANY_A,
              branch: UUID_BRANCH_A,
              outlet: null,
              financial_year: UUID_FY_A,
            },
            auto_selected: ['company', 'branch'],
            skipped: ['outlet'],
            options: [],
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'selected',
            company: UUID_COMPANY_A,
            branch: UUID_BRANCH_A,
            outlet: null,
            financial_year: UUID_FY_A,
          }),
        );

      await contextManager.loadInitialContext('sid-skip-1');
      expect(contextManager.getSnapshot().currentStep?.level).toBe('financial_year');

      await contextManager.selectOption('financial_year', UUID_FY_A);
      expect(String(mockFetch.mock.calls[2][0])).toBe(
        `http://127.0.0.1:18000/api/v1/context/options?company=${UUID_COMPANY_A}&branch=${UUID_BRANCH_A}&financial_year=${UUID_FY_A}`,
      );
      expect(String(mockFetch.mock.calls[2][0])).not.toContain('outlet=');

      const putBody = JSON.parse((mockFetch.mock.calls[3][1] as RequestInit).body as string);
      expect(putBody).toEqual({
        company: UUID_COMPANY_A,
        branch: UUID_BRANCH_A,
        outlet: null,
        financial_year: UUID_FY_A,
      });
      expect(contextManager.getSnapshot().status).toBe('selected');
    });

    it('single-call auto-complete: immediately PUTs /api/v1/context when initial options return level=complete', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-autocomplete-1');

      mockFetch
        .mockResolvedValueOnce(jsonResponse(200, { state: 'none' }))
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'ok',
            level: 'complete',
            selected: {
              company: UUID_COMPANY_A,
              branch: UUID_BRANCH_A,
              outlet: null,
              financial_year: UUID_FY_A,
            },
            auto_selected: ['company', 'branch', 'financial_year'],
            skipped: ['outlet'],
            options: [],
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'selected',
            company: UUID_COMPANY_A,
            branch: UUID_BRANCH_A,
            outlet: null,
            financial_year: UUID_FY_A,
          }),
        );

      await contextManager.loadInitialContext('sid-autocomplete-1');

      expect(contextManager.getSnapshot().status).toBe('selected');
      expect(mockFetch).toHaveBeenCalledTimes(3);
      expect(JSON.parse((mockFetch.mock.calls[2][1] as RequestInit).body as string)).toEqual({
        company: UUID_COMPANY_A,
        branch: UUID_BRANCH_A,
        outlet: null,
        financial_year: UUID_FY_A,
      });
    });
  });

  describe('strict UUID integrity (no client normalization or construction)', () => {
    it('negative: never trims, lowercases, or constructs IDs; passes API IDs verbatim', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-uuid-strict');
      const unnormalizedServerId = '  ABCDEF01-2345-4678-89AB-CDEF01234567 ';

      mockFetch.mockResolvedValueOnce(
        jsonResponse(200, {
          state: 'ok',
          level: 'branch',
          selected: {
            company: unnormalizedServerId,
            branch: null,
            outlet: null,
            financial_year: null,
          },
          auto_selected: [],
          skipped: [],
          options: [],
        }),
      );

      await contextApi.getOptions({ company: unnormalizedServerId });
      const requestedUrl = String(mockFetch.mock.calls[0][0]);
      expect(requestedUrl).toContain(encodeURIComponent(unnormalizedServerId));
      expect(requestedUrl).not.toContain('abcdef01-2345-4678-89ab-cdef01234567');
    });

    it('control: canonical lowercase UUIDs from API responses are preserved verbatim and empty params are omitted', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-uuid-control');
      mockFetch.mockResolvedValueOnce(
        jsonResponse(200, {
          state: 'ok',
          level: 'branch',
          selected: { company: UUID_COMPANY_A, branch: null, outlet: null, financial_year: null },
          auto_selected: [],
          skipped: [],
          options: [{ id: UUID_BRANCH_A, code: 'B01', name: 'Main' }],
        }),
      );

      await contextApi.getOptions({
        company: UUID_COMPANY_A,
        branch: undefined,
        outlet: null,
        financial_year: undefined,
      });

      const requestedUrl = String(mockFetch.mock.calls[0][0]);
      expect(requestedUrl).toBe(
        `http://127.0.0.1:18000/api/v1/context/options?company=${UUID_COMPANY_A}`,
      );
      expect(requestedUrl).not.toContain('branch=');
      expect(requestedUrl).not.toContain('outlet=');
      expect(requestedUrl).not.toContain('financial_year=');
    });
  });

  describe('switchContext, logout reset, and error/recovery matrix', () => {
    it('switchContext sends DELETE /api/v1/context, clears memory, and restarts options({})', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-switch-1');
      mockFetch
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'selected',
            company: UUID_COMPANY_A,
            branch: UUID_BRANCH_A,
            outlet: UUID_OUTLET_A,
            financial_year: UUID_FY_A,
          }),
        )
        .mockResolvedValueOnce(jsonResponse(200, { state: 'none' }))
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'ok',
            level: 'company',
            selected: { company: null, branch: null, outlet: null, financial_year: null },
            auto_selected: [],
            skipped: [],
            options: [{ id: UUID_COMPANY_A, code: 'C01', name: 'Surat Mills' }],
          }),
        );

      await contextManager.loadInitialContext('sid-switch-1');
      expect(contextManager.getSnapshot().status).toBe('selected');

      await contextManager.switchContext();

      expect((mockFetch.mock.calls[1][1] as RequestInit).method).toBe('DELETE');
      expect(String(mockFetch.mock.calls[1][0])).toMatch(/\/api\/v1\/context$/);
      expect(String(mockFetch.mock.calls[2][0])).toMatch(/\/api\/v1\/context\/options$/);
      expect(contextManager.getSnapshot().status).toBe('needs_selection');
      expect(contextManager.getSnapshot().selection).toBeNull();
    });

    it('transitions to no_access when options returns state: no_access', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-no-access');
      mockFetch.mockResolvedValueOnce(jsonResponse(200, { state: 'none' })).mockResolvedValueOnce(
        jsonResponse(200, {
          state: 'no_access',
          level: 'company',
          selected: { company: null, branch: null, outlet: null, financial_year: null },
          auto_selected: [],
          skipped: [],
          options: [],
        }),
      );

      await contextManager.loadInitialContext('sid-no-access');

      expect(contextManager.getSnapshot().status).toBe('no_access');
      expect(contextManager.getSnapshot().selection).toBeNull();
    });

    it('403 CONTEXT_REVOKED on GET /api/v1/context or contextAwareFetch clears selection, sets revokedNotice, and restarts options({})', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-revoked');
      mockFetch
        .mockResolvedValueOnce(problemResponse(403, 'CONTEXT_REVOKED', 'req-rev-1'))
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'ok',
            level: 'company',
            selected: { company: null, branch: null, outlet: null, financial_year: null },
            auto_selected: [],
            skipped: [],
            options: [{ id: UUID_COMPANY_A, code: 'C01', name: 'Surat Mills' }],
          }),
        );

      await contextManager.loadInitialContext('sid-revoked');

      expect(contextManager.getSnapshot().status).toBe('needs_selection');
      expect(contextManager.getSnapshot().revokedNotice).toBe(true);
      expect(contextManager.getSnapshot().selection).toBeNull();

      // Also test contextAwareFetch on protected business endpoint
      mockFetch
        .mockResolvedValueOnce(problemResponse(403, 'CONTEXT_REVOKED', 'req-rev-2'))
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'ok',
            level: 'company',
            selected: { company: null, branch: null, outlet: null, financial_year: null },
            auto_selected: [],
            skipped: [],
            options: [{ id: UUID_COMPANY_B, code: 'C02', name: 'Vapi Dyeing' }],
          }),
        );

      const res = await contextManager.contextAwareFetch('/api/v1/me');
      expect(res.status).toBe(403);
      expect(contextManager.getSnapshot().status).toBe('needs_selection');
      expect(contextManager.getSnapshot().revokedNotice).toBe(true);
      expect(contextManager.getSnapshot().currentStep?.options[0]?.id).toBe(UUID_COMPANY_B);
    });

    it('404 NOT_FOUND on options restarts that level via parentPrefix and sets levelRestartNotice', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-404-level');
      mockFetch
        .mockResolvedValueOnce(jsonResponse(200, { state: 'none' }))
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'ok',
            level: 'branch',
            selected: { company: UUID_COMPANY_A, branch: null, outlet: null, financial_year: null },
            auto_selected: ['company'],
            skipped: [],
            options: [{ id: UUID_BRANCH_A, code: 'B01', name: 'Main Plant' }],
          }),
        )
        // Picking branch returns 404 NOT_FOUND
        .mockResolvedValueOnce(problemResponse(404, 'NOT_FOUND', 'req-404-branch'))
        // Restarting parent prefix (?company=<A>) succeeds with updated branches
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'ok',
            level: 'branch',
            selected: { company: UUID_COMPANY_A, branch: null, outlet: null, financial_year: null },
            auto_selected: ['company'],
            skipped: [],
            options: [{ id: UUID_BRANCH_B, code: 'B02', name: 'Unit 2' }],
          }),
        );

      await contextManager.loadInitialContext('sid-404-level');
      await contextManager.selectOption('branch', UUID_BRANCH_A);

      expect(String(mockFetch.mock.calls[3][0])).toBe(
        `http://127.0.0.1:18000/api/v1/context/options?company=${UUID_COMPANY_A}`,
      );
      const snap = contextManager.getSnapshot();
      expect(snap.status).toBe('needs_selection');
      expect(snap.levelRestartNotice).toBe(true);
      expect(snap.currentStep?.level).toBe('branch');
      expect(snap.currentStep?.options[0]?.id).toBe(UUID_BRANCH_B);
    });

    it('404 loop guard: repeated 404 falls back once to options({}) and stops in error if that also fails', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-404-loop');
      mockFetch
        .mockResolvedValueOnce(jsonResponse(200, { state: 'none' }))
        .mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'ok',
            level: 'branch',
            selected: { company: UUID_COMPANY_A, branch: null, outlet: null, financial_year: null },
            auto_selected: ['company'],
            skipped: [],
            options: [{ id: UUID_BRANCH_A, code: 'B01', name: 'Main Plant' }],
          }),
        )
        // Picking branch -> 404
        .mockResolvedValueOnce(problemResponse(404, 'NOT_FOUND', 'req-404-1'))
        // parentPrefix (?company=...) -> 404
        .mockResolvedValueOnce(problemResponse(404, 'NOT_FOUND', 'req-404-2'))
        // single fallback options({}) -> 404
        .mockResolvedValueOnce(problemResponse(404, 'NOT_FOUND', 'req-404-3'));

      await contextManager.loadInitialContext('sid-404-loop');
      await contextManager.selectOption('branch', UUID_BRANCH_A);

      // Must NOT loop infinitely; total calls = 5
      expect(mockFetch).toHaveBeenCalledTimes(5);
      expect(contextManager.getSnapshot().status).toBe('error');
      expect(contextManager.getSnapshot().error?.retryable).toBe(true);
    });

    it.each([
      {
        label: '503 AUTH_UNAVAILABLE',
        setupMock: (fn: jest.Mock) =>
          fn.mockResolvedValueOnce(problemResponse(503, 'AUTH_UNAVAILABLE', 'req-503-ctx')),
        expectedCode: 'AUTH_UNAVAILABLE',
        expectedRetryable: true,
      },
      {
        label: 'network error',
        setupMock: (fn: jest.Mock) => fn.mockRejectedValueOnce(new TypeError('Network failed')),
        expectedCode: 'NETWORK_ERROR',
        expectedRetryable: true,
      },
      {
        label: '400 VALIDATION_ERROR',
        setupMock: (fn: jest.Mock) =>
          fn.mockResolvedValueOnce(problemResponse(400, 'VALIDATION_ERROR', 'req-400-ctx')),
        expectedCode: 'VALIDATION_ERROR',
        expectedRetryable: false,
      },
      {
        label: '500 INTERNAL_ERROR',
        setupMock: (fn: jest.Mock) =>
          fn.mockResolvedValueOnce(problemResponse(500, 'INTERNAL_ERROR', 'req-500-ctx')),
        expectedCode: 'INTERNAL_ERROR',
        expectedRetryable: true,
      },
    ])(
      'maps $label to status=error with MappedContextError and working retry()',
      async ({ setupMock, expectedCode, expectedRetryable }) => {
        await seedAuthenticatedSession(mockFetch, 'sid-err-matrix');
        setupMock(mockFetch);

        await contextManager.loadInitialContext('sid-err-matrix');

        const errSnap = contextManager.getSnapshot();
        expect(errSnap.status).toBe('error');
        expect(errSnap.error?.code).toBe(expectedCode);
        expect(errSnap.error?.retryable).toBe(expectedRetryable);
        expect(errSnap.error?.requestId.length).toBeGreaterThan(0);

        mockFetch.mockResolvedValueOnce(
          jsonResponse(200, {
            state: 'selected',
            company: UUID_COMPANY_A,
            branch: UUID_BRANCH_A,
            outlet: null,
            financial_year: UUID_FY_A,
          }),
        );

        await contextManager.retry();
        expect(contextManager.getSnapshot().status).toBe('selected');
        expect(contextManager.getSnapshot().error).toBeNull();
      },
    );
  });

  describe('monotonic generation guard & OrgContextProvider lifecycle', () => {
    it('discards stale async GET /api/v1/context response after resetContextState / logout', async () => {
      await seedAuthenticatedSession(mockFetch, 'sid-gen-1');

      let resolveStale!: (res: Response) => void;
      mockFetch.mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveStale = resolve;
          }),
      );

      const pendingLoad = contextManager.loadInitialContext('sid-gen-1');
      await new Promise((r) => setTimeout(r, 10));

      contextManager.resetContextState();
      expect(contextManager.getSnapshot().status).toBe('idle');

      resolveStale(
        jsonResponse(200, {
          state: 'selected',
          company: UUID_COMPANY_A,
          branch: UUID_BRANCH_A,
          outlet: UUID_OUTLET_A,
          financial_year: UUID_FY_A,
        }),
      );
      await pendingLoad;

      expect(contextManager.getSnapshot().status).toBe('idle');
      expect(contextManager.getSnapshot().selection).toBeNull();
    });

    it('outside OrgContextProvider returns managed:false fallback; inside provider auto-loads and resets on logout', async () => {
      function ContextProbe() {
        const ctx = useOrgContext();
        return React.createElement(
          View,
          null,
          React.createElement(Text, { testID: 'ctx-managed' }, String(ctx.managed)),
          React.createElement(Text, { testID: 'ctx-status' }, ctx.status),
          React.createElement(Text, { testID: 'ctx-company' }, ctx.selection?.company ?? 'none'),
        );
      }

      const outside = await render(React.createElement(ContextProbe));
      expect(screen.getByTestId('ctx-managed').props.children).toBe('false');
      expect(screen.getByTestId('ctx-status').props.children).toBe('idle');
      await outside.unmount();

      const access = makeFakeJwt({ sid: 'sid-provider-1' });
      mockSecureStoreBacking.set(
        SESSION_STORAGE_KEY,
        JSON.stringify({
          access,
          refresh: 'ref-provider-1',
          sid: 'sid-provider-1',
          expiresAt: Date.now() + 300_000,
          rotationPending: false,
        }),
      );
      mockFetch.mockResolvedValueOnce(
        jsonResponse(200, {
          state: 'selected',
          company: UUID_COMPANY_A,
          branch: UUID_BRANCH_A,
          outlet: null,
          financial_year: UUID_FY_A,
        }),
      );

      await render(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(OrgContextProvider, null, React.createElement(ContextProbe)),
        ),
      );

      await waitFor(() => {
        expect(screen.getByTestId('ctx-status').props.children).toBe('selected');
      });
      expect(screen.getByTestId('ctx-managed').props.children).toBe('true');
      expect(screen.getByTestId('ctx-company').props.children).toBe(UUID_COMPANY_A);

      mockFetch.mockResolvedValueOnce(jsonResponse(204, ''));
      await act(async () => {
        await sessionManager.logout();
      });

      await waitFor(() => {
        expect(screen.getByTestId('ctx-status').props.children).toBe('idle');
      });
      expect(screen.getByTestId('ctx-company').props.children).toBe('none');
    });
  });
});
