/**
 * Platform adapter tests. Source of truth: docs/DESIGN-SYSTEM.md, "Platform adapter specification".
 * Android must resolve the exact conservative budgets; iOS must resolve the native capabilities.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Platform } from 'react-native';
import { touch } from '@isolutions/design-tokens';

import { adapterFor, getPlatformAdapter, type PlatformAdapter } from '../src/theme/platform';

/** The conservative ceiling: Android budgets must never be looser than these. */
function withinAndroidBudget(adapter: PlatformAdapter): boolean {
  return (
    adapter.listDrawDistance <= 250 &&
    !adapter.allowBackdropBlur &&
    adapter.imageDecodeCap.width <= 200 &&
    adapter.imageDecodeCap.height <= 200 &&
    adapter.maxElevation <= 3 &&
    adapter.minTouchTarget >= 48
  );
}

describe('platform adapter: Android (legacy and low-RAM budgets)', () => {
  const android = adapterFor('android');

  it('resolves the exact conservative budgets', () => {
    expect(android.os).toBe('android');
    expect(android.listDrawDistance).toBe(250);
    expect(android.allowBackdropBlur).toBe(false);
    expect(android.keyboardDismissMode).toBe('on-drag');
    expect(android.minTouchTarget).toBe(48);
    expect(android.minTouchTarget).toBe(touch.minTargetAndroid);
    expect(android.maxFontMultiplier).toBe(1.3);
    expect(android.imageDecodeCap).toEqual({ width: 200, height: 200 });
    expect(android.maxElevation).toBe(3);
  });

  it('uses the system back, intercepts it for sheets and search, and masks sensitive screens', () => {
    expect(android.edgeSwipeBack).toBe(false);
    expect(android.interceptHardwareBack).toBe(true);
    expect(android.maskOnBackground).toBe(true);
    expect(android.safeAreaBottomClearance).toBe(0);
  });

  it('has no iOS autofill types', () => {
    expect(android.textContentType).toEqual({});
  });

  it('stays within the Android budget', () => {
    expect(withinAndroidBudget(android)).toBe(true);
  });
});

describe('platform adapter: iOS (native capabilities)', () => {
  const ios = adapterFor('ios');

  it('resolves the native capabilities', () => {
    expect(ios.os).toBe('ios');
    expect(ios.keyboardDismissMode).toBe('interactive');
    expect(ios.minTouchTarget).toBe(44);
    expect(ios.minTouchTarget).toBe(touch.minTargetIos);
    expect(ios.maxFontMultiplier).toBe(1.3);
    expect(ios.edgeSwipeBack).toBe(true);
    expect(ios.interceptHardwareBack).toBe(false);
    expect(ios.safeAreaBottomClearance).toBe(16);
    expect(ios.maskOnBackground).toBe(true);
    expect(ios.allowBackdropBlur).toBe(true);
    expect(ios.springConfig).toEqual({ damping: 20, stiffness: 280 });
  });

  it('maps haptics to Taptic Engine semantics', () => {
    expect(ios.hapticMap.primaryTap).toEqual({ kind: 'impact', style: 'light' });
    expect(ios.hapticMap.toggle).toEqual({ kind: 'impact', style: 'light' });
    expect(ios.hapticMap.selectionTick).toEqual({ kind: 'selection' });
    expect(ios.hapticMap.success).toEqual({ kind: 'notification', style: 'success' });
    expect(ios.hapticMap.error).toEqual({ kind: 'notification', style: 'error' });
  });

  it('maps credential inputs for Face ID and iCloud Keychain autofill', () => {
    expect(ios.textContentType).toEqual({
      username: 'username',
      email: 'emailAddress',
      password: 'password',
      oneTimeCode: 'oneTimeCode',
    });
  });

  it('NEGATIVE CONTROL: the iOS values violate the Android budget, so the budget check can fail', () => {
    expect(withinAndroidBudget(ios)).toBe(false);
  });
});

describe('platform adapter: resolution', () => {
  it('an unknown OS such as web gets the conservative Android budgets', () => {
    expect(adapterFor('web')).toBe(adapterFor('android'));
    expect(adapterFor('')).toBe(adapterFor('android'));
  });

  it('follows Platform.OS at call time', () => {
    const android = jest.replaceProperty(Platform, 'OS', 'android');
    expect(getPlatformAdapter().os).toBe('android');
    expect(getPlatformAdapter().listDrawDistance).toBe(250);
    android.restore();
    const ios = jest.replaceProperty(Platform, 'OS', 'ios');
    expect(getPlatformAdapter().os).toBe('ios');
    expect(getPlatformAdapter().keyboardDismissMode).toBe('interactive');
    ios.restore();
  });
});

describe('build configuration (app.json)', () => {
  const config = JSON.parse(readFileSync(join(__dirname, '..', 'app.json'), 'utf8')) as {
    expo: {
      name: string;
      userInterfaceStyle: string;
      android?: { softwareKeyboardLayoutMode?: string };
    };
  };

  it('resizes the window for the software keyboard so inputs never hide on small phones', () => {
    expect(config.expo.android?.softwareKeyboardLayoutMode).toBe('resize');
  });

  it('names the app iSolutions.aiii', () => {
    expect(config.expo.name).toBe('iSolutions.aiii');
  });

  it('CONTROL: follows the system light or dark setting', () => {
    expect(config.expo.userInterfaceStyle).toBe('automatic');
  });
});
