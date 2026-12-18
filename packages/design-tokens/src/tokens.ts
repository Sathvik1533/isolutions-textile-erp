/**
 * Design tokens for iSolutions.aiii Textile ERP.
 *
 * Status: candidate / unapproved pending O06 (Mama sign-off on palette, logo, and typography).
 * Do not present candidate values as final.
 */

export const TOKEN_STATUS = 'candidate / unapproved pending O06' as const;

export const brand = {
  name: 'iSolutions.aiii',
} as const;

export type ThemeMode = 'system' | 'light' | 'dark';
export type ResolvedThemeMode = 'light' | 'dark';

export interface ColorPalette {
  readonly bg: string;
  readonly surface: string;
  readonly surfaceRaised: string;
  readonly text: string;
  readonly textMuted: string;
  readonly border: string;
  readonly borderFocus: string;
  readonly primary: string;
  readonly onPrimary: string;
  readonly accent: string;
  readonly success: string;
  readonly warning: string;
  readonly danger: string;
  readonly info: string;
  readonly focusRing: string;
}

export const lightPalette: ColorPalette = {
  bg: '#F8F9FA',
  surface: '#FFFFFF',
  surfaceRaised: '#FAFAFA',
  text: '#0F172A',
  textMuted: '#475569',
  border: '#E2E8F0',
  borderFocus: '#2563EB',
  primary: '#0F172A',
  onPrimary: '#FFFFFF',
  accent: '#2563EB',
  success: '#116343',
  warning: '#8A4B00',
  danger: '#B42318',
  info: '#0F5C6E',
  focusRing: '#2563EB',
};

export const darkPalette: ColorPalette = {
  bg: '#0B0F17',
  surface: '#131926',
  surfaceRaised: '#1F242B',
  text: '#F8FAFC',
  textMuted: '#94A3B8',
  border: '#262B37',
  borderFocus: '#38BDF8',
  primary: '#F8FAFC',
  onPrimary: '#0B0F17',
  accent: '#38BDF8',
  success: '#4CD495',
  warning: '#F5B841',
  danger: '#FF7A70',
  info: '#5EC8DE',
  focusRing: '#38BDF8',
};

export const colors: Record<ResolvedThemeMode, ColorPalette> = {
  light: lightPalette,
  dark: darkPalette,
};

export interface TypographyToken {
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly fontWeight: '400' | '600' | '700';
  readonly letterSpacing?: number;
  readonly fontVariant?: readonly 'tabular-nums'[];
}

export const typography = {
  display: {
    fontSize: 32,
    lineHeight: 40,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  title: {
    fontSize: 26,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  heading: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '600',
  },
  body: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '400',
  },
  bodyStrong: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '600',
  },
  caption: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
  },
  numeric: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
} as const satisfies Record<string, TypographyToken>;

export const spacing = {
  scale: [4, 8, 12, 16, 24, 32, 48] as const,
  xs: 4,
  sm: 8,
  md: 12,
  base: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 24,
  pill: 9999,
} as const;

export interface ElevationToken {
  readonly shadowOpacity: number;
  readonly shadowRadius: number;
  readonly shadowOffsetY: number;
  readonly elevation: number;
}

export const elevation = {
  0: { shadowOpacity: 0, shadowRadius: 0, shadowOffsetY: 0, elevation: 0 },
  1: { shadowOpacity: 0.05, shadowRadius: 6, shadowOffsetY: 2, elevation: 1 },
  2: { shadowOpacity: 0.08, shadowRadius: 12, shadowOffsetY: 4, elevation: 2 },
  3: { shadowOpacity: 0.12, shadowRadius: 18, shadowOffsetY: 8, elevation: 3 },
} as const satisfies Record<0 | 1 | 2 | 3, ElevationToken>;

export const motion = {
  fast: 120,
  base: 200,
  slow: 320,
} as const;

export const touch = {
  minTargetIos: 44,
  minTargetAndroid: 48,
} as const;

export const layout = {
  maxFormWidth: 440,
  inputHeight: 56,
  buttonHeight: 56,
  logoSlotHeight: 56,
  logoSlotMaxWidth: 200,
  helperLineHeight: 20,
  smallHeightCollapseThreshold: 560,
  entranceRiseDistance: 8,
  entranceStaggerMs: 40,
  shakeOffset: 4,
  shakeDurationMs: 240,
  skeletonDelayMs: 200,
  borderWidth: 1,
  focusBorderWidth: 1.5,
  iconSizeSm: 18,
  iconSizeMd: 20,
  iconSizeLg: 24,
  brandMarkHeight: 24,
  spinnerSize: 20,
} as const;

export const tokens = {
  status: TOKEN_STATUS,
  brand,
  colors,
  typography,
  spacing,
  radius,
  elevation,
  motion,
  touch,
  layout,
} as const;

export type DesignTokens = typeof tokens;

export function hexToRgb(hex: string): readonly [number, number, number] {
  const normalized = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    throw new Error(`Expected 6-digit hex color, received "${hex}"`);
  }
  const r = Number.parseInt(normalized.slice(0, 2), 16);
  const g = Number.parseInt(normalized.slice(2, 4), 16);
  const b = Number.parseInt(normalized.slice(4, 6), 16);
  return [r, g, b] as const;
}

function linearizeChannel(channel255: number): number {
  const srgb = channel255 / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * linearizeChannel(r) + 0.7152 * linearizeChannel(g) + 0.0722 * linearizeChannel(b);
}

export function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function meetsWcagAA(
  foregroundHex: string,
  backgroundHex: string,
  minimumRatio = 4.5,
): boolean {
  return contrastRatio(foregroundHex, backgroundHex) >= minimumRatio;
}
