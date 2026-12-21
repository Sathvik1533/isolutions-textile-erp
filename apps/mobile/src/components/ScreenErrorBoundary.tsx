import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ShieldAlert } from 'lucide-react-native';

import { createRequestId } from '@/auth/apiClient';
import { Button } from '@/components/Button';
import { clientLogger } from '@/diagnostics/clientLogger';
import { useTheme } from '@/theme/ThemeContext';

export interface ScreenErrorBoundaryProps {
  readonly children: React.ReactNode;
  readonly sectionName?: string;
  readonly screen?: string;
  readonly onReset?: () => void;
  readonly testID?: string;
}

interface ScreenErrorBoundaryState {
  readonly hasError: boolean;
  readonly errorRequestId: string | null;
}

interface ErrorFallbackCardProps {
  readonly sectionName?: string;
  readonly errorRequestId: string;
  readonly onReload: () => void;
  readonly testID: string;
}

function ErrorFallbackCard({
  sectionName,
  errorRequestId,
  onReload,
  testID,
}: ErrorFallbackCardProps) {
  const { palette, tokens } = useTheme();
  const titleText = sectionName
    ? `Unable to display ${sectionName}`
    : 'Unable to display this section';

  return (
    <View
      testID={testID}
      accessibilityRole="alert"
      style={[
        styles.wrapper,
        {
          backgroundColor: palette.bg,
          padding: tokens.spacing.lg,
        },
      ]}
    >
      <View
        style={[
          styles.card,
          {
            backgroundColor: palette.surface,
            borderColor: palette.danger,
            borderWidth: tokens.layout.borderWidth,
            borderRadius: tokens.radius.lg,
            padding: tokens.spacing.lg,
            gap: tokens.spacing.md,
            maxWidth: tokens.layout.maxFormWidth,
          },
        ]}
      >
        <View style={[styles.headerRow, { gap: tokens.spacing.sm }]}>
          <ShieldAlert size={tokens.layout.iconSizeMd} color={palette.danger} />
          <Text
            style={{
              flex: 1,
              color: palette.danger,
              fontSize: tokens.typography.bodyStrong.fontSize,
              lineHeight: tokens.typography.bodyStrong.lineHeight,
              fontWeight: tokens.typography.bodyStrong.fontWeight,
            }}
          >
            {titleText}
          </Text>
        </View>
        <Text
          style={{
            color: palette.text,
            fontSize: tokens.typography.body.fontSize,
            lineHeight: tokens.typography.body.lineHeight,
            fontWeight: tokens.typography.body.fontWeight,
          }}
        >
          Something went wrong while loading this view. Tap below to reload the section.
        </Text>
        <Text
          selectable
          style={{
            color: palette.textMuted,
            fontSize: tokens.typography.caption.fontSize,
            lineHeight: tokens.typography.caption.lineHeight,
            fontVariant: tokens.typography.numeric.fontVariant,
          }}
        >
          Support code: {errorRequestId}
        </Text>
        <Button
          testID="reload-section-button"
          label="Reload section"
          variant="secondary"
          onPress={onReload}
          accessibilityHint="Resets and reloads this screen section"
        />
      </View>
    </View>
  );
}

export class ScreenErrorBoundary extends React.Component<
  ScreenErrorBoundaryProps,
  ScreenErrorBoundaryState
> {
  override state: ScreenErrorBoundaryState = {
    hasError: false,
    errorRequestId: null,
  };

  static getDerivedStateFromError(): ScreenErrorBoundaryState {
    return {
      hasError: true,
      errorRequestId: createRequestId(),
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    const requestId = this.state.errorRequestId ?? createRequestId();
    const componentHint = info.componentStack
      ? info.componentStack
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean)
          .slice(0, 2)
          .join(' > ')
      : undefined;

    clientLogger.error('ui.render_error', {
      requestId,
      code: 'UI_RENDER_ERROR',
      screen: this.props.screen ?? 'unknown',
      component: this.props.sectionName ?? 'ScreenErrorBoundary',
      operation: 'render',
      details: {
        error,
        componentHint,
      },
    });
  }

  private readonly handleReload = (): void => {
    this.setState({
      hasError: false,
      errorRequestId: null,
    });
    this.props.onReset?.();
  };

  override render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <ErrorFallbackCard
          sectionName={this.props.sectionName}
          errorRequestId={this.state.errorRequestId ?? createRequestId()}
          onReload={this.handleReload}
          testID={this.props.testID ?? 'screen-error-boundary'}
        />
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  wrapper: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    width: '100%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
