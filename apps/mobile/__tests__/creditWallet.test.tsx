/**
 * M4: read-only AI credit balance from the shared wallet (T19 contract, PR #77).
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';

import AiStudioTabScreen from '../app/(tabs)/ai';
import { sessionManager } from '../src/auth/sessionManager';
import { getWallet, parseWallet, WALLET_PATH } from '../src/billing/walletApi';
import { CreditBalanceCard } from '../src/components/CreditBalanceCard';
import { contextManager } from '../src/context';
import { networkStatusMonitor } from '../src/network/resilientFetch';
import { setReportsTransportMode } from '../src/reports/reportsApi';
import { ThemeProvider } from '../src/theme/ThemeContext';
import { mockSecureStoreBacking } from '../jest.setup';
import { makeFakeJwt } from './auth.test';

jest.setTimeout(20_000);

const SELECTED_CONTEXT = {
  state: 'selected',
  company: '44444444-4444-4444-8444-444444444444',
  branch: '55555555-5555-4555-8555-555555555555',
  outlet: null,
  financial_year: '66666666-6666-4666-8666-666666666666',
};

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json', 'x-request-id': 'req-wallet-1' }),
    json: async () => body,
    text: async () => JSON.stringify(body),
    clone() {
      return jsonResponse(status, body);
    },
  } as unknown as Response;
}

const mockFetch = jest.fn();
let originalFetch: typeof fetch;

/** Live server: context selected, wallet answered by `wallet`. */
function serve(wallet: () => Promise<Response>) {
  mockFetch.mockImplementation((url: string) => {
    if (String(url).endsWith('/api/v1/context')) {
      return Promise.resolve(jsonResponse(200, SELECTED_CONTEXT));
    }
    if (String(url).endsWith(WALLET_PATH)) return wallet();
    return Promise.resolve(jsonResponse(204, ''));
  });
}

const walletCalls = () =>
  mockFetch.mock.calls.filter(([url]) => String(url).endsWith(WALLET_PATH)).length;

const renderWithTheme = (node: React.ReactElement) => render(<ThemeProvider>{node}</ThemeProvider>);

beforeEach(async () => {
  originalFetch = globalThis.fetch;
  globalThis.fetch = mockFetch as unknown as typeof fetch;
  mockFetch.mockReset();
  mockSecureStoreBacking.clear();
  contextManager.resetContextState();
  await sessionManager.logout();
  networkStatusMonitor.reset();
  setReportsTransportMode('live');
  mockFetch.mockResolvedValueOnce(
    jsonResponse(200, {
      access: makeFakeJwt({ sid: 'sid-wallet', seq: 1 }),
      refresh: 'ref-wallet',
      token_type: 'Bearer',
      expires_in: 300,
    }),
  );
  await sessionManager.login('member', 'pw');
  mockFetch.mockReset();
});

afterEach(() => {
  setReportsTransportMode(null);
  globalThis.fetch = originalFetch;
});

describe('parseWallet (trust boundary)', () => {
  it('accepts whole-credit balances where available = credits - reserved', () => {
    expect(parseWallet({ credits: 15, reserved: 0, available: 15 })).toEqual({
      credits: 15,
      reserved: 0,
      available: 15,
    });
    expect(parseWallet({ credits: 15, reserved: 3, available: 12 })).not.toBeNull();
  });

  it.each([
    ['null', null],
    ['array', []],
    ['missing field', { credits: 15, reserved: 0 }],
    ['number as text', { credits: '15', reserved: 0, available: 15 }],
    ['fraction (money-style)', { credits: 15.5, reserved: 0, available: 15.5 }],
    ['negative reserved', { credits: 15, reserved: -1, available: 16 }],
    ['inconsistent available', { credits: 15, reserved: 2, available: 15 }],
    ['superseded money model', { available_amount: '15.00', currency: 'INR' }],
  ])('rejects %s', (_label, raw) => {
    expect(parseWallet(raw)).toBeNull();
  });
});

describe('getWallet', () => {
  it('reads the shared wallet endpoint', async () => {
    serve(() => Promise.resolve(jsonResponse(200, { credits: 15, reserved: 2, available: 13 })));
    await expect(getWallet()).resolves.toEqual({ credits: 15, reserved: 2, available: 13 });
    expect(walletCalls()).toBe(1);
  });

  it('rejects a malformed balance instead of showing it', async () => {
    serve(() => Promise.resolve(jsonResponse(200, { credits: 15, reserved: 0, available: 99 })));
    await expect(getWallet()).rejects.toMatchObject({ code: 'INTERNAL_ERROR' });
  });

  it('never serves an old balance when the network is lost (no cache)', async () => {
    serve(() => Promise.resolve(jsonResponse(200, { credits: 15, reserved: 0, available: 15 })));
    await getWallet();
    serve(() => Promise.reject(new TypeError('Network request failed')));
    await expect(getWallet()).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  });

  it('dev mock mode returns the synthetic 15 free credits without a network call', async () => {
    setReportsTransportMode('mock');
    await expect(getWallet()).resolves.toEqual({ credits: 15, reserved: 0, available: 15 });
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe('CreditBalanceCard', () => {
  it('shows the available credits and what running tasks hold', async () => {
    serve(() => Promise.resolve(jsonResponse(200, { credits: 15, reserved: 3, available: 12 })));
    await renderWithTheme(<CreditBalanceCard />);
    expect(await screen.findByText('12 available')).toBeTruthy();
    expect(screen.getByText('3 in use by running tasks')).toBeTruthy();
  });

  it('shows an error with Retry, and Retry loads the balance', async () => {
    serve(() => Promise.resolve(jsonResponse(503, { code: 'AUTH_UNAVAILABLE' })));
    await renderWithTheme(<CreditBalanceCard />);
    expect(await screen.findByTestId('credit-balance-error', {}, { timeout: 15_000 })).toBeTruthy();

    serve(() => Promise.resolve(jsonResponse(200, { credits: 15, reserved: 0, available: 15 })));
    await fireEvent.press(screen.getByText('Retry'));
    expect(await screen.findByText('15 available')).toBeTruthy();
    expect(screen.queryByText(/in use by running tasks/)).toBeNull();
  });

  it('the AI tab shows the balance and keeps its existing empty state', async () => {
    setReportsTransportMode('mock');
    await renderWithTheme(<AiStudioTabScreen />);
    expect(await screen.findByText('15 available')).toBeTruthy();
    expect(screen.getByTestId('ai-empty-state')).toBeTruthy();
  });
});
