import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Building2, UserCheck } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { brand } from '@isolutions/design-tokens';

import { useAuth } from '@/auth/AuthContext';
import { createRequestId, parseProblemResponse, type MeProfile } from '@/auth/apiClient';
import { mapAuthError } from '@/auth/sessionManager';
import { Button } from '@/components/Button';
import { StateBanner } from '@/components/StateBanner';
import {
  contextManager,
  useOrgContext,
  type ContextLabels,
  type ContextSelection,
} from '@/context';
import { useTheme } from '@/theme/ThemeContext';

type HomeLoadState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly profile: MeProfile }
  | { readonly kind: 'empty' }
  | {
      readonly kind: 'error';
      readonly title: string;
      readonly message: string;
      readonly supportCode: string;
    };

function isValidMeProfile(value: unknown): value is MeProfile {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.user_id === 'string' &&
    obj.user_id.trim().length > 0 &&
    typeof obj.tenant_id === 'string' &&
    obj.tenant_id.trim().length > 0 &&
    typeof obj.display_name === 'string' &&
    obj.display_name.trim().length > 0 &&
    typeof obj.permission_epoch === 'number' &&
    Number.isFinite(obj.permission_epoch)
  );
}

const CONTEXT_REDIRECT_CODES = new Set([
  'CONTEXT_REVOKED',
  'CONTEXT_REQUIRED',
  'CONTEXT_NO_ACCESS',
]);

function formatActiveContextSummary(
  labels: ContextLabels,
  selection: ContextSelection | null,
): string {
  const parts = [labels.company, labels.branch, labels.outlet, labels.financial_year].filter(
    (part): part is string => typeof part === 'string' && part.trim().length > 0,
  );
  if (parts.length > 0) {
    return parts.join(' · ');
  }
  return selection ? 'Context active' : 'No context selected';
}

async function fetchMeState(
  authorizedFetch: (path: string, options?: RequestInit) => Promise<Response>,
  managedContext = false,
): Promise<HomeLoadState> {
  try {
    const response = await authorizedFetch('/api/v1/me', { method: 'GET' });
    if (!response.ok) {
      const problem = await parseProblemResponse(response, createRequestId());
      if (managedContext && response.status === 403 && CONTEXT_REDIRECT_CODES.has(problem.code)) {
        return { kind: 'loading' };
      }
      const mapped = mapAuthError(problem);
      return {
        kind: 'error',
        title: mapped.title,
        message: mapped.message,
        supportCode: mapped.requestId,
      };
    }

    const payload: unknown = await response.json();
    if (!isValidMeProfile(payload)) {
      return { kind: 'empty' };
    }

    return { kind: 'ready', profile: payload };
  } catch (err) {
    const mapped = mapAuthError(err);
    return {
      kind: 'error',
      title: mapped.title,
      message: mapped.message,
      supportCode: mapped.requestId,
    };
  }
}

export default function HomeTabScreen() {
  const { status, authorizedFetch, setProfile } = useAuth();
  const orgContext = useOrgContext();
  const { palette, tokens } = useTheme();
  const [state, setState] = useState<HomeLoadState>({ kind: 'loading' });
  const mountedRef = useRef(true);
  const effectiveFetch = orgContext.managed ? orgContext.contextAwareFetch : authorizedFetch;

  useEffect(() => {
    mountedRef.current = true;
    if (status !== 'authenticated' || (orgContext.managed && orgContext.status !== 'selected')) {
      return () => {
        mountedRef.current = false;
      };
    }

    let active = true;
    void fetchMeState(effectiveFetch, orgContext.managed).then((next) => {
      if (!active || !mountedRef.current) {
        return;
      }
      setProfile(next.kind === 'ready' ? next.profile : null);
      setState(next);
    });
    return () => {
      active = false;
      mountedRef.current = false;
    };
  }, [status, effectiveFetch, orgContext.managed, orgContext.status, setProfile]);

  const handleRefresh = useCallback(() => {
    setState({ kind: 'loading' });
    void (async () => {
      if (orgContext.managed) {
        await orgContext.loadInitialContext();
        if (!mountedRef.current) {
          return;
        }
        if (contextManager.getSnapshot().status !== 'selected') {
          return;
        }
      }
      const next = await fetchMeState(effectiveFetch, orgContext.managed);
      if (!mountedRef.current) {
        return;
      }
      setProfile(next.kind === 'ready' ? next.profile : null);
      setState(next);
    })();
  }, [effectiveFetch, orgContext, setProfile]);

  return (
    <SafeAreaView edges={['bottom']} style={[styles.safeArea, { backgroundColor: palette.bg }]}>
      <ScrollView
        contentContainerStyle={{
          padding: tokens.spacing.lg,
          gap: tokens.spacing.base,
        }}
      >
        <View style={{ gap: tokens.spacing.xs }}>
          <Text
            style={{
              color: palette.info,
              fontSize: tokens.typography.caption.fontSize,
              lineHeight: tokens.typography.caption.lineHeight,
              fontWeight: tokens.typography.bodyStrong.fontWeight,
            }}
          >
            {brand.name}
          </Text>
          <Text
            accessibilityRole="header"
            style={{
              color: palette.text,
              fontSize: tokens.typography.title.fontSize,
              lineHeight: tokens.typography.title.lineHeight,
              fontWeight: tokens.typography.title.fontWeight,
            }}
          >
            Home
          </Text>
          <Text
            style={{
              color: palette.textMuted,
              fontSize: tokens.typography.body.fontSize,
              lineHeight: tokens.typography.body.lineHeight,
            }}
          >
            Signed-in workspace summary.
          </Text>
        </View>

        {orgContext.managed && orgContext.selection ? (
          <View
            testID="home-context-summary"
            style={{
              backgroundColor: palette.surface,
              borderColor: palette.border,
              borderWidth: tokens.layout.borderWidth,
              borderRadius: tokens.radius.lg,
              padding: tokens.spacing.base,
              flexDirection: 'row',
              alignItems: 'center',
              gap: tokens.spacing.md,
            }}
          >
            <View
              style={{
                width: tokens.spacing.xl + tokens.spacing.base,
                height: tokens.spacing.xl + tokens.spacing.base,
                borderRadius: tokens.radius.md,
                backgroundColor: palette.surfaceRaised,
                borderColor: palette.border,
                borderWidth: tokens.layout.borderWidth,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Building2 size={tokens.layout.iconSizeMd} color={palette.accent} />
            </View>
            <View style={{ flex: 1, gap: tokens.spacing.xs }}>
              <Text
                style={{
                  color: palette.textMuted,
                  fontSize: tokens.typography.caption.fontSize,
                  lineHeight: tokens.typography.caption.lineHeight,
                }}
              >
                Active company context
              </Text>
              <Text
                style={{
                  color: palette.text,
                  fontSize: tokens.typography.bodyStrong.fontSize,
                  lineHeight: tokens.typography.bodyStrong.lineHeight,
                  fontWeight: tokens.typography.bodyStrong.fontWeight,
                }}
              >
                {formatActiveContextSummary(orgContext.labels, orgContext.selection)}
              </Text>
            </View>
          </View>
        ) : null}

        {state.kind === 'loading' ? (
          <View
            testID="home-loading-state"
            style={{
              backgroundColor: palette.surface,
              borderColor: palette.border,
              borderWidth: tokens.layout.borderWidth,
              borderRadius: tokens.radius.md,
              padding: tokens.spacing.xl,
              alignItems: 'center',
              gap: tokens.spacing.md,
            }}
          >
            <ActivityIndicator size="small" color={palette.primary} />
            <Text
              style={{
                color: palette.textMuted,
                fontSize: tokens.typography.body.fontSize,
                lineHeight: tokens.typography.body.lineHeight,
              }}
            >
              Loading workspace summary...
            </Text>
          </View>
        ) : null}

        {state.kind === 'empty' ? (
          <StateBanner
            testID="home-empty-state"
            tone="info"
            title="No workspace summary available"
            message="Your account is signed in, but no workspace summary was returned."
            actionLabel="Retry"
            onAction={handleRefresh}
          />
        ) : null}

        {state.kind === 'error' ? (
          <StateBanner
            testID="home-error-state"
            tone="error"
            title={state.title}
            message={state.message}
            supportCode={state.supportCode}
            actionLabel="Retry"
            onAction={handleRefresh}
          />
        ) : null}

        {state.kind === 'ready' ? (
          <View
            testID="home-ready-state"
            style={{
              backgroundColor: palette.surface,
              borderColor: palette.border,
              borderWidth: tokens.layout.borderWidth,
              borderRadius: tokens.radius.lg,
              padding: tokens.spacing.base,
              gap: tokens.spacing.md,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.md }}>
              <View
                style={{
                  width: tokens.spacing.xl + tokens.spacing.base,
                  height: tokens.spacing.xl + tokens.spacing.base,
                  borderRadius: tokens.radius.pill,
                  backgroundColor: palette.surfaceRaised,
                  borderColor: palette.border,
                  borderWidth: tokens.layout.borderWidth,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <UserCheck size={tokens.layout.iconSizeMd} color={palette.info} />
              </View>
              <View style={{ flex: 1, gap: tokens.spacing.xs }}>
                <Text
                  style={{
                    color: palette.textMuted,
                    fontSize: tokens.typography.caption.fontSize,
                    lineHeight: tokens.typography.caption.lineHeight,
                  }}
                >
                  Signed in as
                </Text>
                <Text
                  style={{
                    color: palette.text,
                    fontSize: tokens.typography.heading.fontSize,
                    lineHeight: tokens.typography.heading.lineHeight,
                    fontWeight: tokens.typography.heading.fontWeight,
                  }}
                >
                  {state.profile.display_name}
                </Text>
              </View>
            </View>

            <View style={{ gap: tokens.spacing.xs }}>
              <Text
                selectable
                style={{
                  color: palette.textMuted,
                  fontSize: tokens.typography.caption.fontSize,
                  lineHeight: tokens.typography.caption.lineHeight,
                }}
              >
                User ID: {state.profile.user_id}
              </Text>
              <Text
                selectable
                style={{
                  color: palette.textMuted,
                  fontSize: tokens.typography.caption.fontSize,
                  lineHeight: tokens.typography.caption.lineHeight,
                }}
              >
                Tenant ID: {state.profile.tenant_id}
              </Text>
              <Text
                style={{
                  color: palette.text,
                  fontSize: tokens.typography.numeric.fontSize,
                  lineHeight: tokens.typography.numeric.lineHeight,
                  fontWeight: tokens.typography.numeric.fontWeight,
                  fontVariant: [...tokens.typography.numeric.fontVariant],
                }}
              >
                Permission epoch: {state.profile.permission_epoch}
              </Text>
            </View>

            <Button
              testID="home-refresh-button"
              variant="secondary"
              label="Refresh"
              onPress={handleRefresh}
            />
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
});
