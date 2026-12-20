import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Calendar, Check, ChevronDown, RefreshCw, X } from 'lucide-react-native';

import {
  REPORT_COPY,
  validateCustomDateRange,
  type CustomDateRangeValue,
  type QuickRangeKey,
  type ReportFilterValue,
  type ReportFiltersMap,
  type ReportParameter,
} from '@/reports';
import { triggerHaptic } from '@/theme/haptics';
import { getPlatformAdapter } from '@/theme/platform';
import { useTheme } from '@/theme/ThemeContext';

export interface FilterOptionLoadState {
  readonly values: readonly string[];
  readonly loading: boolean;
  readonly error: string | null;
  readonly truncated: boolean;
}

export interface ReportFilterRowsProps {
  readonly parameters: readonly ReportParameter[];
  readonly filters: ReportFiltersMap;
  readonly optionsByParam: Readonly<Record<string, FilterOptionLoadState>>;
  readonly showDateErrors?: boolean;
  readonly disabled?: boolean;
  readonly onChangeFilter: (paramId: string, value: ReportFilterValue) => void;
  readonly onRetryOptions: (paramId: string) => void;
}

const QUICK_RANGE_OPTIONS: readonly { readonly key: QuickRangeKey; readonly label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'this_week', label: 'This week' },
  { key: 'this_month', label: 'This month' },
  { key: 'last_month', label: 'Last month' },
  { key: 'this_financial_year', label: 'This FY' },
];

function isCustomDateRange(value: ReportFilterValue | undefined): value is CustomDateRangeValue {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    'from' in value &&
    'to' in value
  );
}

function summarizeSelectValue(value: ReportFilterValue | undefined): string {
  if (value === 'all') {
    return 'All';
  }
  if (typeof value === 'string' && value.length > 0) {
    return value;
  }
  return 'Select option';
}

function summarizeMultiSelectValue(value: ReportFilterValue | undefined): string {
  if (value === 'all') {
    return 'All';
  }
  if (Array.isArray(value) && value.length > 0) {
    if (value.length <= 2) {
      return value.join(', ');
    }
    return `${value.length} selected`;
  }
  return 'Select options';
}

export function ReportFilterRows({
  parameters,
  filters,
  optionsByParam,
  showDateErrors = false,
  disabled = false,
  onChangeFilter,
  onRetryOptions,
}: ReportFilterRowsProps) {
  const { palette, tokens } = useTheme();
  const platformAdapter = getPlatformAdapter();
  const [expandedParams, setExpandedParams] = useState<Readonly<Record<string, boolean>>>({});

  const toggleExpanded = (paramId: string) => {
    void triggerHaptic('selectionTick');
    setExpandedParams((prev) => ({
      ...prev,
      [paramId]: !prev[paramId],
    }));
  };

  return (
    <View testID="report-filter-rows" style={{ gap: tokens.spacing.base }}>
      {parameters.map((param) => {
        const rawValue = filters[param.id];

        if (param.type === 'date_range') {
          const customActive = isCustomDateRange(rawValue);
          const customRange: CustomDateRangeValue = customActive ? rawValue : { from: '', to: '' };
          const hasTypedCustom = customRange.from.length > 0 || customRange.to.length > 0;
          const dateError =
            customActive && (hasTypedCustom || showDateErrors)
              ? validateCustomDateRange(customRange)
              : null;

          return (
            <View
              key={param.id}
              testID={`filter-row-${param.id}`}
              style={[
                styles.filterCard,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                  borderWidth: tokens.layout.borderWidth,
                  borderRadius: tokens.radius.md,
                  padding: tokens.spacing.md,
                  gap: tokens.spacing.sm,
                },
              ]}
            >
              <View style={[styles.labelRow, { gap: tokens.spacing.xs }]}>
                <Calendar size={tokens.layout.iconSizeSm} color={palette.textMuted} />
                <Text
                  style={{
                    color: palette.text,
                    fontSize: tokens.typography.bodyStrong.fontSize,
                    lineHeight: tokens.typography.bodyStrong.lineHeight,
                    fontWeight: tokens.typography.bodyStrong.fontWeight,
                  }}
                >
                  {param.label}
                  {param.required ? ' *' : ''}
                </Text>
              </View>

              <View style={[styles.chipWrap, { gap: tokens.spacing.xs }]}>
                {QUICK_RANGE_OPTIONS.map((option) => {
                  const selected = rawValue === option.key;
                  return (
                    <Pressable
                      key={option.key}
                      testID={`filter-quick-range-${param.id}-${option.key}`}
                      accessibilityRole="button"
                      accessibilityLabel={`${param.label} ${option.label}`}
                      accessibilityState={{ selected, disabled }}
                      disabled={disabled}
                      onPress={() => {
                        void triggerHaptic('selectionTick');
                        onChangeFilter(param.id, option.key);
                      }}
                      style={{
                        minHeight: platformAdapter.minTouchTarget,
                        paddingHorizontal: tokens.spacing.md,
                        borderRadius: tokens.radius.pill,
                        backgroundColor: selected ? palette.primary : palette.surfaceRaised,
                        borderWidth: tokens.layout.borderWidth,
                        borderColor: selected ? palette.primary : palette.border,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text
                        style={{
                          color: selected ? palette.onPrimary : palette.text,
                          fontSize: tokens.typography.caption.fontSize,
                          lineHeight: tokens.typography.caption.lineHeight,
                          fontWeight: tokens.typography.bodyStrong.fontWeight,
                        }}
                      >
                        {option.label}
                      </Text>
                    </Pressable>
                  );
                })}

                <Pressable
                  testID={`filter-quick-range-${param.id}-custom`}
                  accessibilityRole="button"
                  accessibilityLabel={`${param.label} Custom`}
                  accessibilityState={{ selected: customActive, disabled }}
                  disabled={disabled}
                  onPress={() => {
                    void triggerHaptic('selectionTick');
                    if (!customActive) {
                      onChangeFilter(param.id, { from: '', to: '' });
                    }
                  }}
                  style={{
                    minHeight: platformAdapter.minTouchTarget,
                    paddingHorizontal: tokens.spacing.md,
                    borderRadius: tokens.radius.pill,
                    backgroundColor: customActive ? palette.primary : palette.surfaceRaised,
                    borderWidth: tokens.layout.borderWidth,
                    borderColor: customActive ? palette.primary : palette.border,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text
                    style={{
                      color: customActive ? palette.onPrimary : palette.text,
                      fontSize: tokens.typography.caption.fontSize,
                      lineHeight: tokens.typography.caption.lineHeight,
                      fontWeight: tokens.typography.bodyStrong.fontWeight,
                    }}
                  >
                    Custom
                  </Text>
                </Pressable>
              </View>

              {customActive ? (
                <View style={{ gap: tokens.spacing.sm }}>
                  <View style={[styles.dateInputsRow, { gap: tokens.spacing.sm }]}>
                    <View style={styles.flex}>
                      <Text
                        style={{
                          color: palette.textMuted,
                          fontSize: tokens.typography.caption.fontSize,
                          lineHeight: tokens.typography.caption.lineHeight,
                          marginBottom: tokens.spacing.xs,
                        }}
                      >
                        From (YYYY-MM-DD)
                      </Text>
                      <TextInput
                        testID={`filter-date-from-${param.id}`}
                        accessibilityLabel={`${param.label} From date`}
                        editable={!disabled}
                        value={customRange.from}
                        placeholder="YYYY-MM-DD"
                        placeholderTextColor={palette.textMuted}
                        autoCapitalize="none"
                        autoCorrect={false}
                        maxLength={10}
                        onChangeText={(nextFrom) => {
                          onChangeFilter(param.id, {
                            from: nextFrom,
                            to: customRange.to,
                          });
                        }}
                        style={{
                          minHeight: platformAdapter.minTouchTarget,
                          borderRadius: tokens.radius.sm,
                          borderWidth: tokens.layout.borderWidth,
                          borderColor: dateError ? palette.danger : palette.border,
                          backgroundColor: palette.surfaceRaised,
                          paddingHorizontal: tokens.spacing.md,
                          color: palette.text,
                          fontSize: tokens.typography.body.fontSize,
                          fontVariant: [...tokens.typography.numeric.fontVariant],
                        }}
                      />
                    </View>

                    <View style={styles.flex}>
                      <Text
                        style={{
                          color: palette.textMuted,
                          fontSize: tokens.typography.caption.fontSize,
                          lineHeight: tokens.typography.caption.lineHeight,
                          marginBottom: tokens.spacing.xs,
                        }}
                      >
                        To (YYYY-MM-DD)
                      </Text>
                      <TextInput
                        testID={`filter-date-to-${param.id}`}
                        accessibilityLabel={`${param.label} To date`}
                        editable={!disabled}
                        value={customRange.to}
                        placeholder="YYYY-MM-DD"
                        placeholderTextColor={palette.textMuted}
                        autoCapitalize="none"
                        autoCorrect={false}
                        maxLength={10}
                        onChangeText={(nextTo) => {
                          onChangeFilter(param.id, {
                            from: customRange.from,
                            to: nextTo,
                          });
                        }}
                        style={{
                          minHeight: platformAdapter.minTouchTarget,
                          borderRadius: tokens.radius.sm,
                          borderWidth: tokens.layout.borderWidth,
                          borderColor: dateError ? palette.danger : palette.border,
                          backgroundColor: palette.surfaceRaised,
                          paddingHorizontal: tokens.spacing.md,
                          color: palette.text,
                          fontSize: tokens.typography.body.fontSize,
                          fontVariant: [...tokens.typography.numeric.fontVariant],
                        }}
                      />
                    </View>
                  </View>

                  {dateError ? (
                    <Text
                      testID={`filter-date-error-${param.id}`}
                      accessibilityRole="alert"
                      style={{
                        color: palette.danger,
                        fontSize: tokens.typography.caption.fontSize,
                        lineHeight: tokens.typography.caption.lineHeight,
                        fontWeight: tokens.typography.bodyStrong.fontWeight,
                      }}
                    >
                      {dateError}
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        }

        if (param.type === 'text') {
          const textVal = typeof rawValue === 'string' ? rawValue : '';
          return (
            <View
              key={param.id}
              testID={`filter-row-${param.id}`}
              style={[
                styles.filterCard,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                  borderWidth: tokens.layout.borderWidth,
                  borderRadius: tokens.radius.md,
                  padding: tokens.spacing.md,
                  gap: tokens.spacing.xs,
                },
              ]}
            >
              <Text
                style={{
                  color: palette.text,
                  fontSize: tokens.typography.bodyStrong.fontSize,
                  lineHeight: tokens.typography.bodyStrong.lineHeight,
                  fontWeight: tokens.typography.bodyStrong.fontWeight,
                }}
              >
                {param.label}
                {param.required ? ' *' : ''}
              </Text>
              <View
                style={[
                  styles.textBoxRow,
                  {
                    minHeight: platformAdapter.minTouchTarget,
                    borderRadius: tokens.radius.sm,
                    borderWidth: tokens.layout.borderWidth,
                    borderColor: palette.border,
                    backgroundColor: palette.surfaceRaised,
                    paddingLeft: tokens.spacing.md,
                    paddingRight: textVal.length > 0 ? tokens.spacing.xs : tokens.spacing.md,
                  },
                ]}
              >
                <TextInput
                  testID={`filter-text-${param.id}`}
                  accessibilityLabel={param.label}
                  editable={!disabled}
                  value={textVal}
                  maxLength={100}
                  placeholder={`Enter ${param.label.toLowerCase()}`}
                  placeholderTextColor={palette.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  onChangeText={(next) => {
                    onChangeFilter(param.id, next);
                  }}
                  style={[
                    styles.flex,
                    {
                      color: palette.text,
                      fontSize: tokens.typography.body.fontSize,
                      lineHeight: tokens.typography.body.lineHeight,
                    },
                  ]}
                />
                {textVal.length > 0 && !disabled ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Clear ${param.label}`}
                    onPress={() => onChangeFilter(param.id, null)}
                    style={{
                      minWidth: platformAdapter.minTouchTarget,
                      minHeight: platformAdapter.minTouchTarget,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <X size={tokens.layout.iconSizeSm} color={palette.textMuted} />
                  </Pressable>
                ) : null}
              </View>
            </View>
          );
        }

        const optState: FilterOptionLoadState = optionsByParam[param.id] ?? {
          values: [],
          loading: false,
          error: null,
          truncated: false,
        };
        const isExpanded = Boolean(expandedParams[param.id]);
        const isMulti = param.type === 'multi_select';
        const selectedSet = new Set(Array.isArray(rawValue) ? rawValue : []);

        return (
          <View
            key={param.id}
            testID={`filter-row-${param.id}`}
            style={[
              styles.filterCard,
              {
                backgroundColor: palette.surface,
                borderColor: palette.border,
                borderWidth: tokens.layout.borderWidth,
                borderRadius: tokens.radius.md,
                padding: tokens.spacing.md,
                gap: tokens.spacing.sm,
              },
            ]}
          >
            <Text
              style={{
                color: palette.text,
                fontSize: tokens.typography.bodyStrong.fontSize,
                lineHeight: tokens.typography.bodyStrong.lineHeight,
                fontWeight: tokens.typography.bodyStrong.fontWeight,
              }}
            >
              {param.label}
              {param.required ? ' *' : ''}
            </Text>

            <Pressable
              testID={isMulti ? `filter-multi-select-${param.id}` : `filter-select-${param.id}`}
              accessibilityRole="button"
              accessibilityLabel={`${param.label} filter`}
              accessibilityState={{ expanded: isExpanded, disabled }}
              disabled={disabled}
              onPress={() => toggleExpanded(param.id)}
              style={{
                minHeight: platformAdapter.minTouchTarget,
                borderRadius: tokens.radius.sm,
                borderWidth: tokens.layout.borderWidth,
                borderColor: isExpanded ? palette.accent : palette.border,
                backgroundColor: palette.surfaceRaised,
                paddingHorizontal: tokens.spacing.md,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: tokens.spacing.sm,
              }}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.flex,
                  {
                    color: rawValue ? palette.text : palette.textMuted,
                    fontSize: tokens.typography.body.fontSize,
                    lineHeight: tokens.typography.body.lineHeight,
                  },
                ]}
              >
                {isMulti ? summarizeMultiSelectValue(rawValue) : summarizeSelectValue(rawValue)}
              </Text>
              {optState.loading ? (
                <ActivityIndicator size="small" color={palette.accent} />
              ) : (
                <ChevronDown size={tokens.layout.iconSizeSm} color={palette.textMuted} />
              )}
            </Pressable>

            {optState.error ? (
              <View style={[styles.inlineMetaRow, { gap: tokens.spacing.sm }]}>
                <Text
                  style={[
                    styles.flex,
                    {
                      color: palette.danger,
                      fontSize: tokens.typography.caption.fontSize,
                      lineHeight: tokens.typography.caption.lineHeight,
                    },
                  ]}
                >
                  {optState.error}
                </Text>
                <Pressable
                  testID={`filter-options-retry-${param.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Retry ${param.label} options`}
                  disabled={disabled}
                  onPress={() => {
                    void triggerHaptic('primaryTap');
                    onRetryOptions(param.id);
                  }}
                  style={{
                    minHeight: platformAdapter.minTouchTarget,
                    paddingHorizontal: tokens.spacing.md,
                    borderRadius: tokens.radius.pill,
                    borderWidth: tokens.layout.borderWidth,
                    borderColor: palette.danger,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: tokens.spacing.xs,
                  }}
                >
                  <RefreshCw size={tokens.layout.iconSizeSm} color={palette.danger} />
                  <Text
                    style={{
                      color: palette.danger,
                      fontSize: tokens.typography.caption.fontSize,
                      lineHeight: tokens.typography.caption.lineHeight,
                      fontWeight: tokens.typography.bodyStrong.fontWeight,
                    }}
                  >
                    Retry
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {optState.truncated ? (
              <Text
                testID={`filter-options-truncated-${param.id}`}
                style={{
                  color: palette.warning,
                  fontSize: tokens.typography.caption.fontSize,
                  lineHeight: tokens.typography.caption.lineHeight,
                }}
              >
                {REPORT_COPY.OPTIONS_TRUNCATED}
              </Text>
            ) : null}

            {isExpanded ? (
              <View style={{ gap: tokens.spacing.xs }}>
                <Pressable
                  testID={`filter-option-${param.id}-all`}
                  accessibilityRole="button"
                  accessibilityLabel={`${param.label} All`}
                  accessibilityState={{ selected: rawValue === 'all', disabled }}
                  disabled={disabled}
                  onPress={() => {
                    void triggerHaptic('selectionTick');
                    if (isMulti) {
                      onChangeFilter(param.id, rawValue === 'all' ? null : 'all');
                    } else {
                      onChangeFilter(param.id, rawValue === 'all' ? null : 'all');
                      setExpandedParams((prev) => ({ ...prev, [param.id]: false }));
                    }
                  }}
                  style={{
                    minHeight: platformAdapter.minTouchTarget,
                    paddingHorizontal: tokens.spacing.md,
                    borderRadius: tokens.radius.sm,
                    borderWidth: tokens.layout.borderWidth,
                    borderColor: rawValue === 'all' ? palette.accent : palette.border,
                    backgroundColor: rawValue === 'all' ? palette.surface : palette.surfaceRaised,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <Text
                    style={{
                      color: palette.text,
                      fontSize: tokens.typography.body.fontSize,
                      lineHeight: tokens.typography.body.lineHeight,
                      fontWeight:
                        rawValue === 'all'
                          ? tokens.typography.bodyStrong.fontWeight
                          : tokens.typography.body.fontWeight,
                    }}
                  >
                    All
                  </Text>
                  {rawValue === 'all' ? (
                    <Check size={tokens.layout.iconSizeSm} color={palette.accent} />
                  ) : null}
                </Pressable>

                {optState.values.map((optionValue) => {
                  const isSelected = isMulti
                    ? selectedSet.has(optionValue)
                    : rawValue === optionValue;

                  return (
                    <Pressable
                      key={optionValue}
                      testID={`filter-option-${param.id}-${optionValue}`}
                      accessibilityRole="button"
                      accessibilityLabel={`${param.label} ${optionValue}`}
                      accessibilityState={{ selected: isSelected, disabled }}
                      disabled={disabled}
                      onPress={() => {
                        void triggerHaptic('selectionTick');
                        if (isMulti) {
                          const currentList = Array.isArray(rawValue) ? [...rawValue] : [];
                          const nextList = currentList.includes(optionValue)
                            ? currentList.filter((item) => item !== optionValue)
                            : [...currentList, optionValue];
                          // multi_select NEVER stores or sends []
                          onChangeFilter(param.id, nextList.length === 0 ? null : nextList);
                        } else {
                          onChangeFilter(param.id, isSelected ? null : optionValue);
                          setExpandedParams((prev) => ({ ...prev, [param.id]: false }));
                        }
                      }}
                      style={{
                        minHeight: platformAdapter.minTouchTarget,
                        paddingHorizontal: tokens.spacing.md,
                        borderRadius: tokens.radius.sm,
                        borderWidth: tokens.layout.borderWidth,
                        borderColor: isSelected ? palette.accent : palette.border,
                        backgroundColor: isSelected ? palette.surface : palette.surfaceRaised,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: tokens.spacing.sm,
                      }}
                    >
                      <Text
                        style={[
                          styles.flex,
                          {
                            color: palette.text,
                            fontSize: tokens.typography.body.fontSize,
                            lineHeight: tokens.typography.body.lineHeight,
                            fontWeight: isSelected
                              ? tokens.typography.bodyStrong.fontWeight
                              : tokens.typography.body.fontWeight,
                          },
                        ]}
                      >
                        {optionValue}
                      </Text>
                      {isSelected ? (
                        <Check size={tokens.layout.iconSizeSm} color={palette.accent} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  filterCard: {
    width: '100%',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dateInputsRow: {
    flexDirection: 'row',
  },
  textBoxRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  inlineMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  flex: {
    flex: 1,
  },
});
