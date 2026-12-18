import React from 'react';
import { Text, View } from 'react-native';
import { act, render, screen, waitFor } from '@testing-library/react-native';

import {
  createOrgSetupService,
  MockOrganizationResolver,
  ORG_SETUP_STORAGE_KEY,
  OrgSetupError,
  OrgSetupProvider,
  orgSetupService,
  orgSetupStorage,
  useOrgSetup,
  type OrganizationInfo,
  type OrganizationResolver,
} from '../src/auth/orgSetup';
import { sessionManager } from '../src/auth/sessionManager';
import { mockSecureStore, mockSecureStoreBacking } from '../jest.setup';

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

describe('T05.4 isolated organization setup module (src/auth/orgSetup)', () => {
  const mockFetch = jest.fn();
  let originalFetch: typeof fetch;

  beforeEach(async () => {
    mockSecureStoreBacking.clear();
    jest.clearAllMocks();
    originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    await sessionManager.logout();
    mockSecureStoreBacking.clear();
    jest.clearAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  describe('MockOrganizationResolver & validation', () => {
    const resolver = new MockOrganizationResolver();

    it('resolves valid synthetic workspace codes (site-a, site-b) and trims outer whitespace', async () => {
      const siteA = await resolver.resolveWorkspaceCode('site-a');
      expect(siteA).toEqual({
        workspaceCode: 'site-a',
        displayName: 'Surat & Textile Demo Org',
        source: 'mock',
      });

      const siteB = await resolver.resolveWorkspaceCode('  site-b\n\t ');
      expect(siteB).toEqual({
        workspaceCode: 'site-b',
        displayName: 'Synthetic Other Org',
        source: 'mock',
      });
    });

    it.each([
      { label: 'empty string', input: '', expectedCode: 'INVALID_WORKSPACE_CODE' },
      { label: 'whitespace only', input: '   \n\t  ', expectedCode: 'INVALID_WORKSPACE_CODE' },
      {
        label: 'over 64 characters',
        input: 'a'.repeat(65),
        expectedCode: 'INVALID_WORKSPACE_CODE',
      },
      { label: 'unknown code', input: 'unknown-mill', expectedCode: 'WORKSPACE_NOT_FOUND' },
      {
        label: 'regional digits (Gujarati)',
        input: 'site-\u0AE7',
        expectedCode: 'WORKSPACE_NOT_FOUND',
      },
      {
        label: 'newline-injected code',
        input: 'site-a\nsite-b',
        expectedCode: 'WORKSPACE_NOT_FOUND',
      },
    ])(
      'negative: rejects $label with a generic non-enumerating error',
      async ({ input, expectedCode }) => {
        let caught: unknown;
        try {
          await resolver.resolveWorkspaceCode(input);
        } catch (err) {
          caught = err;
        }

        expect(caught).toBeInstanceOf(OrgSetupError);
        const orgErr = caught as OrgSetupError;
        expect(orgErr.code).toBe(expectedCode);
        expect(orgErr.message).not.toMatch(/site-a|site-b|surat|synthetic/i);
        expect(orgErr.message.length).toBeGreaterThan(0);
      },
    );

    it('control: valid workspace code still resolves cleanly after rejections', async () => {
      await expect(resolver.resolveWorkspaceCode('site-a')).resolves.toMatchObject({
        workspaceCode: 'site-a',
        source: 'mock',
      });
    });
  });

  describe('orgSetupStorage & orgSetupService persistence', () => {
    it('persists resolved OrganizationInfo to SecureStore under isolutions.org.setup.v1 and restores on reload', async () => {
      expect(ORG_SETUP_STORAGE_KEY).toBe('isolutions.org.setup.v1');
      expect(await orgSetupService.getOrganization()).toBeNull();

      const saved = await orgSetupService.saveOrganization('  site-a  ');
      expect(saved.workspaceCode).toBe('site-a');
      expect(saved.source).toBe('mock');

      expect(mockSecureStore.setItemAsync).toHaveBeenCalledWith(
        'isolutions.org.setup.v1',
        expect.any(String),
        expect.objectContaining({
          keychainAccessible: mockSecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
        }),
      );

      const restored = await orgSetupStorage.readOrganization();
      expect(restored).toEqual(saved);
      expect(await orgSetupService.getOrganization()).toEqual(saved);
    });

    it('updates stored organization on change and removes it on clear', async () => {
      await orgSetupService.saveOrganization('site-a');
      const updated = await orgSetupService.saveOrganization('site-b');
      expect(updated.workspaceCode).toBe('site-b');
      expect(await orgSetupStorage.readOrganization()).toEqual(updated);

      await orgSetupService.clearOrganization();
      expect(mockSecureStore.deleteItemAsync).toHaveBeenCalledWith('isolutions.org.setup.v1');
      expect(await orgSetupService.getOrganization()).toBeNull();
    });

    it('supports replacing OrganizationResolver behind the clean interface', async () => {
      const customResolver: OrganizationResolver = {
        resolveWorkspaceCode: jest.fn(async (code: string): Promise<OrganizationInfo> => ({
          workspaceCode: code.trim(),
          displayName: 'Injected Resolver Org',
          source: 'mock',
        })),
      };

      const customService = createOrgSetupService(customResolver);
      const saved = await customService.saveOrganization(' custom-org ');

      expect(customResolver.resolveWorkspaceCode).toHaveBeenCalledWith(' custom-org ');
      expect(saved).toEqual({
        workspaceCode: 'custom-org',
        displayName: 'Injected Resolver Org',
        source: 'mock',
      });
    });

    it('ignores corrupted SecureStore JSON safely without throwing', async () => {
      mockSecureStoreBacking.set(ORG_SETUP_STORAGE_KEY, '{not-valid-json');
      await expect(orgSetupStorage.readOrganization()).resolves.toBeNull();
    });
  });

  describe('OrgSetupProvider & useOrgSetup', () => {
    function OrgConsumer() {
      const org = useOrgSetup();
      return React.createElement(
        View,
        null,
        React.createElement(Text, { testID: 'org-managed' }, String(org.managed)),
        React.createElement(Text, { testID: 'org-loading' }, String(org.isLoading)),
        React.createElement(
          Text,
          { testID: 'org-code' },
          org.organization?.workspaceCode ?? 'none',
        ),
        React.createElement(Text, { testID: 'org-name' }, org.organization?.displayName ?? 'none'),
      );
    }

    it('outside OrgSetupProvider, useOrgSetup returns unmanaged safe fallback without throwing', async () => {
      await render(React.createElement(OrgConsumer));
      expect(screen.getByTestId('org-managed').props.children).toBe('false');
      expect(screen.getByTestId('org-loading').props.children).toBe('false');
      expect(screen.getByTestId('org-code').props.children).toBe('none');
    });

    it('restores saved organization on mount inside OrgSetupProvider and reacts to save/clear', async () => {
      await orgSetupService.saveOrganization('site-a');

      let latestCtx: ReturnType<typeof useOrgSetup> | null = null;
      function CapturingConsumer() {
        const ctx = useOrgSetup();
        latestCtx = ctx;
        return React.createElement(OrgConsumer);
      }

      await render(
        React.createElement(OrgSetupProvider, null, React.createElement(CapturingConsumer)),
      );

      await waitFor(() => {
        expect(screen.getByTestId('org-loading').props.children).toBe('false');
      });
      expect(screen.getByTestId('org-managed').props.children).toBe('true');
      expect(screen.getByTestId('org-code').props.children).toBe('site-a');
      expect(screen.getByTestId('org-name').props.children).toBe('Surat & Textile Demo Org');

      await act(async () => {
        await latestCtx?.saveOrganization('site-b');
      });
      expect(screen.getByTestId('org-code').props.children).toBe('site-b');

      await act(async () => {
        await latestCtx?.clearOrganization();
      });
      expect(screen.getByTestId('org-code').props.children).toBe('none');
    });
  });

  describe('boundary: sign-in contract remains untouched (no tenant fields)', () => {
    it('sessionManager.login sends only { username, password, device_label } even when org is configured', async () => {
      await orgSetupService.saveOrganization('site-a');
      const access = makeFakeJwt({ sid: 'sid-org-boundary' });
      mockFetch.mockResolvedValueOnce(
        jsonResponse(200, {
          access,
          refresh: 'ref-org-boundary',
          token_type: 'Bearer',
          expires_in: 300,
        }),
      );

      await sessionManager.login('textile_clerk', 'secret-pw', 'Pixel-8');

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      const payload = JSON.parse(init.body as string) as Record<string, unknown>;
      expect(payload).toEqual({
        username: 'textile_clerk',
        password: 'secret-pw',
        device_label: 'Pixel-8',
      });
      expect(Object.keys(payload).sort()).toEqual(['device_label', 'password', 'username']);
    });
  });
});
