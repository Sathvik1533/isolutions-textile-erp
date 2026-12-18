import { ApiClientError, createRequestId, parseProblemResponse } from '../auth/apiClient';
import { sessionManager } from '../auth/sessionManager';
import type {
  ContextGetResponse,
  ContextOptionsParams,
  ContextOptionsResponse,
  ContextSelection,
} from './types';

function requestIdFromResponse(response: Response): string {
  return response.headers.get('x-request-id')?.trim() || createRequestId();
}

async function parseJsonOrThrow<T>(response: Response, label: string): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiClientError({
      status: response.status,
      code: 'INTERNAL_ERROR',
      requestId: requestIdFromResponse(response),
      retryable: true,
      isNetworkError: false,
      message: `Malformed ${label} response`,
    });
  }
}

export function buildContextOptionsPath(params: ContextOptionsParams = {}): string {
  const parts: string[] = [];
  const entries: readonly [string, string | null | undefined][] = [
    ['company', params.company],
    ['branch', params.branch],
    ['outlet', params.outlet],
    ['financial_year', params.financial_year],
  ];

  for (const [key, value] of entries) {
    if (value !== undefined && value !== null && value.length > 0) {
      parts.push(`${key}=${encodeURIComponent(value)}`);
    }
  }

  return parts.length > 0
    ? `/api/v1/context/options?${parts.join('&')}`
    : '/api/v1/context/options';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateContextGetResponse(raw: unknown, response: Response): ContextGetResponse {
  if (!isRecord(raw) || (raw.state !== 'none' && raw.state !== 'selected')) {
    throw new ApiClientError({
      status: response.status,
      code: 'INTERNAL_ERROR',
      requestId: requestIdFromResponse(response),
      retryable: true,
      isNetworkError: false,
      message: 'Invalid context response payload',
    });
  }

  if (raw.state === 'none') {
    return { state: 'none' };
  }

  if (
    typeof raw.company !== 'string' ||
    typeof raw.branch !== 'string' ||
    (raw.outlet !== null && typeof raw.outlet !== 'string') ||
    typeof raw.financial_year !== 'string'
  ) {
    throw new ApiClientError({
      status: response.status,
      code: 'INTERNAL_ERROR',
      requestId: requestIdFromResponse(response),
      retryable: true,
      isNetworkError: false,
      message: 'Invalid selected context payload',
    });
  }

  return {
    state: 'selected',
    company: raw.company,
    branch: raw.branch,
    outlet: raw.outlet,
    financial_year: raw.financial_year,
  };
}

function validateOptionsResponse(raw: unknown, response: Response): ContextOptionsResponse {
  if (
    !isRecord(raw) ||
    (raw.state !== 'ok' && raw.state !== 'no_access') ||
    typeof raw.level !== 'string' ||
    !isRecord(raw.selected) ||
    !Array.isArray(raw.auto_selected) ||
    !Array.isArray(raw.skipped) ||
    !Array.isArray(raw.options)
  ) {
    throw new ApiClientError({
      status: response.status,
      code: 'INTERNAL_ERROR',
      requestId: requestIdFromResponse(response),
      retryable: true,
      isNetworkError: false,
      message: 'Invalid context options response payload',
    });
  }

  return raw as unknown as ContextOptionsResponse;
}

export const contextApi = {
  async getContext(): Promise<ContextGetResponse> {
    const response = await sessionManager.authorizedFetch('/api/v1/context', {
      method: 'GET',
    });

    if (!response.ok) {
      throw await parseProblemResponse(response, requestIdFromResponse(response));
    }

    const body = await parseJsonOrThrow<unknown>(response, 'context');
    return validateContextGetResponse(body, response);
  },

  async getOptions(params: ContextOptionsParams = {}): Promise<ContextOptionsResponse> {
    const path = buildContextOptionsPath(params);
    const response = await sessionManager.authorizedFetch(path, {
      method: 'GET',
    });

    if (!response.ok) {
      throw await parseProblemResponse(response, requestIdFromResponse(response));
    }

    const body = await parseJsonOrThrow<unknown>(response, 'context options');
    return validateOptionsResponse(body, response);
  },

  async putContext(selection: ContextSelection): Promise<ContextGetResponse> {
    const payload: ContextSelection = {
      company: selection.company,
      branch: selection.branch,
      outlet: selection.outlet,
      financial_year: selection.financial_year,
    };

    const response = await sessionManager.authorizedFetch('/api/v1/context', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw await parseProblemResponse(response, requestIdFromResponse(response));
    }

    const body = await parseJsonOrThrow<unknown>(response, 'put context');
    return validateContextGetResponse(body, response);
  },

  async deleteContext(): Promise<{ readonly state: 'none' }> {
    const response = await sessionManager.authorizedFetch('/api/v1/context', {
      method: 'DELETE',
    });

    if (!response.ok && response.status !== 204) {
      throw await parseProblemResponse(response, requestIdFromResponse(response));
    }

    return { state: 'none' };
  },
};
