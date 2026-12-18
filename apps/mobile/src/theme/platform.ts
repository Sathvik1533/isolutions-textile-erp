/**
 * Platform adapter: the 20% of the design system that differs between iOS and Android.
 * The 80% shared core (tokens, spacing, type, components) lives in @isolutions/design-tokens and is never duplicated here.
 * Spec: docs/DESIGN-SYSTEM.md, "Platform adapter specification". Values marked "proposed" are starting budgets
 * that must be confirmed with release-build measurements on real devices before they are called targets.
 */
import { Platform } from 'react-native';
import { touch } from '@isolutions/design-tokens';

export type SupportedOs = 'ios' | 'android';

export type HapticName = 'primaryTap' | 'toggle' | 'selectionTick' | 'success' | 'error';

/** Plain descriptors, so this file needs no native module. A haptics helper maps them onto expo-haptics. */
export interface HapticDescriptor {
  readonly kind: 'impact' | 'selection' | 'notification';
  readonly style?: 'light' | 'success' | 'error';
}

export interface PlatformAdapter {
  readonly os: SupportedOs;
  /** FlashList `drawDistance`: how far past the viewport rows stay mounted. Lower = less memory. */
  readonly listDrawDistance: number;
  /** Capability only. expo-blur is NOT approved (DECISIONS #56); no screen may import it until that changes. */
  readonly allowBackdropBlur: boolean;
  readonly keyboardDismissMode: 'on-drag' | 'interactive';
  /** Minimum touch target in dp (Android 48) or pt (iOS 44). Reuses the design-token values. */
  readonly minTouchTarget: number;
  /**
   * `maxFontSizeMultiplier` for TIGHT controls only (icon buttons, tab labels, badges).
   * Body text, labels and inputs must keep scaling for accessibility (the login screen is checked at 200%).
   */
  readonly maxFontMultiplier: number;
  readonly hapticMap: Readonly<Record<HapticName, HapticDescriptor>>;
  /** Largest decoded size for list thumbnails, passed to expo-image so one screen cannot spike RAM. */
  readonly imageDecodeCap: { readonly width: number; readonly height: number };
  /** Highest `elevation` allowed on animated or scrolling surfaces. Depth comes from hairlines, not shadows. */
  readonly maxElevation: number;
  /** Reanimated spring for press and entrance motion. */
  readonly springConfig: { readonly damping: number; readonly stiffness: number };
  /** Native left-edge swipe back is available (iOS). Android uses the system back instead. */
  readonly edgeSwipeBack: boolean;
  /** Intercept the hardware or gesture back to close sheets, modals and search before popping a route. */
  readonly interceptHardwareBack: boolean;
  /** Extra clearance above the bottom edge, on top of the safe-area inset (iOS home indicator). */
  readonly safeAreaBottomClearance: number;
  /** Cover sensitive screens with a solid mask when the app is inactive or in the background. */
  readonly maskOnBackground: boolean;
  /** iOS `textContentType` per field kind, for Face ID and iCloud Keychain autofill. Empty on Android. */
  readonly textContentType: Readonly<
    Partial<Record<'username' | 'email' | 'password' | 'oneTimeCode', string>>
  >;
}

const HAPTICS: Readonly<Record<HapticName, HapticDescriptor>> = {
  primaryTap: { kind: 'impact', style: 'light' },
  toggle: { kind: 'impact', style: 'light' },
  selectionTick: { kind: 'selection' },
  success: { kind: 'notification', style: 'success' },
  error: { kind: 'notification', style: 'error' },
};

const SPRING = { damping: 20, stiffness: 280 } as const;

const ANDROID: PlatformAdapter = {
  os: 'android',
  listDrawDistance: 250,
  allowBackdropBlur: false,
  keyboardDismissMode: 'on-drag',
  minTouchTarget: touch.minTargetAndroid,
  maxFontMultiplier: 1.3,
  hapticMap: HAPTICS,
  imageDecodeCap: { width: 200, height: 200 },
  maxElevation: 3,
  springConfig: SPRING, // same as iOS until measured on a low-end phone
  edgeSwipeBack: false,
  interceptHardwareBack: true,
  safeAreaBottomClearance: 0,
  maskOnBackground: true,
  textContentType: {},
};

const IOS: PlatformAdapter = {
  os: 'ios',
  listDrawDistance: 500, // proposed: iOS devices have the memory headroom
  allowBackdropBlur: true,
  keyboardDismissMode: 'interactive',
  minTouchTarget: touch.minTargetIos,
  maxFontMultiplier: 1.3,
  hapticMap: HAPTICS,
  imageDecodeCap: { width: 400, height: 400 }, // proposed
  maxElevation: 3,
  springConfig: SPRING,
  edgeSwipeBack: true,
  interceptHardwareBack: false,
  safeAreaBottomClearance: 16,
  maskOnBackground: true,
  textContentType: {
    username: 'username',
    email: 'emailAddress',
    password: 'password',
    oneTimeCode: 'oneTimeCode',
  },
};

/** Pure lookup. Any OS that is not iOS (Android, web, unknown) gets the conservative Android budgets. */
export function adapterFor(os: string): PlatformAdapter {
  return os === 'ios' ? IOS : ANDROID;
}

/** Reads Platform.OS on every call so tests and rotation of environments never see a stale value. */
export function getPlatformAdapter(): PlatformAdapter {
  return adapterFor(Platform.OS);
}
