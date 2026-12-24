import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  ChevronLeft,
  ChevronRight,
  Columns3,
  Eye,
  EyeOff,
  Pin,
  RotateCcw,
} from 'lucide-react-native';

import { formatReportCellValue } from '@/components/ReportResultsView';
import { StateBanner } from '@/components/StateBanner';
import type {
  ReportColumn,
  ReportGridPreferencesPatchRequest,
  ReportGridPreferencesResponse,
  ReportManifest,
  ReportResultRow,
} from '@/reports';
import { triggerHaptic } from '@/theme/haptics';
import { getPlatformAdapter } from '@/theme/platform';
import { useTheme } from '@/theme/ThemeContext';

const DEFAULT_COL_WIDTH = 120;
const MIN_COL_WIDTH = 40;
const MAX_COL_WIDTH = 600;
const WIDTH_STEP = 20;
const FREEZE_OPTIONS = [0, 1, 2, 3] as const;
const DISABLED_OPACITY = 0.45;

export interface ReportGridPreferencesPanelProps {
  readonly manifest: ReportManifest;
  readonly preferences: ReportGridPreferencesResponse;
  readonly open: boolean;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onToggleOpen: () => void;
  readonly onPatchPreferences: (patch: ReportGridPreferencesPatchRequest) => void;
}

export function ReportGridPreferencesPanel({
  manifest,
  preferences,
  open,
  busy,
  error,
  onToggleOpen,
  onPatchPreferences,
}: ReportGridPreferencesPanelProps) {
  const { palette, tokens } = useTheme();
  const platformAdapter = getPlatformAdapter();
  const { effective, saved, features } = preferences;

  const colMap = useMemo(
    () => new Map<string, ReportColumn>(manifest.columns.map((c) => [c.id, c])),
    [manifest.columns],
  );

  const orderedColumns = useMemo(
    () =>
      effective.order
        .map((id) => colMap.get(id))
        .filter((col): col is ReportColumn => col !== undefined),
    [effective.order, colMap],
  );

  const visibleCount = useMemo(
    () => orderedColumns.filter((col) => effective.visibility[col.id] !== false).length,
    [orderedColumns, effective.visibility],
  );

  const buildFullVisibility = (targetId: string, nextVal: boolean): Record<string, boolean> => {
    const next: Record<string, boolean> = {};
    for (const col of manifest.columns) {
      next[col.id] = col.id === targetId ? nextVal : effective.visibility[col.id] !== false;
    }
    return next;
  };

  const buildFullWidths = (targetId: string, nextWidth: number): Record<string, number> => {
    const next: Record<string, number> = {};
    for (const col of manifest.columns) {
      const existing = saved.widths?.[col.id] ?? effective.widths[col.id];
      if (typeof existing === 'number' && Number.isInteger(existing)) {
        next[col.id] = existing;
      }
    }
    next[targetId] = nextWidth;
    return next;
  };

  const handleMoveColumn = (index: number, delta: -1 | 1) => {
    if (!features.reorder || busy) {
      return;
    }
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= orderedColumns.length) {
      return;
    }
    const nextOrder = orderedColumns.map((c) => c.id);
    const currentId = nextOrder[index];
    nextOrder[index] = nextOrder[targetIndex];
    nextOrder[targetIndex] = currentId;
    void triggerHaptic('selectionTick');
    onPatchPreferences({ order: nextOrder });
  };

  const handleResizeColumn = (colId: string, delta: number) => {
    if (!features.resize || busy) {
      return;
    }
    const current = effective.widths[colId] ?? DEFAULT_COL_WIDTH;
    const clamped = Math.max(MIN_COL_WIDTH, Math.min(MAX_COL_WIDTH, current + delta));
    if (clamped === current) {
      return;
    }
    void triggerHaptic('selectionTick');
    onPatchPreferences({ widths: buildFullWidths(colId, clamped) });
  };

  const handleToggleVisibility = (colId: string) => {
    if (!features.hide_show || busy) {
      return;
    }
    const isVisible = effective.visibility[colId] !== false;
    if (isVisible && visibleCount <= 1) {
      return;
    }
    void triggerHaptic('selectionTick');
    onPatchPreferences({ visibility: buildFullVisibility(colId, !isVisible) });
  };

  return (
    <View style={{ gap: tokens.spacing.sm }}>
      <Pressable
        testID="report-grid-prefs-toggle"
        accessibilityRole="button"
        accessibilityLabel="Columns and Grid Preferences"
        accessibilityState={{ expanded: open }}
        onPress={() => {
          void triggerHaptic('selectionTick');
          onToggleOpen();
        }}
        style={{
          minHeight: platformAdapter.minTouchTarget,
          borderRadius: tokens.radius.md,
          borderWidth: tokens.layout.borderWidth,
          borderColor: open ? palette.accent : palette.border,
          backgroundColor: open ? palette.surfaceRaised : palette.surface,
          paddingHorizontal: tokens.spacing.md,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: tokens.spacing.sm,
        }}
      >
        <View style={[styles.rowCenter, { gap: tokens.spacing.sm }]}>
          <Columns3 size={tokens.layout.iconSizeSm} color={palette.accent} />
          <Text
            maxFontSizeMultiplier={platformAdapter.maxFontMultiplier}
            style={{
              color: palette.text,
              fontSize: tokens.typography.bodyStrong.fontSize,
              lineHeight: tokens.typography.bodyStrong.lineHeight,
              fontWeight: tokens.typography.bodyStrong.fontWeight,
            }}
          >
            Columns & Grid
          </Text>
        </View>
        <Text
          maxFontSizeMultiplier={platformAdapter.maxFontMultiplier}
          style={{
            color: palette.textMuted,
            fontSize: tokens.typography.caption.fontSize,
            lineHeight: tokens.typography.caption.lineHeight,
          }}
        >
          {open ? 'Hide' : 'Customize'}
        </Text>
      </Pressable>

      {open ? (
        <View
          testID="report-grid-prefs-panel"
          style={{
            backgroundColor: palette.surface,
            borderColor: palette.border,
            borderWidth: tokens.layout.borderWidth,
            borderRadius: tokens.radius.md,
            padding: tokens.spacing.md,
            gap: tokens.spacing.md,
          }}
        >
          {error ? (
            <StateBanner
              testID="report-prefs-error"
              tone="error"
              title="Preferences update failed"
              message={error}
            />
          ) : null}

          <View style={{ gap: tokens.spacing.xs }}>
            <View style={[styles.rowBetween, { gap: tokens.spacing.sm }]}>
              <Text
                style={{
                  color: palette.text,
                  fontSize: tokens.typography.caption.fontSize,
                  lineHeight: tokens.typography.caption.lineHeight,
                  fontWeight: tokens.typography.bodyStrong.fontWeight,
                }}
              >
                Page size
              </Text>
              <Pressable
                testID="pref-reset-page-size"
                accessibilityRole="button"
                accessibilityLabel="Reset page size"
                accessibilityState={{ disabled: !features.page_size || busy }}
                disabled={!features.page_size || busy}
                onPress={() => {
                  if (!features.page_size || busy) {
                    return;
                  }
                  void triggerHaptic('selectionTick');
                  onPatchPreferences({ page_size: null });
                }}
                style={{
                  minHeight: platformAdapter.minTouchTarget,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: tokens.spacing.xs,
                  paddingHorizontal: tokens.spacing.sm,
                  opacity: !features.page_size || busy ? DISABLED_OPACITY : 1,
                }}
              >
                <RotateCcw size={tokens.layout.iconSizeSm} color={palette.textMuted} />
                <Text
                  style={{
                    color: palette.textMuted,
                    fontSize: tokens.typography.caption.fontSize,
                    lineHeight: tokens.typography.caption.lineHeight,
                  }}
                >
                  Reset page size
                </Text>
              </Pressable>
            </View>

            <View style={[styles.wrapRow, { gap: tokens.spacing.xs }]}>
              {manifest.grid.page_sizes.map((size) => {
                const selected = effective.page_size === size;
                const disabled = !features.page_size || busy;
                return (
                  <Pressable
                    key={size}
                    testID={`pref-page-size-${size}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Page size ${size}`}
                    accessibilityState={{ disabled, selected }}
                    disabled={disabled}
                    onPress={() => {
                      if (disabled) {
                        return;
                      }
                      void triggerHaptic('selectionTick');
                      onPatchPreferences({ page_size: size });
                    }}
                    style={{
                      minHeight: platformAdapter.minTouchTarget,
                      minWidth: platformAdapter.minTouchTarget,
                      paddingHorizontal: tokens.spacing.md,
                      borderRadius: tokens.radius.pill,
                      borderWidth: tokens.layout.borderWidth,
                      borderColor: selected ? palette.accent : palette.border,
                      backgroundColor: selected ? palette.surfaceRaised : palette.surface,
                      alignItems: 'center',
                      justifyContent: 'center',
                      opacity: disabled ? DISABLED_OPACITY : 1,
                    }}
                  >
                    <Text
                      style={{
                        color: selected ? palette.accent : palette.text,
                        fontSize: tokens.typography.caption.fontSize,
                        lineHeight: tokens.typography.caption.lineHeight,
                        fontWeight: tokens.typography.bodyStrong.fontWeight,
                        fontVariant: [...tokens.typography.numeric.fontVariant],
                      }}
                    >
                      {size}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ gap: tokens.spacing.xs }}>
            <View style={[styles.rowBetween, { gap: tokens.spacing.sm }]}>
              <View style={[styles.rowCenter, { gap: tokens.spacing.xs }]}>
                <Pin size={tokens.layout.iconSizeSm} color={palette.textMuted} />
                <Text
                  style={{
                    color: palette.text,
                    fontSize: tokens.typography.caption.fontSize,
                    lineHeight: tokens.typography.caption.lineHeight,
                    fontWeight: tokens.typography.bodyStrong.fontWeight,
                  }}
                >
                  Freeze leading columns
                </Text>
              </View>
              <Pressable
                testID="pref-reset-freeze"
                accessibilityRole="button"
                accessibilityLabel="Reset freeze"
                accessibilityState={{ disabled: !features.freeze || busy }}
                disabled={!features.freeze || busy}
                onPress={() => {
                  if (!features.freeze || busy) {
                    return;
                  }
                  void triggerHaptic('selectionTick');
                  onPatchPreferences({ frozen: null });
                }}
                style={{
                  minHeight: platformAdapter.minTouchTarget,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: tokens.spacing.xs,
                  paddingHorizontal: tokens.spacing.sm,
                  opacity: !features.freeze || busy ? DISABLED_OPACITY : 1,
                }}
              >
                <RotateCcw size={tokens.layout.iconSizeSm} color={palette.textMuted} />
                <Text
                  style={{
                    color: palette.textMuted,
                    fontSize: tokens.typography.caption.fontSize,
                    lineHeight: tokens.typography.caption.lineHeight,
                  }}
                >
                  Reset freeze
                </Text>
              </Pressable>
            </View>

            <View style={[styles.wrapRow, { gap: tokens.spacing.xs }]}>
              {FREEZE_OPTIONS.map((n) => {
                const selected = effective.frozen === n;
                const disabled = !features.freeze || busy || n > orderedColumns.length;
                return (
                  <Pressable
                    key={n}
                    testID={`pref-frozen-${n}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Freeze ${n} columns`}
                    accessibilityState={{ disabled, selected }}
                    disabled={disabled}
                    onPress={() => {
                      if (disabled) {
                        return;
                      }
                      void triggerHaptic('selectionTick');
                      onPatchPreferences({ frozen: n });
                    }}
                    style={{
                      minHeight: platformAdapter.minTouchTarget,
                      minWidth: platformAdapter.minTouchTarget,
                      paddingHorizontal: tokens.spacing.md,
                      borderRadius: tokens.radius.pill,
                      borderWidth: tokens.layout.borderWidth,
                      borderColor: selected ? palette.accent : palette.border,
                      backgroundColor: selected ? palette.surfaceRaised : palette.surface,
                      alignItems: 'center',
                      justifyContent: 'center',
                      opacity: disabled ? DISABLED_OPACITY : 1,
                    }}
                  >
                    <Text
                      style={{
                        color: selected ? palette.accent : palette.text,
                        fontSize: tokens.typography.caption.fontSize,
                        lineHeight: tokens.typography.caption.lineHeight,
                        fontWeight: tokens.typography.bodyStrong.fontWeight,
                        fontVariant: [...tokens.typography.numeric.fontVariant],
                      }}
                    >
                      {n}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ gap: tokens.spacing.xs }}>
            <View style={[styles.wrapRow, { gap: tokens.spacing.xs }]}>
              <Pressable
                testID="pref-reset-visibility"
                accessibilityRole="button"
                accessibilityLabel="Reset visibility"
                accessibilityState={{ disabled: !features.hide_show || busy }}
                disabled={!features.hide_show || busy}
                onPress={() => {
                  if (!features.hide_show || busy) {
                    return;
                  }
                  void triggerHaptic('selectionTick');
                  onPatchPreferences({ visibility: null });
                }}
                style={{
                  minHeight: platformAdapter.minTouchTarget,
                  borderRadius: tokens.radius.pill,
                  borderWidth: tokens.layout.borderWidth,
                  borderColor: palette.border,
                  paddingHorizontal: tokens.spacing.sm,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: tokens.spacing.xs,
                  opacity: !features.hide_show || busy ? DISABLED_OPACITY : 1,
                }}
              >
                <RotateCcw size={tokens.layout.iconSizeSm} color={palette.textMuted} />
                <Text
                  style={{
                    color: palette.textMuted,
                    fontSize: tokens.typography.caption.fontSize,
                    lineHeight: tokens.typography.caption.lineHeight,
                  }}
                >
                  Reset visibility
                </Text>
              </Pressable>

              <Pressable
                testID="pref-reset-order"
                accessibilityRole="button"
                accessibilityLabel="Reset order"
                accessibilityState={{ disabled: !features.reorder || busy }}
                disabled={!features.reorder || busy}
                onPress={() => {
                  if (!features.reorder || busy) {
                    return;
                  }
                  void triggerHaptic('selectionTick');
                  onPatchPreferences({ order: null });
                }}
                style={{
                  minHeight: platformAdapter.minTouchTarget,
                  borderRadius: tokens.radius.pill,
                  borderWidth: tokens.layout.borderWidth,
                  borderColor: palette.border,
                  paddingHorizontal: tokens.spacing.sm,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: tokens.spacing.xs,
                  opacity: !features.reorder || busy ? DISABLED_OPACITY : 1,
                }}
              >
                <RotateCcw size={tokens.layout.iconSizeSm} color={palette.textMuted} />
                <Text
                  style={{
                    color: palette.textMuted,
                    fontSize: tokens.typography.caption.fontSize,
                    lineHeight: tokens.typography.caption.lineHeight,
                  }}
                >
                  Reset order
                </Text>
              </Pressable>

              <Pressable
                testID="pref-reset-widths"
                accessibilityRole="button"
                accessibilityLabel="Reset widths"
                accessibilityState={{ disabled: !features.resize || busy }}
                disabled={!features.resize || busy}
                onPress={() => {
                  if (!features.resize || busy) {
                    return;
                  }
                  void triggerHaptic('selectionTick');
                  onPatchPreferences({ widths: null });
                }}
                style={{
                  minHeight: platformAdapter.minTouchTarget,
                  borderRadius: tokens.radius.pill,
                  borderWidth: tokens.layout.borderWidth,
                  borderColor: palette.border,
                  paddingHorizontal: tokens.spacing.sm,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: tokens.spacing.xs,
                  opacity: !features.resize || busy ? DISABLED_OPACITY : 1,
                }}
              >
                <RotateCcw size={tokens.layout.iconSizeSm} color={palette.textMuted} />
                <Text
                  style={{
                    color: palette.textMuted,
                    fontSize: tokens.typography.caption.fontSize,
                    lineHeight: tokens.typography.caption.lineHeight,
                  }}
                >
                  Reset widths
                </Text>
              </Pressable>
            </View>

            {orderedColumns.map((col, idx) => {
              const isVisible = effective.visibility[col.id] !== false;
              const isLastVisible = isVisible && visibleCount <= 1;
              const visDisabled = !features.hide_show || busy || isLastVisible;
              const moveLeftDisabled = !features.reorder || busy || idx === 0;
              const moveRightDisabled =
                !features.reorder || busy || idx === orderedColumns.length - 1;
              const widthVal = effective.widths[col.id] ?? DEFAULT_COL_WIDTH;
              const decDisabled = !features.resize || busy || widthVal <= MIN_COL_WIDTH;
              const incDisabled = !features.resize || busy || widthVal >= MAX_COL_WIDTH;

              return (
                <View
                  key={col.id}
                  style={[
                    styles.rowBetween,
                    {
                      borderColor: palette.border,
                      borderWidth: tokens.layout.borderWidth,
                      borderRadius: tokens.radius.sm,
                      paddingHorizontal: tokens.spacing.sm,
                      paddingVertical: tokens.spacing.xs,
                      gap: tokens.spacing.xs,
                    },
                  ]}
                >
                  <Pressable
                    testID={`pref-col-visibility-${col.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Toggle ${col.label} visibility`}
                    accessibilityState={{ disabled: visDisabled, selected: isVisible }}
                    disabled={visDisabled}
                    onPress={() => handleToggleVisibility(col.id)}
                    style={[
                      styles.rowCenter,
                      {
                        flex: 1,
                        minHeight: platformAdapter.minTouchTarget,
                        gap: tokens.spacing.xs,
                        opacity: visDisabled ? DISABLED_OPACITY : 1,
                      },
                    ]}
                  >
                    {isVisible ? (
                      <Eye size={tokens.layout.iconSizeSm} color={palette.accent} />
                    ) : (
                      <EyeOff size={tokens.layout.iconSizeSm} color={palette.textMuted} />
                    )}
                    <Text
                      numberOfLines={1}
                      style={{
                        color: isVisible ? palette.text : palette.textMuted,
                        fontSize: tokens.typography.caption.fontSize,
                        lineHeight: tokens.typography.caption.lineHeight,
                        fontWeight: tokens.typography.bodyStrong.fontWeight,
                      }}
                    >
                      {col.label}
                    </Text>
                  </Pressable>

                  <View style={[styles.rowCenter, { gap: tokens.spacing.xs }]}>
                    <Pressable
                      testID={`pref-col-move-left-${col.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Move ${col.label} left`}
                      accessibilityState={{ disabled: moveLeftDisabled }}
                      disabled={moveLeftDisabled}
                      onPress={() => handleMoveColumn(idx, -1)}
                      style={{
                        minWidth: platformAdapter.minTouchTarget,
                        minHeight: platformAdapter.minTouchTarget,
                        alignItems: 'center',
                        justifyContent: 'center',
                        opacity: moveLeftDisabled ? DISABLED_OPACITY : 1,
                      }}
                    >
                      <ChevronLeft size={tokens.layout.iconSizeSm} color={palette.text} />
                    </Pressable>
                    <Pressable
                      testID={`pref-col-move-right-${col.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Move ${col.label} right`}
                      accessibilityState={{ disabled: moveRightDisabled }}
                      disabled={moveRightDisabled}
                      onPress={() => handleMoveColumn(idx, 1)}
                      style={{
                        minWidth: platformAdapter.minTouchTarget,
                        minHeight: platformAdapter.minTouchTarget,
                        alignItems: 'center',
                        justifyContent: 'center',
                        opacity: moveRightDisabled ? DISABLED_OPACITY : 1,
                      }}
                    >
                      <ChevronRight size={tokens.layout.iconSizeSm} color={palette.text} />
                    </Pressable>

                    <Pressable
                      testID={`pref-col-width-dec-${col.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Decrease ${col.label} width`}
                      accessibilityState={{ disabled: decDisabled }}
                      disabled={decDisabled}
                      onPress={() => handleResizeColumn(col.id, -WIDTH_STEP)}
                      style={{
                        minWidth: platformAdapter.minTouchTarget,
                        minHeight: platformAdapter.minTouchTarget,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderWidth: tokens.layout.borderWidth,
                        borderColor: palette.border,
                        borderRadius: tokens.radius.sm,
                        opacity: decDisabled ? DISABLED_OPACITY : 1,
                      }}
                    >
                      <Text
                        style={{
                          color: palette.text,
                          fontSize: tokens.typography.caption.fontSize,
                          lineHeight: tokens.typography.caption.lineHeight,
                        }}
                      >
                        -
                      </Text>
                    </Pressable>

                    <Text
                      style={{
                        color: palette.textMuted,
                        fontSize: tokens.typography.caption.fontSize,
                        lineHeight: tokens.typography.caption.lineHeight,
                        fontVariant: [...tokens.typography.numeric.fontVariant],
                      }}
                    >
                      {widthVal}
                    </Text>

                    <Pressable
                      testID={`pref-col-width-inc-${col.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Increase ${col.label} width`}
                      accessibilityState={{ disabled: incDisabled }}
                      disabled={incDisabled}
                      onPress={() => handleResizeColumn(col.id, WIDTH_STEP)}
                      style={{
                        minWidth: platformAdapter.minTouchTarget,
                        minHeight: platformAdapter.minTouchTarget,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderWidth: tokens.layout.borderWidth,
                        borderColor: palette.border,
                        borderRadius: tokens.radius.sm,
                        opacity: incDisabled ? DISABLED_OPACITY : 1,
                      }}
                    >
                      <Text
                        style={{
                          color: palette.text,
                          fontSize: tokens.typography.caption.fontSize,
                          lineHeight: tokens.typography.caption.lineHeight,
                        }}
                      >
                        +
                      </Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      ) : null}
    </View>
  );
}

export interface ReportGridViewProps {
  readonly manifest: ReportManifest;
  readonly rows: readonly ReportResultRow[];
  readonly preferences: ReportGridPreferencesResponse;
  readonly currentId: string | null;
  readonly page: number;
  readonly pages: number;
  readonly totalRows: number;
  readonly paging: boolean;
  readonly onSelectRow: (rowId: string) => void;
  readonly onPageChange: (nextPage: number) => void;
}

export function ReportGridView({
  manifest,
  rows,
  preferences,
  currentId,
  page,
  pages,
  totalRows,
  paging,
  onSelectRow,
  onPageChange,
}: ReportGridViewProps) {
  const { palette, tokens } = useTheme();
  const platformAdapter = getPlatformAdapter();
  const { effective } = preferences;

  const visibleColumns = useMemo(() => {
    const colMap = new Map<string, ReportColumn>(manifest.columns.map((c) => [c.id, c]));
    return effective.order
      .map((id) => colMap.get(id))
      .filter(
        (col): col is ReportColumn => col !== undefined && effective.visibility[col.id] !== false,
      );
  }, [manifest.columns, effective.order, effective.visibility]);

  const frozenCount = Math.max(0, Math.min(effective.frozen, visibleColumns.length));
  const frozenCols = visibleColumns.slice(0, frozenCount);
  const scrollCols = visibleColumns.slice(frozenCount);

  const renderColumnHeader = (cols: readonly ReportColumn[]) => (
    <View
      style={[
        styles.gridRow,
        {
          backgroundColor: palette.surfaceRaised,
          borderBottomColor: palette.border,
          borderBottomWidth: tokens.layout.borderWidth,
          minHeight: platformAdapter.minTouchTarget,
        },
      ]}
    >
      {cols.map((col) => {
        const colWidth = effective.widths[col.id] ?? DEFAULT_COL_WIDTH;
        return (
          <View
            key={col.id}
            style={{
              width: colWidth,
              paddingHorizontal: tokens.spacing.sm,
              paddingVertical: tokens.spacing.xs,
              justifyContent: 'center',
              borderRightColor: palette.border,
              borderRightWidth: tokens.layout.borderWidth,
            }}
          >
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={platformAdapter.maxFontMultiplier}
              style={{
                color: palette.textMuted,
                fontSize: tokens.typography.caption.fontSize,
                lineHeight: tokens.typography.caption.lineHeight,
                fontWeight: tokens.typography.bodyStrong.fontWeight,
              }}
            >
              {col.unit ? `${col.label} (${col.unit})` : col.label}
            </Text>
          </View>
        );
      })}
    </View>
  );

  const renderPaneRows = (cols: readonly ReportColumn[], assignRowTestId: boolean) =>
    rows.map((row) => {
      const isSelected = currentId === row.id;
      return (
        <Pressable
          key={row.id}
          testID={
            assignRowTestId ? `report-grid-row-${row.id}` : `report-grid-scroll-row-${row.id}`
          }
          accessibilityRole="button"
          accessibilityLabel={`Row ${row.id}`}
          accessibilityState={{ selected: isSelected }}
          onPress={() => {
            void triggerHaptic('selectionTick');
            onSelectRow(row.id);
          }}
          style={[
            styles.gridRow,
            {
              minHeight: platformAdapter.minTouchTarget,
              backgroundColor: isSelected ? palette.surfaceRaised : palette.surface,
              borderBottomColor: isSelected ? palette.accent : palette.border,
              borderBottomWidth: tokens.layout.borderWidth,
            },
          ]}
        >
          {cols.map((col) => {
            const colWidth = effective.widths[col.id] ?? DEFAULT_COL_WIDTH;
            const isNumericOrDate =
              col.type === 'decimal' || col.type === 'integer' || col.type === 'date';
            return (
              <View
                key={col.id}
                testID={`report-grid-cell-${row.id}-${col.id}`}
                style={{
                  width: colWidth,
                  paddingHorizontal: tokens.spacing.sm,
                  paddingVertical: tokens.spacing.xs,
                  justifyContent: 'center',
                  borderRightColor: palette.border,
                  borderRightWidth: tokens.layout.borderWidth,
                }}
              >
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={platformAdapter.maxFontMultiplier}
                  style={{
                    color: palette.text,
                    fontSize: tokens.typography.body.fontSize,
                    lineHeight: tokens.typography.body.lineHeight,
                    fontWeight: tokens.typography.bodyStrong.fontWeight,
                    fontVariant: isNumericOrDate
                      ? [...tokens.typography.numeric.fontVariant]
                      : undefined,
                  }}
                >
                  {formatReportCellValue(row[col.id])}
                </Text>
              </View>
            );
          })}
        </Pressable>
      );
    });

  const prevDisabled = paging || page <= 1;
  const nextDisabled = paging || page >= pages;

  return (
    <View testID="report-grid-view" style={{ gap: tokens.spacing.sm }}>
      {paging ? (
        <StateBanner
          testID="report-page-loading"
          tone="info"
          title="Loading page"
          message="Please wait while the next report page loads."
        />
      ) : null}
      <View
        style={{
          borderColor: palette.border,
          borderWidth: tokens.layout.borderWidth,
          borderRadius: tokens.radius.md,
          overflow: 'hidden',
          backgroundColor: palette.surface,
        }}
      >
        <View style={styles.splitContainer}>
          {frozenCols.length > 0 ? (
            <View
              testID="report-grid-frozen-pane"
              style={{
                borderRightColor: palette.accent,
                borderRightWidth: tokens.layout.borderWidth,
              }}
            >
              {renderColumnHeader(frozenCols)}
              {renderPaneRows(frozenCols, true)}
            </View>
          ) : null}

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator
            testID="report-grid-scroll-pane"
            style={styles.flex}
          >
            <View>
              {renderColumnHeader(scrollCols)}
              {renderPaneRows(scrollCols, frozenCols.length === 0)}
            </View>
          </ScrollView>
        </View>
      </View>

      <View
        testID="report-pagination-bar"
        style={[
          styles.rowBetween,
          {
            backgroundColor: palette.surfaceRaised,
            borderColor: palette.border,
            borderWidth: tokens.layout.borderWidth,
            borderRadius: tokens.radius.md,
            paddingHorizontal: tokens.spacing.md,
            paddingVertical: tokens.spacing.sm,
            gap: tokens.spacing.sm,
          },
        ]}
      >
        <View style={{ gap: tokens.spacing.xs }}>
          <Text
            style={{
              color: palette.text,
              fontSize: tokens.typography.caption.fontSize,
              lineHeight: tokens.typography.caption.lineHeight,
              fontWeight: tokens.typography.bodyStrong.fontWeight,
              fontVariant: [...tokens.typography.numeric.fontVariant],
            }}
          >
            Page {page} of {pages}
          </Text>
          <Text
            style={{
              color: palette.textMuted,
              fontSize: tokens.typography.caption.fontSize,
              lineHeight: tokens.typography.caption.lineHeight,
              fontVariant: [...tokens.typography.numeric.fontVariant],
            }}
          >
            Showing {rows.length} of {totalRows}
          </Text>
        </View>

        <View style={[styles.rowCenter, { gap: tokens.spacing.xs }]}>
          <Pressable
            testID="report-page-prev"
            accessibilityRole="button"
            accessibilityLabel="Previous page"
            accessibilityState={{ disabled: prevDisabled }}
            disabled={prevDisabled}
            onPress={() => {
              if (prevDisabled) {
                return;
              }
              void triggerHaptic('selectionTick');
              onPageChange(page - 1);
            }}
            style={{
              minHeight: platformAdapter.minTouchTarget,
              minWidth: platformAdapter.minTouchTarget,
              paddingHorizontal: tokens.spacing.md,
              borderRadius: tokens.radius.pill,
              borderWidth: tokens.layout.borderWidth,
              borderColor: palette.border,
              backgroundColor: palette.surface,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: prevDisabled ? DISABLED_OPACITY : 1,
            }}
          >
            <Text
              style={{
                color: prevDisabled ? palette.textMuted : palette.text,
                fontSize: tokens.typography.caption.fontSize,
                lineHeight: tokens.typography.caption.lineHeight,
                fontWeight: tokens.typography.bodyStrong.fontWeight,
              }}
            >
              Prev
            </Text>
          </Pressable>

          <Pressable
            testID="report-page-next"
            accessibilityRole="button"
            accessibilityLabel="Next page"
            accessibilityState={{ disabled: nextDisabled }}
            disabled={nextDisabled}
            onPress={() => {
              if (nextDisabled) {
                return;
              }
              void triggerHaptic('selectionTick');
              onPageChange(page + 1);
            }}
            style={{
              minHeight: platformAdapter.minTouchTarget,
              minWidth: platformAdapter.minTouchTarget,
              paddingHorizontal: tokens.spacing.md,
              borderRadius: tokens.radius.pill,
              borderWidth: tokens.layout.borderWidth,
              borderColor: palette.border,
              backgroundColor: palette.surface,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: nextDisabled ? DISABLED_OPACITY : 1,
            }}
          >
            <Text
              style={{
                color: nextDisabled ? palette.textMuted : palette.text,
                fontSize: tokens.typography.caption.fontSize,
                lineHeight: tokens.typography.caption.lineHeight,
                fontWeight: tokens.typography.bodyStrong.fontWeight,
              }}
            >
              Next
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  rowCenter: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  splitContainer: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  gridRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
});
