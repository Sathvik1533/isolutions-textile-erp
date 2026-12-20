import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FileSpreadsheet, FileText, Printer } from 'lucide-react-native';

import { StateBanner } from '@/components/StateBanner';
import {
  REPORT_COPY,
  type ReportCellValue,
  type ReportColumn,
  type ReportManifest,
  type ReportOutputType,
  type ReportResultRow,
  type ReportSearchResponse,
  type ReportSearchState,
  type ReportSummaryCard,
} from '@/reports';
import { triggerHaptic } from '@/theme/haptics';
import { getPlatformAdapter } from '@/theme/platform';
import { useTheme } from '@/theme/ThemeContext';

const OUTPUT_META: Readonly<
  Record<ReportOutputType, { readonly label: string; readonly Icon: typeof FileSpreadsheet }>
> = {
  excel: { label: 'Excel', Icon: FileSpreadsheet },
  pdf: { label: 'PDF', Icon: FileText },
  print: { label: 'Print', Icon: Printer },
};

const DISABLED_OPACITY = 0.5;

export function formatReportCellValue(value: ReportCellValue | undefined): string {
  if (value === null || value === undefined) {
    return '—';
  }
  return String(value);
}

export function formatSummaryCardValue(
  card: ReportSummaryCard,
  columns: readonly ReportColumn[],
): string {
  if (card.value === null || card.value === undefined) {
    return '—';
  }
  const unit = card.column ? (columns.find((col) => col.id === card.column)?.unit ?? null) : null;
  return unit ? `${String(card.value)} ${unit}` : String(card.value);
}

export interface ReportOutputsBarProps {
  readonly outputs: readonly ReportOutputType[];
  readonly outputsEnabled: boolean;
  readonly outputNotice: string | null;
  readonly onPressOutput: (output: ReportOutputType) => void;
}

export function ReportOutputsBar({
  outputs,
  outputsEnabled,
  outputNotice,
  onPressOutput,
}: ReportOutputsBarProps) {
  const { palette, tokens } = useTheme();
  const platformAdapter = getPlatformAdapter();

  if (outputs.length === 0) {
    return null;
  }

  return (
    <View testID="report-outputs-bar" style={{ gap: tokens.spacing.sm }}>
      <View style={[styles.outputsRow, { gap: tokens.spacing.sm }]}>
        {outputs.map((output) => {
          const meta = OUTPUT_META[output];
          const Icon = meta.Icon;
          const isDisabled = !outputsEnabled;
          return (
            <Pressable
              key={output}
              testID={`report-output-${output}`}
              accessibilityRole="button"
              accessibilityLabel={meta.label}
              accessibilityState={{ disabled: isDisabled }}
              disabled={isDisabled}
              onPress={() => {
                if (isDisabled) {
                  return;
                }
                void triggerHaptic('selectionTick');
                onPressOutput(output);
              }}
              style={{
                flex: 1,
                minHeight: platformAdapter.minTouchTarget,
                borderRadius: tokens.radius.pill,
                borderWidth: tokens.layout.borderWidth,
                borderColor: palette.border,
                backgroundColor: palette.surface,
                paddingHorizontal: tokens.spacing.md,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: tokens.spacing.xs,
                opacity: isDisabled ? DISABLED_OPACITY : 1,
              }}
            >
              <Icon
                size={tokens.layout.iconSizeSm}
                color={isDisabled ? palette.textMuted : palette.accent}
              />
              <Text
                maxFontSizeMultiplier={platformAdapter.maxFontMultiplier}
                style={{
                  color: isDisabled ? palette.textMuted : palette.text,
                  fontSize: tokens.typography.caption.fontSize,
                  lineHeight: tokens.typography.caption.lineHeight,
                  fontWeight: tokens.typography.bodyStrong.fontWeight,
                }}
              >
                {meta.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {outputNotice ? (
        <StateBanner
          testID="report-output-notice"
          tone="info"
          title="Export unavailable"
          message={outputNotice}
        />
      ) : null}
    </View>
  );
}

export interface ReportResultsHeaderSectionProps {
  readonly manifest: ReportManifest;
  readonly searchState: ReportSearchState;
  readonly outputNotice: string | null;
  readonly onPressOutput: (output: ReportOutputType) => void;
}

export function ReportResultsHeaderSection({
  manifest,
  searchState,
  outputNotice,
  onPressOutput,
}: ReportResultsHeaderSectionProps) {
  const { palette, tokens } = useTheme();
  const result: ReportSearchResponse | null = searchState.result;

  return (
    <View style={{ gap: tokens.spacing.base }}>
      {searchState.error ? (
        <View
          testID="report-search-error"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={[
            styles.errorBox,
            {
              backgroundColor: palette.surface,
              borderColor: palette.danger,
              borderWidth: tokens.layout.borderWidth,
              borderRadius: tokens.radius.md,
              padding: tokens.spacing.base,
              gap: tokens.spacing.xs,
            },
          ]}
        >
          <Text
            style={{
              color: palette.danger,
              fontSize: tokens.typography.bodyStrong.fontSize,
              lineHeight: tokens.typography.bodyStrong.lineHeight,
              fontWeight: tokens.typography.bodyStrong.fontWeight,
            }}
          >
            {searchState.error.message}
          </Text>
          {searchState.error.detailPrompt ? (
            <Text
              style={{
                color: palette.text,
                fontSize: tokens.typography.body.fontSize,
                lineHeight: tokens.typography.body.lineHeight,
              }}
            >
              {searchState.error.detailPrompt}
            </Text>
          ) : null}
          {searchState.error.requestId ? (
            <Text
              selectable
              style={{
                color: palette.textMuted,
                fontSize: tokens.typography.caption.fontSize,
                lineHeight: tokens.typography.caption.lineHeight,
                fontVariant: [...tokens.typography.numeric.fontVariant],
              }}
            >
              Support code: {searchState.error.requestId}
            </Text>
          ) : null}
        </View>
      ) : null}

      <ReportOutputsBar
        outputs={manifest.outputs}
        outputsEnabled={searchState.outputsEnabled}
        outputNotice={outputNotice}
        onPressOutput={onPressOutput}
      />

      {!searchState.hasSearched && !result && !searchState.error ? (
        <StateBanner
          testID="report-initial-state"
          tone="info"
          title="Search required"
          message={REPORT_COPY.INITIAL}
        />
      ) : null}

      {result && result.total_rows === 0 ? (
        <StateBanner
          testID="report-empty-result"
          tone="info"
          title="No records"
          message={REPORT_COPY.EMPTY}
        />
      ) : null}

      {result && result.total_rows > 0 && result.summary.length > 0 ? (
        <View testID="report-summary-cards" style={{ gap: tokens.spacing.sm }}>
          <View style={[styles.summaryGrid, { gap: tokens.spacing.sm }]}>
            {result.summary.map((card) => (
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

      {result && result.total_rows > result.rows.length ? (
        <View
          testID="report-first-page-indicator"
          style={{
            backgroundColor: palette.surfaceRaised,
            borderColor: palette.border,
            borderWidth: tokens.layout.borderWidth,
            borderRadius: tokens.radius.sm,
            paddingHorizontal: tokens.spacing.md,
            paddingVertical: tokens.spacing.sm,
          }}
        >
          <Text
            style={{
              color: palette.textMuted,
              fontSize: tokens.typography.caption.fontSize,
              lineHeight: tokens.typography.caption.lineHeight,
              fontVariant: [...tokens.typography.numeric.fontVariant],
            }}
          >
            Showing {result.rows.length} of {result.total_rows} (first page)
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export interface ReportResultRowCardProps {
  readonly row: ReportResultRow;
  readonly visibleColumns: readonly ReportColumn[];
}

export function ReportResultRowCard({ row, visibleColumns }: ReportResultRowCardProps) {
  const { palette, tokens } = useTheme();
  const platformAdapter = getPlatformAdapter();

  return (
    <View
      testID={`report-result-row-${row.id}`}
      style={{
        backgroundColor: palette.surface,
        borderColor: palette.border,
        borderWidth: tokens.layout.borderWidth,
        borderRadius: tokens.radius.md,
        padding: tokens.spacing.md,
        gap: tokens.spacing.xs,
        elevation: Math.min(tokens.elevation[0].elevation, platformAdapter.maxElevation),
      }}
    >
      {visibleColumns.map((col) => {
        const formatted = formatReportCellValue(row[col.id]);
        const isNumericOrDate =
          col.type === 'decimal' || col.type === 'integer' || col.type === 'date';

        return (
          <View key={col.id} style={[styles.cellRow, { gap: tokens.spacing.sm }]}>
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
                fontVariant: isNumericOrDate
                  ? [...tokens.typography.numeric.fontVariant]
                  : undefined,
              }}
            >
              {formatted}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  outputsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  errorBox: {
    width: '100%',
  },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  cellRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
