import { resolveApiBaseUrl } from '../src/auth/apiClient';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildNetworkSecurityConfigXml } = require('../plugins/withDeviceGateNetworkSecurity') as {
  buildNetworkSecurityConfigXml: (deviceGate: boolean) => string;
};

describe('DG1 device-gate network rule', () => {
  const globals = globalThis as { __DEV__?: boolean };
  let originalDev: boolean | undefined;
  let originalUrl: string | undefined;
  let originalGate: string | undefined;

  beforeEach(() => {
    originalDev = globals.__DEV__;
    originalUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
    originalGate = process.env.EXPO_PUBLIC_DEVICE_GATE;
    globals.__DEV__ = false;
  });

  afterEach(() => {
    globals.__DEV__ = originalDev;
    if (originalUrl === undefined) {
      delete process.env.EXPO_PUBLIC_API_BASE_URL;
    } else {
      process.env.EXPO_PUBLIC_API_BASE_URL = originalUrl;
    }
    if (originalGate === undefined) {
      delete process.env.EXPO_PUBLIC_DEVICE_GATE;
    } else {
      process.env.EXPO_PUBLIC_DEVICE_GATE = originalGate;
    }
  });

  describe('Android Network Security Config XML', () => {
    it('normal release build refuses cleartext everywhere (failing control)', () => {
      const xml = buildNetworkSecurityConfigXml(false);
      expect(xml).toContain('<base-config cleartextTrafficPermitted="false" />');
      expect(xml).not.toContain('cleartextTrafficPermitted="true"');
      expect(xml).not.toContain('<domain-config');
    });

    it('DEVICE_GATE=1 build allows cleartext solely to 127.0.0.1 and localhost', () => {
      const xml = buildNetworkSecurityConfigXml(true);
      expect(xml).toContain('<base-config cleartextTrafficPermitted="false" />');
      expect(xml).toContain('<domain-config cleartextTrafficPermitted="true">');
      expect(xml).toContain('<domain includeSubdomains="false">127.0.0.1</domain>');
      expect(xml).toContain('<domain includeSubdomains="false">localhost</domain>');
      expect(xml).not.toContain('includeSubdomains="true"');
    });
  });

  describe('resolveApiBaseUrl in non-dev release builds (__DEV__ = false)', () => {
    it('normal release build refuses http://127.0.0.1:18000 (failing control)', () => {
      delete process.env.EXPO_PUBLIC_DEVICE_GATE;
      process.env.EXPO_PUBLIC_API_BASE_URL = 'http://127.0.0.1:18000';
      expect(() => resolveApiBaseUrl()).toThrow(
        'API base URL must use https:// outside development builds',
      );
    });

    it('DEVICE_GATE=0 build refuses http://127.0.0.1:18000 (failing control)', () => {
      process.env.EXPO_PUBLIC_DEVICE_GATE = '0';
      process.env.EXPO_PUBLIC_API_BASE_URL = 'http://127.0.0.1:18000';
      expect(() => resolveApiBaseUrl()).toThrow(
        'API base URL must use https:// outside development builds',
      );
    });

    it('DEVICE_GATE=1 allows http://127.0.0.1:18000 and http://localhost:18000', () => {
      process.env.EXPO_PUBLIC_DEVICE_GATE = '1';
      process.env.EXPO_PUBLIC_API_BASE_URL = 'http://127.0.0.1:18000/';
      expect(resolveApiBaseUrl()).toBe('http://127.0.0.1:18000');

      process.env.EXPO_PUBLIC_API_BASE_URL = 'http://localhost:18000';
      expect(resolveApiBaseUrl()).toBe('http://localhost:18000');
    });

    it.each([
      'http://192.168.1.5:18000',
      'http://example.com:18000',
      'http://127.0.0.1.evil.com:18000',
      'http://localhost.evil.com:18000',
    ])('DEVICE_GATE=1 still refuses non-loopback %s (failing control)', (badUrl) => {
      process.env.EXPO_PUBLIC_DEVICE_GATE = '1';
      process.env.EXPO_PUBLIC_API_BASE_URL = badUrl;
      expect(() => resolveApiBaseUrl()).toThrow(
        'API base URL must use https:// outside development builds',
      );
    });

    it('DEVICE_GATE=1 refuses a loopback-looking URL with credentials (failing control)', () => {
      process.env.EXPO_PUBLIC_DEVICE_GATE = '1';
      process.env.EXPO_PUBLIC_API_BASE_URL = 'http://localhost@evil.com:18000';
      expect(() => resolveApiBaseUrl()).toThrow('API base URL must not embed credentials');
    });

    it('normal release build still allows https://', () => {
      delete process.env.EXPO_PUBLIC_DEVICE_GATE;
      process.env.EXPO_PUBLIC_API_BASE_URL = 'https://api.example.com/';
      expect(resolveApiBaseUrl()).toBe('https://api.example.com');
    });
  });

  describe('EAS build profiles', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const eas = require('../eas.json') as {
      build: Record<string, { env?: Record<string, string> }>;
    };

    it('only the device-gate profile turns the gate on', () => {
      for (const [name, profile] of Object.entries(eas.build)) {
        const env = profile.env ?? {};
        const on = env.DEVICE_GATE === '1' || env.EXPO_PUBLIC_DEVICE_GATE === '1';
        expect({ name, on }).toEqual({ name, on: name === 'device-gate' });
      }
    });

    it('production pins the gate off explicitly, so a stray shell variable cannot enable it', () => {
      expect(eas.build.production.env).toEqual(
        expect.objectContaining({ DEVICE_GATE: '0', EXPO_PUBLIC_DEVICE_GATE: '0' }),
      );
    });
  });
});
