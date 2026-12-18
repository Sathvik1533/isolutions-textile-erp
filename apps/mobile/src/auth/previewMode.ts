/**
 * T03 preview only. The mock sign-in, the theme switcher and the preview captions exist ONLY in development builds.
 * A release build (where __DEV__ is false) must never let anyone in without the real login, which arrives in T04.
 * Read at call time, not import time, so tests can switch it.
 */
export function isPreviewBuild(): boolean {
  return __DEV__;
}
