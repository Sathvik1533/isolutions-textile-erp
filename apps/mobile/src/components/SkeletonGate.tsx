import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/ThemeContext';

export type SkeletonVariant = 'form' | 'list' | 'notice' | 'screen';

export interface SkeletonGateProps {
  readonly loading: boolean;
  readonly testID?: string;
  readonly variant?: SkeletonVariant;
  readonly children?: React.ReactNode;
}

const FULL_WIDTH_PERCENT = '100%';
const EYEBROW_WIDTH_PERCENT = '38%';
const HEADING_WIDTH_PERCENT = '68%';
const SUBTITLE_WIDTH_PERCENT = '84%';
const PULSE_MIN_OPACITY = 0.55;
const PULSE_FULL_OPACITY = 1;
const REPEAT_FOREVER = -1;

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  container: {
    flex: 1,
    justifyContent: 'center',
  },
  column: {
    width: FULL_WIDTH_PERCENT,
    alignSelf: 'center',
  },
});

function SkeletonBlocks({ variant }: { readonly variant: SkeletonVariant }) {
  const { palette, tokens } = useTheme();

  return (
    <View
      style={{
        paddingHorizontal: tokens.spacing.lg,
        paddingTop: tokens.spacing.lg,
        paddingBottom: tokens.spacing.xl,
      }}
    >
      <View
        style={[styles.column, { maxWidth: tokens.layout.maxFormWidth, gap: tokens.spacing.base }]}
      >
        <View style={{ gap: tokens.spacing.sm }}>
          <View
            style={{
              width: EYEBROW_WIDTH_PERCENT,
              height: tokens.typography.caption.lineHeight,
              borderRadius: tokens.radius.sm,
              backgroundColor: palette.border,
            }}
          />
          <View
            style={{
              width: HEADING_WIDTH_PERCENT,
              height: tokens.typography.title.lineHeight,
              borderRadius: tokens.radius.sm,
              backgroundColor: palette.border,
            }}
          />
          <View
            style={{
              width: SUBTITLE_WIDTH_PERCENT,
              height: tokens.typography.body.lineHeight,
              borderRadius: tokens.radius.sm,
              backgroundColor: palette.surfaceRaised,
            }}
          />
        </View>

        {variant === 'form' ? (
          <View style={{ gap: tokens.spacing.base, marginTop: tokens.spacing.sm }}>
            <View
              style={{
                width: FULL_WIDTH_PERCENT,
                height: tokens.layout.inputHeight,
                borderRadius: tokens.radius.pill,
                backgroundColor: palette.surfaceRaised,
                borderWidth: tokens.layout.borderWidth,
                borderColor: palette.border,
              }}
            />
            <View
              style={{
                width: FULL_WIDTH_PERCENT,
                height: tokens.layout.buttonHeight,
                borderRadius: tokens.radius.pill,
                backgroundColor: palette.border,
              }}
            />
          </View>
        ) : null}

        {variant === 'list' || variant === 'screen' ? (
          <View style={{ gap: tokens.spacing.md, marginTop: tokens.spacing.sm }}>
            <View
              style={{
                width: FULL_WIDTH_PERCENT,
                height: tokens.layout.buttonHeight,
                borderRadius: tokens.radius.md,
                backgroundColor: palette.surfaceRaised,
                borderWidth: tokens.layout.borderWidth,
                borderColor: palette.border,
              }}
            />
            <View
              style={{
                width: FULL_WIDTH_PERCENT,
                height: tokens.layout.buttonHeight,
                borderRadius: tokens.radius.md,
                backgroundColor: palette.surfaceRaised,
                borderWidth: tokens.layout.borderWidth,
                borderColor: palette.border,
              }}
            />
            <View
              style={{
                width: FULL_WIDTH_PERCENT,
                height: tokens.layout.buttonHeight,
                borderRadius: tokens.radius.md,
                backgroundColor: palette.surfaceRaised,
                borderWidth: tokens.layout.borderWidth,
                borderColor: palette.border,
              }}
            />
          </View>
        ) : null}

        {variant === 'notice' ? (
          <View style={{ gap: tokens.spacing.base, marginTop: tokens.spacing.sm }}>
            <View
              style={{
                width: FULL_WIDTH_PERCENT,
                height: tokens.layout.logoSlotHeight,
                borderRadius: tokens.radius.md,
                backgroundColor: palette.surfaceRaised,
                borderWidth: tokens.layout.borderWidth,
                borderColor: palette.border,
              }}
            />
            <View
              style={{
                width: FULL_WIDTH_PERCENT,
                height: tokens.layout.buttonHeight,
                borderRadius: tokens.radius.pill,
                backgroundColor: palette.border,
              }}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

export function SkeletonGate({ loading, testID, variant = 'screen', children }: SkeletonGateProps) {
  const { palette, tokens } = useTheme();
  const [epoch, setEpoch] = useState(0);
  const [readyEpoch, setReadyEpoch] = useState(-1);
  const [prevLoading, setPrevLoading] = useState(loading);

  if (loading !== prevLoading) {
    setPrevLoading(loading);
    if (loading) {
      setEpoch((prev) => prev + 1);
    }
  }

  const visible = loading && readyEpoch === epoch;

  useEffect(() => {
    if (!loading) {
      return;
    }

    const activeEpoch = epoch;
    const timer = setTimeout(() => {
      setReadyEpoch(activeEpoch);
    }, tokens.layout.skeletonDelayMs);

    return () => {
      clearTimeout(timer);
    };
  }, [loading, epoch, tokens.layout.skeletonDelayMs]);

  if (!loading) {
    return <>{children ?? null}</>;
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: palette.bg }]}>
      {visible ? (
        <SkeletonPulseContainer testID={testID}>
          <SkeletonBlocks variant={variant} />
        </SkeletonPulseContainer>
      ) : null}
    </SafeAreaView>
  );
}

function SkeletonPulseContainer({
  testID,
  children,
}: {
  readonly testID?: string;
  readonly children: React.ReactNode;
}) {
  const { tokens, reduceMotion } = useTheme();
  const pulseOpacity = useSharedValue(PULSE_FULL_OPACITY);

  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(pulseOpacity);
      pulseOpacity.set(PULSE_FULL_OPACITY);
      return;
    }

    const easing = Easing.inOut(Easing.cubic);
    pulseOpacity.set(
      withRepeat(
        withSequence(
          withTiming(PULSE_MIN_OPACITY, { duration: tokens.motion.slow, easing }),
          withTiming(PULSE_FULL_OPACITY, { duration: tokens.motion.slow, easing }),
        ),
        REPEAT_FOREVER,
        false,
      ),
    );

    return () => {
      cancelAnimation(pulseOpacity);
    };
  }, [reduceMotion, tokens.motion.slow, pulseOpacity]);

  const pulseAnimatedStyle = useAnimatedStyle(() => ({
    opacity: pulseOpacity.get(),
  }));

  return (
    <Animated.View
      testID={testID}
      accessibilityRole="progressbar"
      accessibilityLabel="Loading"
      style={[styles.container, pulseAnimatedStyle]}
    >
      {children}
    </Animated.View>
  );
}
