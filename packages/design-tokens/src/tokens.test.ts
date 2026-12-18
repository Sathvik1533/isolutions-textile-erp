import {
  TOKEN_STATUS,
  colors,
  contrastRatio,
  darkPalette,
  elevation,
  lightPalette,
  meetsWcagAA,
  motion,
  radius,
  spacing,
  tokens,
  touch,
  typography,
  type ColorPalette,
} from './tokens';

const REQUIRED_COLOR_KEYS: readonly (keyof ColorPalette)[] = [
  'bg',
  'surface',
  'surfaceRaised',
  'text',
  'textMuted',
  'border',
  'borderFocus',
  'primary',
  'onPrimary',
  'success',
  'warning',
  'danger',
  'info',
  'focusRing',
];

describe('@isolutions/design-tokens', () => {
  it('marks tokens explicitly as candidate pending O06', () => {
    expect(TOKEN_STATUS).toContain('candidate');
    expect(TOKEN_STATUS).toContain('O06');
    expect(tokens.status).toBe(TOKEN_STATUS);
  });

  it('defines complete Light and Dark color palettes with valid 6-digit hex colors', () => {
    for (const mode of ['light', 'dark'] as const) {
      const palette = colors[mode];
      for (const key of REQUIRED_COLOR_KEYS) {
        expect(palette[key]).toMatch(/^#[0-9A-Fa-f]{6}$/);
      }
    }
  });

  it('provides required typography, 4-pt spacing, radii, elevation, motion, and touch scales', () => {
    expect(Object.keys(typography)).toEqual([
      'display',
      'title',
      'heading',
      'body',
      'bodyStrong',
      'caption',
      'numeric',
    ]);
    expect(typography.numeric.fontVariant).toEqual(['tabular-nums']);
    expect(spacing.scale).toEqual([4, 8, 12, 16, 24, 32, 48]);
    expect(radius).toEqual({ sm: 8, md: 12, lg: 24, pill: 9999 });
    expect(Object.keys(elevation)).toEqual(['0', '1', '2', '3']);
    expect(motion).toEqual({ fast: 120, base: 200, slow: 320 });
    expect(touch.minTargetIos).toBeGreaterThanOrEqual(44);
    expect(touch.minTargetAndroid).toBeGreaterThanOrEqual(48);
  });

  it.each([
    ['light', lightPalette],
    ['dark', darkPalette],
  ] as const)(
    'satisfies WCAG 2.2 AA (>= 4.5:1) contrast ratios on %s palette',
    (_mode, palette) => {
      const pairs: readonly [string, string, string][] = [
        ['text on bg', palette.text, palette.bg],
        ['text on surface', palette.text, palette.surface],
        ['textMuted on bg', palette.textMuted, palette.bg],
        ['textMuted on surface', palette.textMuted, palette.surface],
        ['onPrimary on primary', palette.onPrimary, palette.primary],
        ['danger on surface', palette.danger, palette.surface],
        ['success on surface', palette.success, palette.surface],
        ['warning on surface', palette.warning, palette.surface],
        ['info on surface', palette.info, palette.surface],
      ];

      for (const [, fg, bg] of pairs) {
        const ratio = contrastRatio(fg, bg);
        expect(ratio).toBeGreaterThanOrEqual(4.5);
        expect(meetsWcagAA(fg, bg)).toBe(true);
      }
    },
  );

  it('negative safety test: rejects low-contrast foreground/background pairs', () => {
    const lowContrastFg = '#9AA0A6';
    const lightSurface = lightPalette.surface;
    expect(contrastRatio(lowContrastFg, lightSurface)).toBeLessThan(4.5);
    expect(meetsWcagAA(lowContrastFg, lightSurface)).toBe(false);

    const darkLowContrast = '#2C313A';
    expect(contrastRatio(darkLowContrast, darkPalette.surface)).toBeLessThan(4.5);
    expect(meetsWcagAA(darkLowContrast, darkPalette.surface)).toBe(false);
  });
});
