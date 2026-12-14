import * as Clipboard from 'expo-clipboard';
import { Check, ChevronDown, Copy, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { NextIncome } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import {
  MIN_TOUCH,
  MOTION_DURATION,
  MOTION_EASING,
  MOTION_SHIFT,
  SHORT_WINDOW_HEIGHT,
  glassBackdropFilter,
  radius,
  sheetShell,
  spacing,
  typography,
  useResponsive,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { OccurrenceSummary, ScheduledPayment } from '@/utils/dateEngine';
import {
  backspaceExpression,
  composeCheckedGroup,
  endsWithOperator,
  evaluateExpression,
  evaluateLiveExpression,
} from '@/utils/expression';
import { CURRENCY_PRESETS, currencySymbol, normalizeCurrency, formatDayMonth, formatMoney, roundMoney } from '@/utils/format';
import { hapticImpactLight, hapticSelection, hapticSuccess } from '@/utils/haptics';

import { AnimatedSheet } from './AnimatedSheet';
import { GlassBackdrop } from './GlassSurface';
import { SheetHint } from './HintCard';

interface CalculatorSheetProps {
  summary: OccurrenceSummary;
  nextIncome: NextIncome | null;
  /**
   * Every occurrence of the active period. The checklist keeps one row per
   * charge — a repeating payment with two dates in the period is two rows —
   * and adds the ticked ones to the entry as one group.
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
  return roundMoney(value);
}

/**
 * Readable history line: grouped thousands, one space on each side of every
 * operator and brackets hugging their contents — `334 − (456 + 44)`.
 */
function formatExpression(text: string): string {
  const spaced = text
    .replace(/-/g, '−')
    .replace(/([+−×÷])/g, ' $1 ')
    .replace(/\(/g, ' (')
    .replace(/\)/g, ') ')
    .replace(/\s+/g, ' ')
    .trim()
    // A leading sign is unary: it hugs its number instead of floating alone.
    .replace(/^([−+])\s+/, '$1');
  return groupDigits(spaced);
}

/** Ordinary money stays grouped; runaway results collapse into a short exponent. */
function formatTotalAmount(value: number): string {
  const rounded = roundCents(value);
  if (Math.abs(rounded) >= 1e12) {
    return rounded.toExponential(2).replace('.', ',');
  }
  return groupDigits(String(rounded)).replace(/ /g, '\u00A0').replace(/^-/, '−');
}

/**
 * Calculator over the active period: quick pills pull the known totals in,
 * the checklist adds the ticked charges as one group, and the keypad does the
 * rest. Evaluation goes through the safe parser in `utils/expression` — never
 * `eval`.
 */
export function CalculatorSheet({
  summary,
  nextIncome,
  rows,
  onClose,
}: CalculatorSheetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const isMono = theme.variant === 'mono';
  /** BWR: operator keys keep a calm graphite plate under the carmine ink. */
  const isBwr = theme.id === 'bwr';
  const insets = useSafeAreaInsets();
  /** A landscape phone cannot hold the pinned keypad: let it scroll with the sheet. */
  const isShort = useWindowDimensions().height < SHORT_WINDOW_HEIGHT;

  /** Help of the «?» plate in the header: the same dense card of the mode. */
  const [isHelpOpen, setHelpOpen] = useState(false);

  const [currency, setCurrency] = useState(() =>
    normalizeCurrency(summary.byCurrency[0]?.currency ?? nextIncome?.currency),
  );
  const selectedSummary = summary.byCurrency.find((group) => group.currency === currency);
  const remainingTotal = selectedSummary?.remainingTotal ?? 0;
  const paidTotal = selectedSummary?.paidTotal ?? 0;
  const [expression, setExpression] = useState('');
  const [checked, setChecked] = useState<ReadonlySet<string>>(() => new Set());
  const [isListOpen, setIsListOpen] = useState(false);
  /** The arrow and the block it opens share one reversible timeline. */
  const [listProgress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const animation = Animated.timing(listProgress, {
      toValue: isListOpen ? 1 : 0,
      duration: MOTION_DURATION.reveal,
      easing: MOTION_EASING,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [isListOpen, listProgress]);
  const [isCopied, setIsCopied] = useState(false);
  /**
   * Set by "=" and the quick pills: the next digit starts a fresh number
   * instead of appending to the just-calculated result (`492` then `5` → `5`).
   */
  const [awaitsNewNumber, setAwaitsNewNumber] = useState(false);
  /** The entry line scrolls sideways: keep its tail in view while typing. */
  const entryScrollRef = useRef<ScrollViewInstance>(null);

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

  const hasItems = items.length > 0;
  const checkedItems = items.filter((item) => checked.has(item.id));
  const checkedAmounts = checkedItems.map((item) => item.amount);
  const fullExpression = composeCheckedGroup(expression, checkedAmounts);
  const total = evaluateLiveExpression(fullExpression);
  const totalValue = total === null ? null : String(roundCents(total));
  /** "=" commits only complete arithmetic; a dangling operator stays a preview. */
  const exactTotal = evaluateExpression(fullExpression);
  /** The result line only earns its place once an operation is actually there. */
  const hasOperation = /[(+−×÷%]/.test(fullExpression);
  const displayEntry = fullExpression === '' ? '0' : formatExpression(fullExpression);
  /** Blank while a single number is typed; the row keeps its height regardless. */
  const displayResult = !hasOperation
    ? ''
    : total === null
      ? '= —'
      : `= ${formatTotalAmount(total)}\u00A0${currencySymbol(currency)}`;

  const totalSum = roundMoney(remainingTotal + paidTotal);
  const incomeAmount = nextIncome?.currency === currency ? nextIncome.amount : null;
  /** Zero subtractions are dead weight: show only the pills that change the number. */
  const hasQuickPills = totalSum > 0 || incomeAmount !== null;

  /**
   * Keypad input with the rules every system calculator shares: one operator
   * between operands (a second one replaces the first), one comma per number,
   * a leading comma becomes `0,`, and zeros never pile up in front.
   */
  const append = (chunk: string) => {
    hapticSelection();
    const isDigit = /^\d+$/.test(chunk);
    // What is on screen is what gets edited: a checked group first moves into
    // the manual chain, so the next key acts on the visible formula.
    const hasChecked = checkedItems.length > 0;
    const checkedBase = hasChecked ? composeCheckedGroup(expression, checkedAmounts) : null;
    setExpression((current) => {
      const source = checkedBase ?? current;
      const trimmed = source.trimEnd();
      const operand = trimmed.split(/[+−×÷%]/).pop() ?? '';
      /** A bracketed group is a finished operand: a digit joins it with `+`. */
      const afterGroup = trimmed.endsWith(')');

      if (chunk === '%') {
        return trimmed === '' || /[+−×÷%]$/.test(trimmed) ? source : `${trimmed}%`;
      }

      if (chunk === ',' || isDigit) {
        if (afterGroup) {
          return `${trimmed} + ${chunk === ',' ? '0,' : chunk.replace(/^0+/, '') || '0'}`;
        }
        // After "=" or a pill the next digit opens a clean number.
        const freshStart = awaitsNewNumber || operand.endsWith('%');
        if (chunk === ',') {
          if (freshStart) return '0,';
          // One separator per number: a dot can arrive with a fractional pill.
          if (operand.includes(',') || operand.includes('.')) return source;
          return operand === '' ? (trimmed === '' ? '0,' : `${trimmed} 0,`) : `${trimmed},`;
        }
        const digits = chunk.replace(/^0+/, '') || '0';
        if (freshStart) return digits;
        if (operand === '0') return `${trimmed.slice(0, -1)}${digits}`;
        if (operand === '') return trimmed === '' ? digits : `${trimmed} ${digits}`;
        return `${trimmed}${chunk}`;
      }

      // Operator: exactly one sign between operands.
      if (trimmed === '') return `0 ${chunk}`;
      if (endsWithOperator(trimmed)) {
        const last = trimmed.slice(-1);
        return last === chunk ? source : `${trimmed.slice(0, -1).trimEnd()} ${chunk}`;
      }
      if (trimmed.endsWith(',')) return `${trimmed}0 ${chunk}`;
      return `${trimmed} ${chunk}`;
    });
    if (hasChecked) setChecked(new Set());
    setAwaitsNewNumber(chunk === '%');
    setIsCopied(false);
  };

  /**
   * Quick pill: drops its clean amount into the expression, no sign attached.
   * After an operator it completes the pending operand (`25 +` → `25 + 1534`),
   * otherwise it replaces the trailing number. The next digit starts a fresh
   * number — the sign stays the user's call.
   */
  const insertAmount = (amount: number) => {
    hapticSelection();
    const value = String(roundCents(amount));
    const hasChecked = checkedItems.length > 0;
    const checkedBase = hasChecked ? composeCheckedGroup(expression, checkedAmounts) : null;
    setExpression((current) => {
      const trimmed = (checkedBase ?? current).trimEnd();
      // A committed result is a clean slate: the pill starts a positive number.
      if (trimmed === '' || awaitsNewNumber) {
        return value;
      }
      if (endsWithOperator(trimmed)) {
        return `${trimmed} ${value}`;
      }
      // A bracketed group is closed: the pill can only follow it with a plus.
      if (trimmed.endsWith(')')) {
        return `${trimmed} + ${value}`;
      }
      if (/[\d.,]$/.test(trimmed)) {
        return trimmed.replace(/[\d.,]+$/, value);
      }
      return value;
    });
    if (hasChecked) setChecked(new Set());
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
      // The ticks live inside the composed entry: delete from the composed
      // text and commit it, so a bracketed group leaves as a whole.
      setExpression(backspaceExpression(composeCheckedGroup(expression, checkedAmounts)));
      if (checkedAmounts.length > 0) setChecked(new Set());
      setIsCopied(false);
      setAwaitsNewNumber(false);
      return;
    }
    if (key === '=') {
      if (exactTotal === null) return;
      hapticImpactLight();
      setExpression(String(roundCents(exactTotal)));
      setChecked(new Set());
      setAwaitsNewNumber(true);
      setIsCopied(false);
      return;
    }
    append(key);
  };

  const toggleItem = (item: ChecklistItem) => {
    hapticSelection();
    const next = new Set(checked);
    if (next.has(item.id)) {
      next.delete(item.id);
      // Unticking the last charge drops the operator that introduced the
      // group, so the entry falls back to its manual part alone.
      if (next.size === 0) {
        setExpression((current) => current.trimEnd().replace(/[+−×÷-]$/, '').trimEnd());
      }
    } else {
      next.add(item.id);
    }
    setChecked(next);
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

  /** The revealed checklist comes in on the same timeline as its arrow. */
  const listReveal = {
    opacity: listProgress,
    transform: [
      {
        translateY: listProgress.interpolate({
          inputRange: [0, 1],
          outputRange: [MOTION_SHIFT.reveal, 0],
        }),
      },
    ],
  };

  /** Display and keypad: pinned under the scroll, or inside it on a short window. */
  const consoleBlock = (
    <View style={styles.console}>
      {/* Display sits flush above the keypad: digits land where the finger taps. */}
      <View style={[styles.display, isMono ? styles.displayMono : null]}>
        <View style={styles.displayText}>
          {/* Active entry sits on top: digits never jump rows when an operator lands. */}
          <ScrollView
            ref={entryScrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.entryScroll}
            contentContainerStyle={styles.entryContent}
            onContentSizeChange={() =>
              entryScrollRef.current?.scrollToEnd({ animated: false })
            }
          >
            <Text
              style={[
                styles.entry,
                !hasOperation && total !== null && total < 0 ? styles.entryNegative : null,
              ]}
              accessibilityLabel="Ввод"
            >
              {displayEntry}
            </Text>
          </ScrollView>
          <Text
            style={[
              styles.result,
              displayResult === ''
                ? null
                : total === null
                  ? styles.resultMuted
                  : total < 0
                    ? styles.resultNegative
                    : null,
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
          >
            {displayResult}
          </Text>
        </View>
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

      <View style={styles.keypad}>
        {KEYPAD_ROWS.map((row) => (
          <View key={row.join('')} style={styles.keypadRow}>
            {row.map((key) => {
              const isAccent = key === '=' || key === '÷' || key === '×' || key === '−' || key === '+';
              /** The four operator keys wear the theme accent ink, never a fill. */
              const isOperator = key === '÷' || key === '×' || key === '−' || key === '+';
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
                    isOperator && isBwr ? styles.keyOperatorBwr : null,
                    key === '=' && styles.keyEquals,
                    key === '=' && isMono ? styles.keyEqualsMono : null,
                    pressed && styles.keyPressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.keyLabel,
                      isAccent && styles.keyLabelAccent,
                      isOperator && styles.keyLabelOperator,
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
    </View>
  );

  return (
    <Modal
      visible
      transparent
      animationType={responsive.isWide ? 'fade' : 'slide'}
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

        <AnimatedSheet
          layout={responsive}
          style={[
            sheetShell(theme, responsive),
            styles.sheet,
            isMono ? styles.sheetMono : null,
            { paddingBottom: Math.max(insets.bottom, spacing.sm) },
          ]}
          accessibilityViewIsModal
        >
          <GlassBackdrop
            tone="sheet"
            radius={theme.sheetRadius}
            corners={responsive.isWide ? 'all' : 'top'}
          />
          <View style={styles.grabber} />

          <View style={styles.header}>
            <Text style={styles.title}>Калькулятор</Text>
            <View style={styles.headerActions}>
              <Pressable
                onPress={() => {
                  hapticSelection();
                  setHelpOpen(true);
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Справка по калькулятору"
                accessibilityHint="Коротко о кнопках калькулятора"
                style={({ pressed }) => [styles.helpButton, pressed && styles.pressed]}
              >
                <Text style={styles.helpButtonText}>?</Text>
              </Pressable>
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
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            <View
              style={styles.currencyRow}
              accessibilityRole="tablist"
              accessibilityLabel="Валюта расчёта"
            >
              {CURRENCY_PRESETS.map((preset) => {
                const isActive = preset.value === currency;
                return (
                  <Pressable
                    key={preset.value}
                    onPress={() => {
                      hapticSelection();
                      setCurrency(preset.value);
                      setExpression('');
                      setChecked(new Set());
                      setIsCopied(false);
                      setAwaitsNewNumber(false);
                    }}
                    hitSlop={6}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: isActive }}
                    accessibilityLabel={`Валюта ${preset.label}`}
                    style={({ pressed }) => [
                      styles.currencyPill,
                      isActive && styles.currencyPillActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={[styles.currencyText, isActive && styles.currencyTextActive]}>
                      {preset.symbol}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.tools}>
              {hasQuickPills ? (
                <View style={styles.pills}>
                  {remainingTotal > 0 ? (
                    <Pressable
                      onPress={() => insertAmount(remainingTotal)}
                      accessibilityRole="button"
                      accessibilityLabel={`Осталось, ${formatMoney(remainingTotal, currency)}`}
                      style={({ pressed }) => [
                        styles.pill,
                        isMono ? styles.pillMono : null,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={styles.pillText}>Осталось ({formatMoney(remainingTotal, currency)})</Text>
                    </Pressable>
                  ) : null}

                  {totalSum > 0 ? (
                    <Pressable
                      onPress={() => insertAmount(totalSum)}
                      accessibilityRole="button"
                      accessibilityLabel={`Всего, ${formatMoney(totalSum, currency)}`}
                      style={({ pressed }) => [
                        styles.pill,
                        isMono ? styles.pillMono : null,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={styles.pillText}>Всего ({formatMoney(totalSum, currency)})</Text>
                    </Pressable>
                  ) : null}

                  {paidTotal > 0 ? (
                    <Pressable
                      onPress={() => insertAmount(paidTotal)}
                      accessibilityRole="button"
                      accessibilityLabel={`Оплачено, ${formatMoney(paidTotal, currency)}`}
                      style={({ pressed }) => [
                        styles.pill,
                        isMono ? styles.pillMono : null,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={styles.pillText}>Оплачено ({formatMoney(paidTotal, currency)})</Text>
                    </Pressable>
                  ) : null}

                  {incomeAmount !== null ? (
                    <Pressable
                      onPress={() => insertAmount(incomeAmount)}
                      accessibilityRole="button"
                      accessibilityLabel={`Поступление, ${formatMoney(incomeAmount, currency)}`}
                      style={({ pressed }) => [
                        styles.pill,
                        isMono ? styles.pillMono : null,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={styles.pillText}>
                        Поступление ({formatMoney(incomeAmount, currency)})
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}

              <Pressable
                onPress={() => {
                  hapticSelection();
                  setIsListOpen((current) => !current);
                }}
                disabled={!hasItems}
                accessibilityRole="button"
                accessibilityState={{ expanded: isListOpen && hasItems, disabled: !hasItems }}
                accessibilityLabel={`Платежи периода, ${items.length}`}
                style={({ pressed }) => [
                  styles.accordion,
                  isMono ? styles.accordionMono : null,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.accordionTitle, !hasItems && styles.accordionTitleMuted]}>
                  Платежи периода · {items.length}
                </Text>
                {checkedCount > 0 ? (
                  <View style={styles.countPill}>
                    <Text style={styles.countText}>{checkedCount}</Text>
                  </View>
                ) : null}
                {hasItems ? (
                  <Animated.View
                    style={{
                      transform: [
                        {
                          rotate: listProgress.interpolate({
                            inputRange: [0, 1],
                            outputRange: ['0deg', '180deg'],
                          }),
                        },
                      ],
                    }}
                  >
                    <ChevronDown size={16} color={theme.colors.textMuted} strokeWidth={2.4} />
                  </Animated.View>
                ) : null}
              </Pressable>
            </View>

            {isListOpen && hasItems ? (
              items.length > 0 ? (
                <Animated.View style={[styles.checklist, listReveal]}>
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
                </Animated.View>
              ) : (
                <Text style={styles.emptyHint}>Нет неоплаченных платежей с суммой</Text>
              )
            ) : null}
            {isShort ? consoleBlock : null}
          </ScrollView>

          {isShort ? null : consoleBlock}
        </AnimatedSheet>

        {isHelpOpen ? (
          <SheetHint
            title="Как считать в калькуляторе"
            text="Калькулятор уже знает цифры твоего периода. Пилюли подстановки над клавиатурой вставляют готовую сумму одним нажатием: «Осталось» — сколько ещё осталось отложить, «Всего» — весь период, «Оплачено» — уже закрытые счета, «Поступление» — ближайшее зачисление. Список «Платежи периода» раскрывается по нажатию: отметь галочками нужные счета, и они сложатся в скобках, чтобы вычесть конкретно их. Дальше обычная клавиатура: «C» чистит строку, «⌫» стирает последний знак."
            onClose={() => setHelpOpen(false)}
          />
        ) : null}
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
      paddingHorizontal: spacing.md,
      paddingTop: 4,
      borderWidth: 1,
      borderColor: theme.colors.sheetGlassBorder,
      backgroundColor:
        theme.variant === 'glass' ? 'transparent' : theme.colors.sheetGlass,
      /* Brand pane: the moon-white sheen of the main cards over the dusk glass. */
      ...(theme.sheetHighlight ? { borderTopColor: theme.sheetHighlight } : {}),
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
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    closeButton: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.wellFill,
    },
    /** Round «?» next to the close plate: same 32×32, quiet chrome. */
    helpButton: {
      width: 32,
      height: 32,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    helpButtonText: {
      fontSize: 13.5,
      fontWeight: '800',
      lineHeight: 16,
      color: theme.colors.textSecondary,
    },
    scroll: {
      flexShrink: 1,
    },
    scrollContent: {
      gap: spacing.sm,
      paddingBottom: spacing.xs,
    },
    /** Amount pills and the checklist opener share one block. */
    tools: {
      gap: spacing.sm,
    },
    /** Pinned console: the display and the keys never scroll out of reach. */
    console: {
      gap: spacing.sm,
      marginTop: spacing.sm,
    },
    /** Two-story right-aligned console: active entry above, live result below. */
    display: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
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
    displayText: {
      flex: 1,
      minWidth: 0,
      gap: spacing.xxs,
    },
    /** The active entry, always the big top line; long chains scroll sideways. */
    entryScroll: {
      flexGrow: 0,
      flexShrink: 0,
      minHeight: 38,
    },
    entryContent: {
      flexGrow: 1,
      justifyContent: 'flex-end',
    },
    entry: {
      fontSize: 34,
      lineHeight: 38,
      fontWeight: '700',
      letterSpacing: -1,
      fontVariant: ['tabular-nums'],
      color: theme.colors.textPrimary,
      textAlign: 'right',
    },
    entryNegative: {
      color: theme.colors.coral,
    },
    /** Live result under the entry; blank (but reserved) until an operator lands. */
    result: {
      minHeight: 20,
      fontSize: 16,
      lineHeight: 20,
      fontWeight: '600',
      color: theme.colors.textSecondary,
      textAlign: 'right',
    },
    resultMuted: {
      color: theme.colors.textMuted,
    },
    resultNegative: {
      color: theme.colors.coral,
    },
    copyButton: {
      width: 32,
      height: 32,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    /** Content-driven height: a missing income pill leaves no empty row behind. */
    pills: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'flex-start',
      alignContent: 'flex-start',
      gap: spacing.xs,
    },
    currencyRow: {
      flexDirection: 'row',
      alignSelf: 'flex-start',
      gap: spacing.xs,
    },
    currencyPill: {
      minWidth: MIN_TOUCH,
      height: 32,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceAlt,
    },
    currencyPillActive: {
      backgroundColor: theme.colors.accent,
      /* Amber halo of the chosen currency. */
      ...(theme.controlGlow ? { boxShadow: `0 4px 16px ${theme.controlGlow}` } : {}),
    },
    currencyText: {
      fontSize: 13,
      fontWeight: '700',
      color: theme.colors.textSecondary,
    },
    currencyTextActive: {
      color: theme.colors.textOnAccent,
    },
    pill: {
      minHeight: 34,
      justifyContent: 'center',
      paddingHorizontal: 12,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
    },
    pillMono: {
      borderColor: theme.colors.monoInputBorder,
      backgroundColor: theme.colors.monoInput,
    },
    pillText: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.textSecondary,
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
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
    },
    accordionTitle: {
      flex: 1,
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    accordionTitleMuted: {
      color: theme.colors.textMuted,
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
      backgroundColor: theme.colors.wellFill,
    },
    checkRowActive: {
      borderColor: theme.colors.chipActiveBorder,
      backgroundColor: theme.colors.chipActiveSurface,
      /* Amber halo of the ticked line. */
      ...(theme.controlGlow ? { boxShadow: `0 4px 16px ${theme.controlGlow}` } : {}),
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
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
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
    /** BWR: the operator plate stays calm graphite under the carmine ink. */
    keyOperatorBwr: {
      backgroundColor: theme.colors.surfaceAlt,
    },
    keyEquals: {
      borderColor: theme.colors.chipActiveBorder,
      backgroundColor: theme.colors.chipActiveSurface,
      /* Amber halo of the confirm key. */
      ...(theme.controlGlow ? { boxShadow: `0 4px 16px ${theme.controlGlow}` } : {}),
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
      fontSize: 20,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    keyLabelAccent: {
      color: theme.colors.chipActiveText,
      fontWeight: '700',
    },
    /** Operators read as the accent: carmine on BWR, the theme hue elsewhere. */
    keyLabelOperator: {
      color: theme.colors.accent,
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
