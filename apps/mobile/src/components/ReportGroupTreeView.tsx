import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronDown, ChevronRight, FolderTree } from 'lucide-react-native';

import { Button } from '@/components/Button';
import { formatReportCellValue, formatSummaryCardValue } from '@/components/ReportResultsView';
import { StateBanner } from '@/components/StateBanner';
import {
  MAX_GROUP_DIMENSIONS,
  type ReportColumn,
  type ReportManifest,
  type ReportResultRow,
  type ReportTabDrillState,
  type SnapshotGroupItem,
  type SnapshotGroupResponse,
} from '@/reports';
import { triggerHaptic } from '@/theme/haptics';
import { getPlatformAdapter } from '@/theme/platform';
import { useTheme } from '@/theme/ThemeContext';

const DISABLED_OPACITY = 0.45;

export interface ReportGroupTreeViewProps {
  readonly manifest: ReportManifest;
  readonly dimensions: readonly string[];
  readonly effectiveOrder: readonly string[];
  readonly effectiveVisibility: Readonly<Record<string, boolean>>;
  readonly groupResponse: SnapshotGroupResponse | null;
  readonly drillByGroupKey: Readonly<Record<string, ReportTabDrillState>>;
  readonly loadingGroup: boolean;
  readonly loadingDrillKey: string | null;
  readonly groupError: {
    readonly code: string;
    readonly message: string;
    readonly requestId?: string;
  } | null;
  readonly onToggleDimension: (dim: string) => void;
  readonly onApplyGroup: (page?: number) => void;
  readonly onDrillGroupPage: (groupKey: string, page: number) => void;
}

export function ReportGroupTreeView({
  manifest,
  dimensions,
  effectiveOrder,
  effectiveVisibility,
  groupResponse,
  drillByGroupKey,
  loadingGroup,
  loadingDrillKey,
  groupError,
  onToggleDimension,
  onApplyGroup,
  onDrillGroupPage,
}: ReportGroupTreeViewProps) {
  const { palette, tokens } = useTheme();
  const platformAdapter = getPlatformAdapter();
  const [expandedKeys, setExpandedKeys] = useState<ReadonlySet<string>>(() => new Set());
  const [prevGroupResponse, setPrevGroupResponse] = useState(groupResponse);
  if (groupResponse !== prevGroupResponse) {
    setPrevGroupResponse(groupResponse);
    if (expandedKeys.size > 0) {
      setExpandedKeys(new Set());
    }
  }

  const colMap = useMemo(
    () => new Map<string, ReportColumn>(manifest.columns.map((c) => [c.id, c])),
    [manifest.columns],
  );

  const visibleColumns = useMemo(
    () =>
      effectiveOrder
        .map((id) => colMap.get(id))
        .filter(
          (col): col is ReportColumn => col !== undefined && effectiveVisibility[col.id] !== false,
        ),
    [effectiveOrder, effectiveVisibility, colMap],
  );

  const handleToggleNode = (group: SnapshotGroupItem) => {
    const next = new Set(expandedKeys);
    const willExpand = !next.has(group.key);
    if (willExpand) {
      next.add(group.key);
    } else {
      next.delete(group.key);
    }
    setExpandedKeys(next);
    void triggerHaptic('selectionTick');

    if (willExpand && group.drill && groupResponse) {
      const existingDrill = drillByGroupKey[group.key];
      if (!existingDrill || existingDrill.snapshotId !== groupResponse.snapshot_id) {
        onDrillGroupPage(group.key, 1);
      }
    }
  };

  return (
    <View testID="report-group-tree-view" style={{ gap: tokens.spacing.base }}>
      <View
        style={{
          backgroundColor: palette.surface,
          borderColor: palette.border,
          borderWidth: tokens.layout.borderWidth,
          borderRadius: tokens.radius.md,
          padding: tokens.spacing.md,
          gap: tokens.spacing.sm,
        }}
      >
        <View style={[styles.rowCenter, { gap: tokens.spacing.xs }]}>
          <FolderTree size={tokens.layout.iconSizeSm} color={palette.accent} />
          <Text
            style={{
              color: palette.text,
              fontSize: tokens.typography.bodyStrong.fontSize,
              lineHeight: tokens.typography.bodyStrong.lineHeight,
              fontWeight: tokens.typography.bodyStrong.fontWeight,
            }}
          >
            Group by (up to {MAX_GROUP_DIMENSIONS})
          </Text>
        </View>

        <View style={[styles.wrapRow, { gap: tokens.spacing.xs }]}>
          {manifest.group_by.map((dim) => {
            const selectedIdx = dimensions.indexOf(dim);
            const isSelected = selectedIdx !== -1;
            const disabled = !isSelected && dimensions.length >= MAX_GROUP_DIMENSIONS;
            const label = colMap.get(dim)?.label ?? dim;

            return (
              <Pressable
                key={dim}
                testID={`group-dim-chip-${dim}`}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ selected: isSelected, disabled }}
                disabled={disabled}
                onPress={() => {
                  if (disabled) {
                    return;
                  }
                  void triggerHaptic('selectionTick');
                  onToggleDimension(dim);
                }}
                style={{
                  minHeight: platformAdapter.minTouchTarget,
                  paddingHorizontal: tokens.spacing.md,
                  borderRadius: tokens.radius.pill,
                  borderWidth: tokens.layout.borderWidth,
                  borderColor: isSelected ? palette.accent : palette.border,
                  backgroundColor: isSelected ? palette.surfaceRaised : palette.surface,
                  justifyContent: 'center',
                  opacity: disabled ? DISABLED_OPACITY : 1,
                }}
              >
                <Text
                  maxFontSizeMultiplier={platformAdapter.maxFontMultiplier}
                  style={{
                    color: isSelected ? palette.accent : palette.text,
                    fontSize: tokens.typography.caption.fontSize,
                    lineHeight: tokens.typography.caption.lineHeight,
                    fontWeight: tokens.typography.bodyStrong.fontWeight,
                  }}
                >
                  {isSelected ? `${selectedIdx + 1}. ${label}` : label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Button
          testID="group-apply-button"
          variant="secondary"
          label={loadingGroup ? 'Grouping\u2026' : 'Group'}
          loading={loadingGroup}
          disabled={loadingGroup || dimensions.length === 0}
          onPress={() => onApplyGroup(1)}
        />
      </View>

      {groupError ? (
        <StateBanner
          testID="report-group-error"
          tone="error"
          title="Grouping unavailable"
          message={groupError.message}
          supportCode={groupError.requestId}
        />
      ) : null}

      {groupResponse && !groupError ? (
        <View style={{ gap: tokens.spacing.sm }}>
          {groupResponse.summary.length > 0 ? (
            <View testID="report-summary-cards" style={{ gap: tokens.spacing.sm }}>
              <View style={[styles.summaryGrid, { gap: tokens.spacing.sm }]}>
                {groupResponse.summary.map((card) => (
                  <View
                    key={card.id}
                    testID={`report-summary-card-${card.id}`}
                    style={{
                      flexGrow: 1,
                      backgroundColor: palette.surface,
                      borderColor: palette.border,
                      borderWidth: tokens.layout.borderWidth,
                      borderRadius: tokens.radius.md,
                      padding: tokens.spacing.md,
                      gap: tokens.spacing.xs,
                    }}
                  >
                    <Text
                      style={{
                        color: palette.textMuted,
                        fontSize: tokens.typography.caption.fontSize,
                        lineHeight: tokens.typography.caption.lineHeight,
                      }}
                    >
                      {card.label}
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
                      {formatSummaryCardValue(card, manifest.columns)}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {groupResponse.groups.length === 0 ? (
            <StateBanner
              testID="report-group-empty"
              tone="info"
              title="No groups"
              message="No groups match the selected dimensions and filters."
            />
          ) : (
            <View style={{ gap: tokens.spacing.sm }}>
              {groupResponse.groups.map((group) => {
                const isExpanded = expandedKeys.has(group.key);
                const drillState = drillByGroupKey[group.key];
                const rows: readonly ReportResultRow[] = group.drill
                  ? (drillState?.rows ?? [])
                  : (group.pieces ?? []);
                const titleText = groupResponse.dimensions
                  .map((dim) => `${colMap.get(dim)?.label ?? dim}: ${group.values[dim] ?? '—'}`)
                  .join(' · ');

                return (
                  <View
                    key={group.key}
                    style={{
                      backgroundColor: palette.surface,
                      borderColor: isExpanded ? palette.accent : palette.border,
                      borderWidth: tokens.layout.borderWidth,
                      borderRadius: tokens.radius.md,
                      overflow: 'hidden',
                    }}
                  >
                    <Pressable
                      testID={`group-node-${group.key}`}
                      accessibilityRole="button"
                      accessibilityLabel={titleText}
                      accessibilityState={{ expanded: isExpanded }}
                      onPress={() => handleToggleNode(group)}
                      style={{
                        minHeight: platformAdapter.minTouchTarget,
                        padding: tokens.spacing.md,
                        gap: tokens.spacing.xs,
                        backgroundColor: isExpanded ? palette.surfaceRaised : palette.surface,
                      }}
                    >
                      <View style={[styles.rowBetween, { gap: tokens.spacing.sm }]}>
                        <View style={[styles.rowCenter, styles.flex, { gap: tokens.spacing.xs }]}>
                          {isExpanded ? (
                            <ChevronDown size={tokens.layout.iconSizeSm} color={palette.accent} />
                          ) : (
                            <ChevronRight
                              size={tokens.layout.iconSizeSm}
                              color={palette.textMuted}
                            />
                          )}
                          <Text
                            style={[
                              styles.flex,
                              {
                                color: palette.text,
                                fontSize: tokens.typography.bodyStrong.fontSize,
                                lineHeight: tokens.typography.bodyStrong.lineHeight,
                                fontWeight: tokens.typography.bodyStrong.fontWeight,
                              },
                            ]}
                          >
                            {titleText}
                          </Text>
                        </View>
                        <Text
                          style={{
                            color: palette.accent,
                            fontSize: tokens.typography.caption.fontSize,
                            lineHeight: tokens.typography.caption.lineHeight,
                            fontWeight: tokens.typography.bodyStrong.fontWeight,
                            fontVariant: [...tokens.typography.numeric.fontVariant],
                          }}
                        >
                          {group.count}
                        </Text>
                      </View>

                      <View style={[styles.wrapRow, { gap: tokens.spacing.md }]}>
                        {group.summary.map((card) => (
                          <View key={card.id} style={{ gap: tokens.spacing.xs }}>
                            <Text
                              style={{
                                color: palette.textMuted,
                                fontSize: tokens.typography.caption.fontSize,
                                lineHeight: tokens.typography.caption.lineHeight,
                              }}
                            >
                              {card.label}: {formatSummaryCardValue(card, manifest.columns)}
                            </Text>
                          </View>
                        ))}
                      </View>
                    </Pressable>

                    {isExpanded ? (
                      <View
                        style={{
                          borderTopColor: palette.border,
                          borderTopWidth: tokens.layout.borderWidth,
                          padding: tokens.spacing.md,
                          gap: tokens.spacing.sm,
                        }}
                      >
                        {group.drill && loadingDrillKey === group.key && rows.length === 0 ? (
                          <Text
                            style={{
                              color: palette.textMuted,
                              fontSize: tokens.typography.caption.fontSize,
                              lineHeight: tokens.typography.caption.lineHeight,
                            }}
                          >
                            Loading group records…
                          </Text>
                        ) : null}

                        {rows.length === 0 &&
                        loadingDrillKey !== group.key &&
                        !groupError &&
                        (!group.drill || drillState) ? (
                          <StateBanner
                            testID={`report-group-records-empty-${group.key}`}
                            tone="info"
                            title="No records"
                            message="No records match this group."
                          />
                        ) : null}

                        {rows.map((row) => (
                          <View
                            key={row.id}
                            testID={`group-piece-row-${group.key}-${row.id}`}
                            style={{
                              backgroundColor: palette.surfaceRaised,
                              borderColor: palette.border,
                              borderWidth: tokens.layout.borderWidth,
                              borderRadius: tokens.radius.sm,
                              padding: tokens.spacing.sm,
                              gap: tokens.spacing.xs,
                            }}
                          >
                            {visibleColumns.map((col) => (
                              <View
                                key={col.id}
                                style={[styles.rowBetween, { gap: tokens.spacing.sm }]}
                              >
                                <Text
                                  style={{
                                    color: palette.textMuted,
                                    fontSize: tokens.typography.caption.fontSize,
                                    lineHeight: tokens.typography.caption.lineHeight,
                                  }}
                                >
                                  {col.unit ? `${col.label} (${col.unit})` : col.label}
                                </Text>
                                <Text
                                  style={{
                                    color: palette.text,
                                    fontSize: tokens.typography.body.fontSize,
                                    lineHeight: tokens.typography.body.lineHeight,
                                    fontWeight: tokens.typography.bodyStrong.fontWeight,
                                    fontVariant:
                                      col.type === 'decimal' ||
                                      col.type === 'integer' ||
                                      col.type === 'date'
                                        ? [...tokens.typography.numeric.fontVariant]
                                        : undefined,
                                  }}
                                >
                                  {formatReportCellValue(row[col.id])}
                                </Text>
                              </View>
                            ))}
                          </View>
                        ))}

                        {group.drill && drillState ? (
                          <View
                            testID={`group-drill-page-${group.key}`}
                            style={[
                              styles.rowBetween,
                              {
                                paddingTop: tokens.spacing.xs,
                                gap: tokens.spacing.sm,
                              },
                            ]}
                          >
                            <Text
                              style={{
                                color: palette.textMuted,
                                fontSize: tokens.typography.caption.fontSize,
                                lineHeight: tokens.typography.caption.lineHeight,
                                fontVariant: [...tokens.typography.numeric.fontVariant],
                              }}
                            >
                              Page {drillState.page} of {drillState.pages}
                            </Text>
                            <View style={[styles.rowCenter, { gap: tokens.spacing.xs }]}>
                              <Pressable
                                testID={`group-drill-prev-${group.key}`}
                                accessibilityRole="button"
                                accessibilityLabel="Previous drill page"
                                accessibilityState={{
                                  disabled: loadingDrillKey === group.key || drillState.page <= 1,
                                }}
                                disabled={loadingDrillKey === group.key || drillState.page <= 1}
                                onPress={() => {
                                  void triggerHaptic('selectionTick');
                                  onDrillGroupPage(group.key, drillState.page - 1);
                                }}
                                style={{
                                  minHeight: platformAdapter.minTouchTarget,
                                  minWidth: platformAdapter.minTouchTarget,
                                  paddingHorizontal: tokens.spacing.md,
                                  borderRadius: tokens.radius.pill,
                                  borderWidth: tokens.layout.borderWidth,
                                  borderColor: palette.border,
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  opacity:
                                    loadingDrillKey === group.key || drillState.page <= 1
                                      ? DISABLED_OPACITY
                                      : 1,
                                }}
                              >
                                <Text
                                  style={{
                                    color: palette.text,
                                    fontSize: tokens.typography.caption.fontSize,
                                    lineHeight: tokens.typography.caption.lineHeight,
                                  }}
                                >
                                  Prev
                                </Text>
                              </Pressable>
                              <Pressable
                                testID={`group-drill-next-${group.key}`}
                                accessibilityRole="button"
                                accessibilityLabel="Next drill page"
                                accessibilityState={{
                                  disabled:
                                    loadingDrillKey === group.key ||
                                    drillState.page >= drillState.pages,
                                }}
                                disabled={
                                  loadingDrillKey === group.key ||
                                  drillState.page >= drillState.pages
                                }
                                onPress={() => {
                                  void triggerHaptic('selectionTick');
                                  onDrillGroupPage(group.key, drillState.page + 1);
                                }}
                                style={{
                                  minHeight: platformAdapter.minTouchTarget,
                                  minWidth: platformAdapter.minTouchTarget,
                                  paddingHorizontal: tokens.spacing.md,
                                  borderRadius: tokens.radius.pill,
                                  borderWidth: tokens.layout.borderWidth,
                                  borderColor: palette.border,
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  opacity:
                                    loadingDrillKey === group.key ||
                                    drillState.page >= drillState.pages
                                      ? DISABLED_OPACITY
                                      : 1,
                                }}
                              >
                                <Text
                                  style={{
                                    color: palette.text,
                                    fontSize: tokens.typography.caption.fontSize,
                                    lineHeight: tokens.typography.caption.lineHeight,
                                  }}
                                >
                                  Next
                                </Text>
                              </Pressable>
                            </View>
                          </View>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                );
              })}

              {groupResponse.pages > 1 ? (
                <View
                  testID="report-group-pagination-bar"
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
                  <Text
                    style={{
                      color: palette.textMuted,
                      fontSize: tokens.typography.caption.fontSize,
                      lineHeight: tokens.typography.caption.lineHeight,
                      fontVariant: [...tokens.typography.numeric.fontVariant],
                    }}
                  >
                    Groups: Page {groupResponse.page} of {groupResponse.pages} (
                    {groupResponse.total_groups} groups)
                  </Text>
                  <View style={[styles.rowCenter, { gap: tokens.spacing.xs }]}>
                    <Pressable
                      testID="report-group-page-prev"
                      accessibilityRole="button"
                      accessibilityLabel="Previous group page"
                      accessibilityState={{ disabled: loadingGroup || groupResponse.page <= 1 }}
                      disabled={loadingGroup || groupResponse.page <= 1}
                      onPress={() => onApplyGroup(groupResponse.page - 1)}
                      style={{
                        minHeight: platformAdapter.minTouchTarget,
                        minWidth: platformAdapter.minTouchTarget,
                        paddingHorizontal: tokens.spacing.md,
                        borderRadius: tokens.radius.pill,
                        borderWidth: tokens.layout.borderWidth,
                        borderColor: palette.border,
                        alignItems: 'center',
                        justifyContent: 'center',
                        opacity: loadingGroup || groupResponse.page <= 1 ? DISABLED_OPACITY : 1,
                      }}
                    >
                      <Text
                        style={{
                          color: palette.text,
                          fontSize: tokens.typography.caption.fontSize,
                          lineHeight: tokens.typography.caption.lineHeight,
                        }}
                      >
                        Prev
                      </Text>
                    </Pressable>
                    <Pressable
                      testID="report-group-page-next"
                      accessibilityRole="button"
                      accessibilityLabel="Next group page"
                      accessibilityState={{
                        disabled: loadingGroup || groupResponse.page >= groupResponse.pages,
                      }}
                      disabled={loadingGroup || groupResponse.page >= groupResponse.pages}
                      onPress={() => onApplyGroup(groupResponse.page + 1)}
                      style={{
                        minHeight: platformAdapter.minTouchTarget,
                        minWidth: platformAdapter.minTouchTarget,
                        paddingHorizontal: tokens.spacing.md,
                        borderRadius: tokens.radius.pill,
                        borderWidth: tokens.layout.borderWidth,
                        borderColor: palette.border,
                        alignItems: 'center',
                        justifyContent: 'center',
                        opacity:
                          loadingGroup || groupResponse.page >= groupResponse.pages
                            ? DISABLED_OPACITY
                            : 1,
                      }}
                    >
                      <Text
                        style={{
                          color: palette.text,
                          fontSize: tokens.typography.caption.fontSize,
                          lineHeight: tokens.typography.caption.lineHeight,
                        }}
                      >
                        Next
                      </Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}
            </View>
          )}
        </View>
      ) : null}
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
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
});
