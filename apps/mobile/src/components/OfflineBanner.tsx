import React, { useCallback, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AlertCircle, Clock, RefreshCw } from 'lucide-react-native';

import { sessionScopedCache } from '@/cache/sessionScopedCache';
import { networkStatusMonitor, type NetworkStatusProvider } from '@/network/resilientFetch';
import { triggerHaptic } from '@/theme/haptics';
import { getPlatformAdapter } from '@/theme/platform';
import { useTheme } from '@/theme/ThemeContext';

const UTC_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function formatWatermarkTime(asOfUtc: string | null | undefined): string | null {
  if (!asOfUtc || typeof asOfUtc !== 'string') {
    return null;
  }
  const parsedMs = Date.parse(asOfUtc);
  if (!Number.isFinite(parsedMs)) {
    return null;
  }
  const date = new Date(parsedMs);
  const now = new Date();
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');

  const sameUtcDay =
    date.getUTCFullYear() === now.getUTCFullYear() &&
    date.getUTCMonth() === now.getUTCMonth() &&
    date.getUTCDate() === now.getUTCDate();

  if (sameUtcDay) {
    return `${hh}:${mm} UTC`;
  }

  const day = String(date.getUTCDate()).padStart(2, '0');
  const month = UTC_MONTHS[date.getUTCMonth()] ?? 'UTC';
  return `${day} ${month} ${hh}:${mm} UTC`;
}

export interface OfflineBannerProps {
  readonly isOffline?: boolean;
  readonly isSlow?: boolean;
  readonly asOfUtc?: string | null;
  readonly onRetry?: () => void;
  readonly testID?: string;
  readonly provider?: NetworkStatusProvider;
}

export function OfflineBanner({
  isOffline,
  isSlow,
  asOfUtc,
  onRetry,
  testID = 'offline-banner',
  provider = networkStatusMonitor,
}: OfflineBannerProps) {
  const { palette, tokens, minTouchTarget } = useTheme();
  const platformAdapter = getPlatformAdapter();

  const subscribeNetwork = useCallback(
    (listener: () => void) => provider.subscribe(listener),
    [provider],
  );
  const getNetworkSnapshot = useCallback(() => provider.getSnapshot(), [provider]);
  const networkSnapshot = useSyncExternalStore(
    subscribeNetwork,
    getNetworkSnapshot,
    getNetworkSnapshot,
  );

  const subscribeCache = useCallback(
    (listener: () => void) => sessionScopedCache.subscribe(listener),
    [],
  );
  const getLatestWatermark = useCallback(() => sessionScopedCache.getLatestWatermark(), []);
  const cachedWatermark = useSyncExternalStore(
    subscribeCache,
    getLatestWatermark,
    getLatestWatermark,
  );

  const effectiveOffline =
    isOffline !== undefined
      ? isOffline
      : networkSnapshot.state === 'offline' || !networkSnapshot.isConnected;

  const effectiveSlow =
    !effectiveOffline &&
    (isSlow !== undefined ? isSlow : networkSnapshot.state === 'slow' || networkSnapshot.isSlow);

  if (!effectiveOffline && !effectiveSlow) {
    return null;
  }

  const rawWatermark = asOfUtc !== undefined ? asOfUtc : cachedWatermark;
  const formattedWatermark = formatWatermarkTime(rawWatermark);

  const message = effectiveOffline
    ? formattedWatermark
      ? `Offline - showing saved data (as of ${formattedWatermark})`
      : 'Offline - no saved data available'
    : 'Connection is slow — still loading...';

  const accentColor = effectiveOffline ? palette.warning : palette.info;
  const Icon = effectiveOffline ? AlertCircle : Clock;

  return (
    <View
      testID={testID}
      accessibilityRole="status"
      accessibilityLiveRegion="polite"
      accessibilityLabel={message}
      style={[
        styles.banner,
        {
          backgroundColor: palette.surfaceRaised,
          borderColor: palette.border,
          borderWidth: tokens.layout.borderWidth,
          borderRadius: tokens.radius.md,
          paddingHorizontal: tokens.spacing.md,
          paddingVertical: tokens.spacing.sm,
          marginHorizontal: tokens.spacing.base,
          marginTop: tokens.spacing.xs,
          marginBottom: tokens.spacing.xs,
          gap: tokens.spacing.sm,
          shadowColor: palette.primary,
          shadowOpacity: tokens.elevation[1].shadowOpacity,
          shadowRadius: tokens.elevation[1].shadowRadius,
          shadowOffset: { width: 0, height: tokens.elevation[1].shadowOffsetY },
          elevation: Math.min(tokens.elevation[1].elevation, platformAdapter.maxElevation),
        },
      ]}
    >
      <View
        style={[
          styles.accentBar,
          {
            backgroundColor: accentColor,
            borderRadius: tokens.radius.pill,
            width: tokens.spacing.xs,
          },
        ]}
      />
      <Icon size={tokens.layout.iconSizeSm} color={accentColor} />
      <Text
        testID={`${testID}-message`}
        style={{
          flex: 1,
          color: palette.text,
          fontSize: tokens.typography.caption.fontSize,
          lineHeight: tokens.typography.caption.lineHeight,
          fontWeight: tokens.typography.bodyStrong.fontWeight,
        }}
      >
        {message}
      </Text>
      {onRetry ? (
        <Pressable
          testID={`${testID}-retry`}
          accessibilityRole="button"
          accessibilityLabel="Retry connection"
          onPress={() => {
            void triggerHaptic('selectionTick');
            onRetry();
          }}
          style={({ pressed }) => ({
            minHeight: minTouchTarget,
            minWidth: minTouchTarget,
            paddingHorizontal: tokens.spacing.md,
            borderRadius: tokens.radius.pill,
            borderWidth: tokens.layout.borderWidth,
            borderColor: palette.border,
            backgroundColor: pressed ? palette.surface : palette.surfaceRaised,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: tokens.spacing.xs,
          })}
        >
          <RefreshCw size={tokens.layout.iconSizeSm} color={palette.accent} />
          <Text
            maxFontSizeMultiplier={platformAdapter.maxFontMultiplier}
            style={{
              color: palette.accent,
              fontSize: tokens.typography.caption.fontSize,
              lineHeight: tokens.typography.caption.lineHeight,
              fontWeight: tokens.typography.bodyStrong.fontWeight,
            }}
          >
            Retry
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  accentBar: {
    alignSelf: 'stretch',
  },
});
