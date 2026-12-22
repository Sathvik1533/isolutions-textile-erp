import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { ApiClientError } from '@/auth/apiClient';
import { getWallet, type CreditWallet } from '@/billing/walletApi';
import { StateBanner } from '@/components/StateBanner';
import { useTheme } from '@/theme/ThemeContext';

type LoadState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'error'; readonly supportCode?: string }
  | { readonly kind: 'ready'; readonly wallet: CreditWallet };

/** Read-only view of the shared AI credit wallet. The server alone decides whether a task may spend. */
export function CreditBalanceCard() {
  const { palette, tokens } = useTheme();
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    void getWallet(ctrl.signal)
      .then((wallet) => {
        if (!ctrl.signal.aborted) setState({ kind: 'ready', wallet });
      })
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        setState({
          kind: 'error',
          supportCode: err instanceof ApiClientError ? err.requestId : undefined,
        });
      });
    return () => ctrl.abort();
  }, [reloadTick]);

  if (state.kind === 'error') {
    return (
      <StateBanner
        testID="credit-balance-error"
        tone="error"
        title="Credit balance unavailable"
        message="Could not load your AI credits. Reports still work."
        supportCode={state.supportCode}
        actionLabel="Retry"
        onAction={() => {
          setState({ kind: 'loading' });
          setReloadTick((n) => n + 1);
        }}
      />
    );
  }

  const cardStyle = {
    backgroundColor: palette.surface,
    borderColor: palette.border,
    borderWidth: tokens.layout.borderWidth,
    borderRadius: tokens.radius.md,
    padding: tokens.spacing.base,
    gap: tokens.spacing.xs,
  };
  const muted = {
    color: palette.textMuted,
    fontSize: tokens.typography.body.fontSize,
    lineHeight: tokens.typography.body.lineHeight,
  };

  if (state.kind === 'loading') {
    return (
      <View testID="credit-balance-loading" style={[cardStyle, { flexDirection: 'row' }]}>
        <ActivityIndicator size="small" color={palette.primary} />
        <Text style={muted}>Checking AI credits...</Text>
      </View>
    );
  }

  const { available, reserved } = state.wallet;
  return (
    <View
      testID="credit-balance"
      accessible
      accessibilityLabel={`AI credits: ${available} available${reserved > 0 ? `, ${reserved} in use by running tasks` : ''}`}
      style={cardStyle}
    >
      <Text style={muted}>AI credits</Text>
      <Text
        style={{
          color: palette.text,
          fontSize: tokens.typography.title.fontSize,
          lineHeight: tokens.typography.title.lineHeight,
          fontWeight: tokens.typography.title.fontWeight,
        }}
      >
        {available} available
      </Text>
      {reserved > 0 ? <Text style={muted}>{reserved} in use by running tasks</Text> : null}
    </View>
  );
}
