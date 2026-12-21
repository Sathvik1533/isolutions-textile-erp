import { ApiClientError, createRequestId } from '../auth/apiClient';
import { getReportsTransportMode, performLiveGet } from '../reports/reportsApi';

/**
 * The tenant's shared AI credit wallet (T19). Whole credits, not money. One wallet for all four
 * products (OD-12): the phone only reads it and never decides who may spend.
 * Contract: PR #77 `BillingWallet` (this branch's TEMP contract still shows the superseded model).
 */
export interface CreditWallet {
  readonly credits: number;
  readonly reserved: number;
  readonly available: number;
}

export const WALLET_PATH = '/api/v1/billing/wallet';

// Synthetic balance for dev mock mode only (the one-time 15 free credits); release builds are live.
const MOCK_WALLET: CreditWallet = { credits: 15, reserved: 0, available: 15 };

/** Trust boundary: a malformed balance is rejected rather than shown, so no wrong number appears. */
export function parseWallet(raw: unknown): CreditWallet | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { credits, reserved, available } = raw as Record<string, unknown>;
  if (
    !Number.isSafeInteger(credits) ||
    !Number.isSafeInteger(reserved) ||
    !Number.isSafeInteger(available)
  ) {
    return null;
  }
  const w = { credits, reserved, available } as CreditWallet;
  if (w.reserved < 0 || w.available !== w.credits - w.reserved) return null;
  return w;
}

/** Never cached: the server sends `no-store`, and an old balance would mislead. */
export async function getWallet(signal?: AbortSignal): Promise<CreditWallet> {
  if (getReportsTransportMode() === 'mock') return MOCK_WALLET;
  const res = await performLiveGet<unknown>(WALLET_PATH, 'credit wallet', signal);
  const wallet = parseWallet(res.data);
  if (!wallet) {
    throw new ApiClientError({
      status: 200,
      code: 'INTERNAL_ERROR',
      requestId: createRequestId(),
      retryable: true,
      isNetworkError: false,
      message: 'Malformed credit wallet response',
    });
  }
  return wallet;
}
