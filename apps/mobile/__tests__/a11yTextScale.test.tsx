/**
 * MOB-A1: code-level accessibility guards for small screens and large text.
 *
 * LIMIT, stated plainly: Jest has no layout engine. These checks catch rule violations in the
 * source and prove the key screens still render with a 320-wide window and a 2x font scale.
 * They do NOT prove that nothing is cut off on a real phone. That needs a device with the
 * system text size at maximum (see docs/handoff/MOBILE_DEVICE_AND_RELEASE_TEST_PROCEDURE.md).
 */
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { Dimensions, PixelRatio } from 'react-native';
import { render, screen } from '@testing-library/react-native';

import AiStudioTabScreen from '../app/(tabs)/ai';
import { CreditBalanceCard } from '../src/components/CreditBalanceCard';
import { setReportsTransportMode } from '../src/reports/reportsApi';
import { getPlatformAdapter } from '../src/theme/platform';
import { ThemeProvider } from '../src/theme/ThemeContext';

const ROOT = path.resolve(__dirname, '..');

function listSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules') out.push(...listSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

/** The three source rules. Exported shape is tiny on purpose so the negative tests can feed it text. */
export function scanSource(source: string) {
  return {
    disablesFontScaling: /allowFontScaling\s*=\s*\{\s*false\s*\}|allowFontScaling\s*:\s*false/.test(
      source,
    ),
    hardCodedFontCaps: [...source.matchAll(/maxFontSizeMultiplier\s*=\s*\{([^}]*)\}/g)]
      .map((m) => (m[1] ?? '').trim())
      .filter((value) => value !== 'platformAdapter.maxFontMultiplier'),
    hasWideFixedWidth: /\bwidth:\s*(?:[3-9]\d\d|\d{4,})\b/.test(source),
  };
}

const appFiles = listSourceFiles(path.join(ROOT, 'app'));
const srcFiles = listSourceFiles(path.join(ROOT, 'src'));
const allFiles = [...appFiles, ...srcFiles];
const rel = (f: string) => path.relative(ROOT, f);

/**
 * Ratchet: these are the files that cap font growth today (for "tight controls", per
 * src/theme/platform.ts). A new file may not add a cap without this list, and a review, changing.
 * Finding CR-10: several of them hold report data text; see docs/handoff/CLAUDE_REVIEW_FINDINGS.md.
 */
const FILES_THAT_CAP_FONT_GROWTH = [
  'src/components/ContextHeaderBar.tsx',
  'src/components/OfflineBanner.tsx',
  'src/components/ReportGridView.tsx',
  'src/components/ReportGroupTreeView.tsx',
  'src/components/ReportOpenTabsBar.tsx',
  'src/components/ReportResultsView.tsx',
];

describe('MOB-A1 source rules (static)', () => {
  it('scans a real set of files (the guard is not scanning nothing)', () => {
    expect(appFiles.length).toBeGreaterThan(5);
    expect(srcFiles.length).toBeGreaterThan(20);
  });

  it('no file turns font scaling off', () => {
    const offenders = allFiles.filter(
      (f) => scanSource(fs.readFileSync(f, 'utf8')).disablesFontScaling,
    );
    expect(offenders.map(rel)).toEqual([]);
  });

  it('every font-growth cap comes from the platform adapter, never a literal number', () => {
    const offenders = allFiles
      .map((f) => ({ f, caps: scanSource(fs.readFileSync(f, 'utf8')).hardCodedFontCaps }))
      .filter((x) => x.caps.length > 0)
      .map((x) => `${rel(x.f)}: ${x.caps.join(', ')}`);
    expect(offenders).toEqual([]);
  });

  it('only the known tight-control files cap font growth (ratchet)', () => {
    const capping = allFiles
      .filter((f) => /maxFontSizeMultiplier\s*=/.test(fs.readFileSync(f, 'utf8')))
      .map((f) => rel(f).split(path.sep).join('/'))
      .sort();
    expect(capping).toEqual([...FILES_THAT_CAP_FONT_GROWTH].sort());
  });

  it('the adapter cap is a sane number on both platforms (current policy: tight controls only)', () => {
    const cap = getPlatformAdapter().maxFontMultiplier;
    expect(Number.isFinite(cap)).toBe(true);
    expect(cap).toBeGreaterThanOrEqual(1);
  });

  it('no screen or component hard-codes a width of 300 or more (they must fit 320)', () => {
    const offenders = [
      ...appFiles,
      ...srcFiles.filter((f) => !f.endsWith(path.join('theme', 'platform.ts'))),
    ]
      .filter((f) => scanSource(fs.readFileSync(f, 'utf8')).hasWideFixedWidth)
      .map(rel);
    expect(offenders).toEqual([]);
  });
});

describe('MOB-A1 the scanner can fail (negative cases)', () => {
  it('flags allowFontScaling={false} and allowFontScaling: false', () => {
    expect(scanSource('<Text allowFontScaling={false} />').disablesFontScaling).toBe(true);
    expect(scanSource('const p = { allowFontScaling: false };').disablesFontScaling).toBe(true);
    expect(scanSource('<Text allowFontScaling />').disablesFontScaling).toBe(false);
  });

  it('flags a literal font cap but accepts the adapter value', () => {
    expect(scanSource('<Text maxFontSizeMultiplier={1.5} />').hardCodedFontCaps).toEqual(['1.5']);
    expect(
      scanSource('<Text maxFontSizeMultiplier={platformAdapter.maxFontMultiplier} />')
        .hardCodedFontCaps,
    ).toEqual([]);
  });

  it('flags widths of 300 and above, not narrower ones', () => {
    expect(scanSource('style={{ width: 320 }}').hasWideFixedWidth).toBe(true);
    expect(scanSource('style={{ width: 1024 }}').hasWideFixedWidth).toBe(true);
    expect(scanSource('style={{ width: 120 }}').hasWideFixedWidth).toBe(false);
    expect(scanSource("style={{ width: '100%' }}").hasWideFixedWidth).toBe(false);
  });
});

describe('MOB-A1 key screens render with a 320-wide window and 2x text', () => {
  beforeEach(() => {
    setReportsTransportMode('mock');
    jest
      .spyOn(Dimensions, 'get')
      .mockReturnValue({ width: 320, height: 640, scale: 2, fontScale: 2 });
    jest.spyOn(PixelRatio, 'getFontScale').mockReturnValue(2);
  });

  afterEach(() => {
    setReportsTransportMode(null);
    jest.restoreAllMocks();
  });

  it('the AI tab keeps its title, balance card and state banner', async () => {
    await render(
      <ThemeProvider initialMode="light">
        <AiStudioTabScreen />
      </ThemeProvider>,
    );
    expect(await screen.findByText('AI Studio')).toBeTruthy();
    expect(await screen.findByText('15 available')).toBeTruthy();
    expect(screen.getByTestId('ai-empty-state')).toBeTruthy();
  });

  it('the credit balance card announces itself to a screen reader with the right numbers', async () => {
    await render(
      <ThemeProvider initialMode="light">
        <CreditBalanceCard />
      </ThemeProvider>,
    );
    const card = await screen.findByTestId('credit-balance');
    expect(card.props.accessibilityLabel).toBe('AI credits: 15 available');
    expect(card.props.accessible).toBe(true);
  });
});
