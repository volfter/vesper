import * as Clipboard from 'expo-clipboard';
import { Check, ChevronDown, ChevronUp, Copy, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { NextIncome } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import { MIN_TOUCH, glassBackdropFilter, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { OccurrenceSummary, ScheduledPayment } from '@/utils/dateEngine';
import { evaluateExpression } from '@/utils/expression';
import { CURRENCY_PRESETS, currencySymbol, normalizeCurrency, formatDayMonth, formatMoney } from '@/utils/format';
import { hapticImpactLight, hapticSelection, hapticSuccess } from '@/utils/haptics';

import { GlassBackdrop } from './GlassSurface';
import { SegmentedControl } from './SegmentedControl';

interface CalculatorSheetProps {
  summary: OccurrenceSummary;
  nextIncome: NextIncome | null;
  /**
   * Every occurrence of the active period. The checklist keeps one row per
   * charge — a repeating payment with two dates in the period is two rows —
   * and subtracts them one at a time.
   */
  rows: readonly ScheduledPayment[];
  onClose: () => void;
}

interface ChecklistItem {
  /** Occurrence id: the same template can appear twice in one period. */
  id: string;
  title: string;
  amount: number;
}

/** 4×5 grid: the row of functions, three digit rows, the wide zero block. */
const KEYPAD_ROWS = [
  ['C', '⌫', '%', '÷'],
  ['7', '8', '9', '×'],
  ['4', '5', '6', '−'],
  ['1', '2', '3', '+'],
  ['00', '0', ',', '='],
] as const;

/** Display-only grouping: "1234.5" → "1 234,5", operators stay as they are. */
function groupDigits(text: string): string {
  return text.replace(/\d+(?:[.,]\d+)?/g, (match) => {
    const [integer, fraction] = match.split(/[.,]/);
    const grouped = (integer ?? '').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return fraction === undefined ? grouped : `${grouped},${fraction}`;
  });
}

function roundCents(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Calculator over the active period: quick pills pull the known totals in,
 * the checklist subtracts single charges, and the keypad does the rest.
 * Evaluation goes through the safe parser in `utils/expression` — never `eval`.
 */
export function CalculatorSheet({ summary, nextIncome, rows, onClose }: CalculatorSheetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  const insets = useSafeAreaInsets();

  const [currency, setCurrency] = useState(() =>
    normalizeCurrency(summary.byCurrency[0]?.currency ?? nextIncome?.currency),
  );
  const selectedSummary = summary.byCurrency.find((group) => group.currency === currency);
  const remainingTotal = selectedSummary?.remainingTotal ?? 0;
  const paidTotal = selectedSummary?.paidTotal ?? 0;
  const [expression, setExpression] = useState('');
  const [checked, setChecked] = useState<ReadonlySet<string>>(() => new Set());
  const [isListOpen, setIsListOpen] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  /**
   * Set by the quick pills: the next digit starts a fresh number instead of
   * appending to the pulled total (`− 5 444` then `5` → `5`).
   */
  const [awaitsNewNumber, setAwaitsNewNumber] = useState(false);

  /**
   * Checklist of what can still be taken off the card balance: one row per
   * occurrence of the period, priced, and not paid yet. Dedupe goes by the
   * occurrence id, so a repeating payment with two dates in the period shows
   * twice — "Аренда · 7 дек" and "Аренда · 14 дек" — instead of collapsing
   * into one template row.
   */
  const items = useMemo<ChecklistItem[]>(() => {
    const list: ChecklistItem[] = [];
    for (const row of rows) {
      if (row.occurrence.isPaid || !row.payment.isActive || row.payment.kind === 'income' ||
        normalizeCurrency(row.payment.currency) !== currency) {
        continue;
      }
      const amount = row.occurrence.actualAmount ?? row.payment.amount;
      if (amount === null || amount <= 0) {
        continue;
      }
      list.push({
        id: row.occurrence.id,
        title: `${row.payment.title} · ${formatDayMonth(row.occurrence.dueDate)}`,
        amount,
      });
    }
    return list;
  }, [rows, currency]);

  const checkedItems = items.filter((item) => checked.has(item.id));
  const fullExpression = [expression.trim(), ...checkedItems.map((item) => `- ${item.amount}`)]
    .filter((part) => part !== '')
    .join(' ');
  const total = evaluateExpression(fullExpression);
  const totalValue = total === null ? null : String(roundCents(total));
  const displayTotal = totalValue === null ? '—' : `${groupDigits(totalValue).replace(/ /g, '\u00A0').replace(/^-/, '−')}\u00A0${currencySymbol(currency)}`;
  const displayExpression = groupDigits(fullExpression);

  const totalSum = remainingTotal + paidTotal;
  const incomeAmount = nextIncome?.currency === currency ? nextIncome.amount : null;

  const append = (chunk: string) => {
    hapticSelection();
    const startsNumber = /^\d+$/.test(chunk) || chunk === ',';
    setExpression((current) => {
      if (awaitsNewNumber && startsNumber) {
        return chunk === ',' ? '0,' : chunk;
      }
      return current === '0' && /^\d+$/.test(chunk) ? chunk : `${current}${chunk}`;
    });
    setAwaitsNewNumber(false);
    setIsCopied(false);
  };

  const subtract = (amount: number) => {
    hapticSelection();
    setExpression((current) => `${current}${current === '' ? '' : ' '}- ${roundCents(amount)}`);
    setAwaitsNewNumber(true);
    setIsCopied(false);
  };

  const handleKey = (key: string) => {
    if (key === 'C') {
      hapticImpactLight();
      setExpression('');
      setChecked(new Set());
      setIsCopied(false);
      setAwaitsNewNumber(false);
      return;
    }
    if (key === '⌫') {
      hapticSelection();
      setExpression((current) => current.slice(0, -1));
      setIsCopied(false);
      setAwaitsNewNumber(false);
      return;
    }
    if (key === '=') {
      if (totalValue === null) return;
      hapticImpactLight();
      setExpression(totalValue);
      setChecked(new Set());
      setAwaitsNewNumber(true);
      setIsCopied(false);
      return;
    }
    append(key);
  };

  const toggleItem = (item: ChecklistItem) => {
    hapticSelection();
    setChecked((current) => {
      const next = new Set(current);
      if (next.has(item.id)) {
        next.delete(item.id);
      } else {
        next.add(item.id);
      }
      return next;
    });
    setIsCopied(false);
  };

  const copyTotal = async () => {
    if (totalValue === null) {
      return;
    }
    const ok = await Clipboard.setStringAsync(totalValue);
    if (ok) {
      hapticSuccess();
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 1600);
    }
  };

  const checkedCount = checkedItems.length;

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть калькулятор"
        />

        <View
          style={[
            styles.sheet,
            isMono ? styles.sheetMono : null,
            { paddingBottom: Math.max(insets.bottom, spacing.sm) },
          ]}
          accessibilityViewIsModal
        >
          <GlassBackdrop tone="sheet" radius={theme.sheetRadius} />
          <View style={styles.grabber} />

          <View style={styles.header}>
            <Text style={styles.title}>Калькулятор</Text>
            <Pressable
              onPress={onClose}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Закрыть калькулятор"
              style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
            >
              <X size={16} color={theme.colors.textSecondary} strokeWidth={2.4} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <SegmentedControl
              compact
              accessibilityLabel="Валюта расчёта"
              options={CURRENCY_PRESETS}
              value={currency}
              onChange={(value) => {
                setCurrency(value);
                setExpression('');
                setChecked(new Set());
                setIsCopied(false);
                setAwaitsNewNumber(false);
              }}
            />
            <View style={[styles.display, isMono ? styles.displayMono : null]}>
              <Text style={styles.expression} numberOfLines={2}>
                {displayExpression === '' ? '0' : displayExpression}
              </Text>
              <View style={styles.totalRow}>
                <Text
                  style={[
                    styles.total,
                    total === null
                      ? styles.totalMuted
                      : total < 0
                        ? styles.totalNegative
                        : null,
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.6}
                >
                  {displayTotal}
                </Text>
                <Pressable
                  onPress={() => void copyTotal()}
                  disabled={total === null}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={isCopied ? 'Итог скопирован' : 'Скопировать итог'}
                  style={({ pressed }) => [styles.copyButton, pressed && styles.pressed]}
                >
                  {isCopied ? (
                    <Check size={15} color={theme.colors.emerald} strokeWidth={2.6} />
                  ) : (
                    <Copy size={15} color={theme.colors.textSecondary} strokeWidth={2.2} />
                  )}
                </Pressable>
              </View>
            </View>

            <View style={styles.pills}>
              <Pressable
                onPress={() => subtract(remainingTotal)}
                accessibilityRole="button"
                accessibilityLabel={`Вычесть остаток ${formatMoney(remainingTotal, currency)}`}
                style={({ pressed }) => [
                  styles.pill,
                  isMono ? styles.pillMono : null,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.pillText}>− Осталось ({formatMoney(remainingTotal, currency)})</Text>
              </Pressable>

              <Pressable
                onPress={() => subtract(totalSum)}
                accessibilityRole="button"
                accessibilityLabel={`Вычесть всё ${formatMoney(totalSum, currency)}`}
                style={({ pressed }) => [
                  styles.pill,
                  isMono ? styles.pillMono : null,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.pillText}>− Всего ({formatMoney(totalSum, currency)})</Text>
              </Pressable>

              <Pressable
                onPress={() => subtract(paidTotal)}
                accessibilityRole="button"
                accessibilityLabel={`Вычесть оплаченное ${formatMoney(paidTotal, currency)}`}
                style={({ pressed }) => [
                  styles.pill,
                  isMono ? styles.pillMono : null,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.pillText}>− Оплачено ({formatMoney(paidTotal, currency)})</Text>
              </Pressable>

              {incomeAmount !== null ? (
                <Pressable
                  onPress={() => {
                    hapticSelection();
                    setExpression((current) => `${current}${current === '' ? '' : ' '}+ ${incomeAmount}`);
                    setAwaitsNewNumber(true);
                    setIsCopied(false);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Прибавить поступление ${formatMoney(incomeAmount, currency)}`}
                  style={({ pressed }) => [
                    styles.pill,
                    styles.pillIncome,
                    isMono ? styles.pillIncomeMono : null,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.pillText,
                      styles.pillIncomeText,
                      isMono ? styles.pillIncomeTextMono : null,
                    ]}
                  >
                    + Поступление ({formatMoney(incomeAmount, currency)})
                  </Text>
                </Pressable>
              ) : null}
            </View>

            <Pressable
              onPress={() => {
                hapticSelection();
                setIsListOpen((current) => !current);
              }}
              accessibilityRole="button"
              accessibilityState={{ expanded: isListOpen }}
              accessibilityLabel={`Платежи периода, ${items.length}`}
              style={({ pressed }) => [
                styles.accordion,
                isMono ? styles.accordionMono : null,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.accordionTitle}>Платежи периода · {items.length}</Text>
              {checkedCount > 0 ? (
                <View style={styles.countPill}>
                  <Text style={styles.countText}>{checkedCount}</Text>
                </View>
              ) : null}
              {isListOpen ? (
                <ChevronUp size={16} color={theme.colors.textMuted} strokeWidth={2.4} />
              ) : (
                <ChevronDown size={16} color={theme.colors.textMuted} strokeWidth={2.4} />
              )}
            </Pressable>

            {isListOpen ? (
              items.length > 0 ? (
                <View style={styles.checklist}>
                  {items.map((item) => {
                    const isOn = checked.has(item.id);
                    return (
                      <Pressable
                        key={item.id}
                        onPress={() => toggleItem(item)}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: isOn }}
                        accessibilityLabel={`${item.title}, ${formatMoney(item.amount, currency)}`}
                        style={({ pressed }) => [
                          styles.checkRow,
                          isMono ? styles.checkRowMono : null,
                          isOn && styles.checkRowActive,
                          isOn && isMono ? styles.checkRowActiveMono : null,
                          pressed && styles.pressed,
                        ]}
                      >
                        <View
                          style={[
                            styles.checkBox,
                            isMono ? styles.checkBoxMono : null,
                            isOn && styles.checkBoxOn,
                            isOn && isMono ? styles.checkBoxOnMono : null,
                          ]}
                        >
                          {isOn ? (
                            <Check size={12} color={theme.colors.textOnAccent} strokeWidth={3} />
                          ) : null}
                        </View>
                        <Text style={styles.checkTitle} numberOfLines={1}>
                          {item.title}
                        </Text>
                        <Text style={[styles.checkAmount, isOn && styles.checkAmountOn]}>
                          {formatMoney(item.amount, currency)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : (
                <Text style={styles.emptyHint}>Нет неоплаченных платежей с суммой</Text>
              )
            ) : null}

            <View style={styles.keypad}>
              {KEYPAD_ROWS.map((row) => (
                <View key={row.join('')} style={styles.keypadRow}>
                  {row.map((key) => {
                    const isAccent = key === '=' || key === '÷' || key === '×' || key === '−' || key === '+';
                    return (
                      <Pressable
                        key={key}
                        onPress={() => handleKey(key)}
                        accessibilityRole="button"
                        accessibilityLabel={
                          key === '⌫'
                            ? 'Удалить последний символ'
                            : key === 'C'
                              ? 'Очистить'
                              : key === '='
                                ? 'Равно'
                                : key
                        }
                        style={({ pressed }) => [
                          styles.key,
                          isMono ? styles.keyMono : null,
                          isAccent && styles.keyAccent,
                          isAccent && isMono ? styles.keyAccentMono : null,
                          key === '=' && styles.keyEquals,
                          key === '=' && isMono ? styles.keyEqualsMono : null,
                          pressed && styles.keyPressed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.keyLabel,
                            isAccent && styles.keyLabelAccent,
                            key === '=' && isMono ? styles.keyLabelEqualsMono : null,
                          ]}
                        >
                          {key}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: theme.colors.overlay,
    },
    sheet: {
      maxHeight: '90%',
      paddingHorizontal: spacing.md,
      paddingTop: 4,
      borderTopLeftRadius: theme.sheetRadius,
      borderTopRightRadius: theme.sheetRadius,
      borderWidth: 1,
      borderColor: theme.variant === 'glass' ? theme.colors.glassBorderStrong : theme.colors.border,
      backgroundColor:
        theme.variant === 'glass' ? 'transparent' : theme.colors.sheetSurface,
      overflow: 'hidden',
      ...glassBackdropFilter(theme, theme.sheetBackdropBlur),
    },
    /** Monochrome: matte graphite pane, no sheen, no blur. */
    sheetMono: {
      borderColor: theme.colors.monoInputBorder,
      backgroundColor: theme.colors.monoSheet,
    },
    grabber: {
      alignSelf: 'center',
      width: 36,
      height: 4,
      borderRadius: 2,
      marginBottom: 4,
      backgroundColor: theme.colors.grabber,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingBottom: 4,
    },
    title: {
      ...typography.label,
      fontSize: 15,
      color: theme.colors.textPrimary,
    },
    closeButton: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.controlFill,
    },
    scroll: {
      flexShrink: 1,
    },
    scrollContent: {
      gap: spacing.sm,
      paddingBottom: spacing.xs,
    },
    display: {
      gap: 2,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
      borderRadius: theme.cardRadius,
      borderWidth: 1,
      borderColor: theme.colors.controlEdge,
      backgroundColor: theme.colors.glass,
    },
    displayMono: {
      borderColor: theme.colors.monoInputBorder,
      backgroundColor: theme.colors.monoInput,
    },
    expression: {
      ...typography.caption,
      fontSize: 12,
      color: theme.colors.textMuted,
      textAlign: 'right',
    },
    totalRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: spacing.xs,
    },
    total: {
      flexShrink: 1,
      fontSize: 30,
      fontWeight: '700',
      letterSpacing: -1,
      color: theme.colors.textPrimary,
      textAlign: 'right',
    },
    totalMuted: {
      color: theme.colors.textMuted,
    },
    totalNegative: {
      color: theme.colors.coral,
    },
    copyButton: {
      width: 32,
      height: 32,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pills: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    pill: {
      minHeight: 34,
      justifyContent: 'center',
      paddingHorizontal: 12,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.controlEdge,
      backgroundColor: theme.colors.controlFill,
    },
    pillIncome: {
      borderColor: theme.colors.paidBorder,
      backgroundColor: theme.colors.paidSurface,
    },
    pillMono: {
      borderColor: theme.colors.monoInputBorder,
      backgroundColor: theme.colors.monoInput,
    },
    pillIncomeMono: {
      borderColor: theme.colors.monoPlateBorder,
      backgroundColor: theme.colors.monoInput,
    },
    pillText: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    pillIncomeText: {
      color: theme.colors.emerald,
    },
    pillIncomeTextMono: {
      color: theme.colors.monoRingArc,
    },
    /** Tactile plate: the whole row reads as the accordion trigger. */
    accordion: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: 44,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.colors.controlEdge,
      backgroundColor: theme.colors.controlFill,
    },
    accordionTitle: {
      flex: 1,
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    accordionMono: {
      borderColor: theme.colors.monoInputBorder,
      backgroundColor: theme.colors.monoInput,
    },
    countPill: {
      minWidth: 22,
      minHeight: 22,
      paddingHorizontal: 6,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.accentSoft,
    },
    countText: {
      fontSize: 11,
      fontWeight: '700',
      color: theme.colors.accent,
    },
    checklist: {
      gap: spacing.xxs,
    },
    checkRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.sm,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.colors.chipBorder,
      backgroundColor: theme.colors.controlFill,
    },
    checkRowActive: {
      borderColor: theme.colors.chipActiveBorder,
      backgroundColor: theme.colors.chipActiveSurface,
    },
    checkRowMono: {
      borderColor: theme.colors.monoInputBorder,
      backgroundColor: theme.colors.monoInput,
    },
    checkRowActiveMono: {
      borderColor: theme.colors.monoCheckFill,
      backgroundColor: theme.colors.monoInput,
    },
    checkBox: {
      width: 20,
      height: 20,
      borderRadius: 6,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1.5,
      borderColor: theme.colors.controlBorder,
    },
    checkBoxMono: {
      borderRadius: 999,
      borderColor: theme.colors.monoCheckBorder,
    },
    checkBoxOn: {
      borderColor: theme.colors.chipActiveBorder,
      backgroundColor: theme.colors.skyBright,
    },
    checkBoxOnMono: {
      borderColor: theme.colors.monoCheckFill,
      backgroundColor: theme.colors.monoCheckFill,
    },
    checkTitle: {
      flex: 1,
      fontSize: 13,
      color: theme.colors.textPrimary,
    },
    checkAmount: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    checkAmountOn: {
      color: theme.colors.chipActiveText,
    },
    emptyHint: {
      ...typography.caption,
      fontSize: 12,
      color: theme.colors.textMuted,
    },
    keypad: {
      gap: spacing.xs,
    },
    keypadRow: {
      flexDirection: 'row',
      gap: spacing.xs,
    },
    key: {
      flex: 1,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.colors.controlEdge,
      backgroundColor: theme.colors.controlFill,
    },
    /** Operators get one step more weight than plain digits. */
    keyAccent: {
      backgroundColor: theme.colors.glassStrong,
    },
    keyMono: {
      borderColor: theme.colors.monoInputBorder,
      backgroundColor: theme.colors.monoInput,
    },
    keyAccentMono: {
      borderColor: theme.colors.monoPlateBorder,
      backgroundColor: theme.colors.monoPlate,
    },
    keyEquals: {
      borderColor: theme.colors.chipActiveBorder,
      backgroundColor: theme.colors.chipActiveSurface,
    },
    /** The one white action of the monochrome keypad. */
    keyEqualsMono: {
      borderColor: theme.colors.monoPrimary,
      backgroundColor: theme.colors.monoPrimary,
    },
    keyPressed: {
      opacity: 0.6,
    },
    keyLabel: {
      fontSize: 18,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    keyLabelAccent: {
      color: theme.colors.chipActiveText,
      fontWeight: '700',
    },
    keyLabelEqualsMono: {
      color: theme.colors.monoPrimaryInk,
      fontWeight: '800',
    },
    pressed: {
      opacity: 0.7,
    },
  });
