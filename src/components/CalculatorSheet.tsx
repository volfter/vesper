import * as Clipboard from 'expo-clipboard';
import { Check, Copy } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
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
import { useWebScrollEnhancements } from '@/hooks/useWebScrollEnhancements';
import type { Theme } from '@/theme';
import {
  MIN_TOUCH,
  SHORT_WINDOW_HEIGHT,
  glassBackdropFilter,
  radius,
  sheetShell,
  spacing,
  surfaceChrome,
  typography,
  useResponsive,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Currency } from '@/types';
import { todayISO, type OccurrenceSummary, type ScheduledPayment } from '@/utils/dateEngine';
import {
  backspaceExpression,
  composeCheckedGroup,
  endsWithOperator,
  evaluateExpression,
  evaluateLiveExpression,
} from '@/utils/expression';
import { CURRENCY_PRESETS, currencySymbol, normalizeCurrency, formatDayMonth, formatMoney, roundMoney } from '@/utils/format';
import { hapticImpactLight, hapticSelection, hapticSuccess } from '@/utils/haptics';

import { AccordionRow } from './AccordionRow';
import { AnimatedSheet } from './AnimatedSheet';
import { AppBadge } from './AppBadge';
import { AppIconButton } from './AppIconButton';
import { GlassBackdrop } from './GlassSurface';
import { SegmentedControl, type SegmentOption } from './SegmentedControl';
import { SheetHeader, SheetHelpButton } from './SheetHeader';
import { SheetHint } from './HintCard';

interface CalculatorSheetProps {
  summary: OccurrenceSummary;
  nextIncome: NextIncome | null;
  /**
   * Все платежи активного периода. Чек-лист держит по строке на трату —
   * повторяющийся платёж с двумя датами в периоде даёт две строки —
   * и добавляет отмеченные в запись одной группой.
   */
  rows: readonly ScheduledPayment[];
  onClose: () => void;
}

interface ChecklistItem {
  /** Id платежа: один и тот же шаблон может встретиться в периоде дважды. */
  id: string;
  title: string;
  amount: number;
  isOverdue: boolean;
}

/** Сетка 4×5: ряд функций, три ряда цифр и широкий блок нуля. */
const KEYPAD_ROWS = [
  ['C', '⌫', '%', '÷'],
  ['7', '8', '9', '×'],
  ['4', '5', '6', '−'],
  ['1', '2', '3', '+'],
  ['00', '0', ',', '='],
] as const;

/** Высота одной пилюли быстрого ввода; два ряда плюс зазор резервируют место под них. */
const PILL_HEIGHT = 30;

/** Пресеты валют калькулятора: по одному равному сегменту на символ валюты. */
const CURRENCY_OPTIONS: readonly SegmentOption<Currency>[] = CURRENCY_PRESETS.map((preset) => ({
  value: preset.value,
  label: preset.symbol,
  accessibilityLabel: `Валюта ${preset.label}`,
}));

/** Группировка только для отображения: "1234.5" → "1 234,5", операторы не трогаем. */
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
 * Удобная для чтения строка истории: тысячи с пробелами, по пробелу вокруг
 * каждого оператора и скобки вплотную к содержимому — `334 − (456 + 44)`.
 */
function formatExpression(text: string): string {
  const spaced = text
    .replace(/-/g, '−')
    .replace(/([+−×÷])/g, ' $1 ')
    .replace(/\(/g, ' (')
    .replace(/\)/g, ') ')
    .replace(/\s+/g, ' ')
    .trim()
    // Знак в начале унарный: прилипает к числу, а не висит отдельно.
    .replace(/^([−+])\s+/, '$1');
  return groupDigits(spaced);
}

/** Обычные суммы остаются сгруппированными; огромные результаты сворачиваются в короткую экспоненту. */
function formatTotalAmount(value: number): string {
  const rounded = roundCents(value);
  if (Math.abs(rounded) >= 1e12) {
    return rounded.toExponential(2).replace('.', ',');
  }
  return groupDigits(String(rounded)).replace(/ /g, '\u00A0').replace(/^-/, '−');
}

/**
 * Калькулятор по активному периоду: быстрые пилюли подставляют известные итоги,
 * чек-лист добавляет отмеченные траты одной группой, а клавиатура делает остальное.
 * Вычисление идёт через безопасный парсер в `utils/expression` — никакого `eval`.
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
  /** BWR: клавиши операторов держат спокойную графитовую плашку под карминовыми чернилами. */
  const isBwr = theme.id === 'bwr';
  const insets = useSafeAreaInsets();
  /** Телефон в альбомной ориентации не вмещает закреплённую клавиатуру: пусть скроллится вместе со шторкой. */
  const isShort = useWindowDimensions().height < SHORT_WINDOW_HEIGHT;

  /** Подсказка для плашки «?» в шапке: та же плотная карточка режима. */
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
  const [isCopied, setIsCopied] = useState(false);
  /**
   * Ставится после "=" и быстрых пилюль: следующая цифра начинает новое число,
   * а не дописывается к только что посчитанному результату (`492`, потом `5` → `5`).
   */
  const [awaitsNewNumber, setAwaitsNewNumber] = useState(false);
  /** Строка ввода прокручивается вбок: держим её хвост в поле зрения при наборе. */
  const entryScrollRef = useRef<ScrollViewInstance>(null);
  const attachEntryScroll = useWebScrollEnhancements('horizontal');
  const setEntryScrollRef = useCallback((instance: ScrollViewInstance | null) => {
    entryScrollRef.current = instance;
    attachEntryScroll(instance);
  }, [attachEntryScroll]);

  /**
   * Чек-лист того, что ещё можно снять с баланса карточки: по строке на платёж
   * периода, с суммой и ещё не оплаченный. Дедупликация по id платежа, поэтому
   * повторяющийся платёж с двумя датами в периоде показывается дважды — "Аренда · 7 дек"
   * и "Аренда · 14 дек" — а не схлопывается в одну строку шаблона.
   */
  const items = useMemo<ChecklistItem[]>(() => {
    const list: ChecklistItem[] = [];
    const today = todayISO();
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
        isOverdue: row.occurrence.dueDate < today,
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
  /** "=" фиксирует только законченную арифметику; висящий оператор остаётся предпросмотром. */
  const exactTotal = evaluateExpression(fullExpression);
  /** Строка результата появляется только когда операция уже реально есть. */
  const hasOperation = /[(+−×÷%]/.test(fullExpression);
  const displayEntry = fullExpression === '' ? '0' : formatExpression(fullExpression);
  /** Пусто, пока вводится одно число; строка всё равно держит свою высоту. */
  const displayResult = !hasOperation
    ? ''
    : total === null
      ? '= —'
      : `= ${formatTotalAmount(total)}\u00A0${currencySymbol(currency)}`;

  const totalSum = roundMoney(remainingTotal + paidTotal);
  const incomeAmount = nextIncome?.currency === currency ? nextIncome.amount : null;
  /** Все четыре места под быстрые пилюли на месте, на пустой валюте — спокойный ноль. */
  const quickFillPills = [
    { label: 'Осталось', amount: remainingTotal },
    { label: 'Всего', amount: totalSum },
    { label: 'Оплачено', amount: paidTotal },
    { label: 'Поступление', amount: incomeAmount ?? 0 },
  ] as const;

  /**
   * Ввод с клавиатуры по общим правилам всех системных калькуляторов: один
   * оператор между операндами (второй заменяет первый), одна запятая на число,
   * запятая в начале становится `0,`, а нули не копятся спереди.
   */
  const append = (chunk: string) => {
    hapticSelection();
    const isDigit = /^\d+$/.test(chunk);
    // На экране именно то, что редактируется: отмеченная группа сначала переносится в
    // ручную цепочку, чтобы следующая клавиша действовала на видимую формулу.
    const hasChecked = checkedItems.length > 0;
    const checkedBase = hasChecked ? composeCheckedGroup(expression, checkedAmounts) : null;
    setExpression((current) => {
      const source = checkedBase ?? current;
      const trimmed = source.trimEnd();
      const operand = trimmed.split(/[+−×÷%]/).pop() ?? '';
      /** Группа в скобках — готовый операнд: цифра присоединяется к ней через `+`. */
      const afterGroup = trimmed.endsWith(')');

      if (chunk === '%') {
        return trimmed === '' || /[+−×÷%]$/.test(trimmed) ? source : `${trimmed}%`;
      }

      if (chunk === ',' || isDigit) {
        if (afterGroup) {
          return `${trimmed} + ${chunk === ',' ? '0,' : chunk.replace(/^0+/, '') || '0'}`;
        }
        // После "=" или пилюли следующая цифра открывает чистое число.
        const freshStart = awaitsNewNumber || operand.endsWith('%');
        if (chunk === ',') {
          if (freshStart) return '0,';
          // Один разделитель на число: точка может прийти с дробной пилюлей.
          if (operand.includes(',') || operand.includes('.')) return source;
          return operand === '' ? (trimmed === '' ? '0,' : `${trimmed} 0,`) : `${trimmed},`;
        }
        const digits = chunk.replace(/^0+/, '') || '0';
        if (freshStart) return digits;
        if (operand === '0') return `${trimmed.slice(0, -1)}${digits}`;
        if (operand === '') return trimmed === '' ? digits : `${trimmed} ${digits}`;
        return `${trimmed}${chunk}`;
      }

      // Оператор: ровно один знак между операндами.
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
   * Быстрая пилюля: вставляет свою чистую сумму в выражение без знака.
   * После оператора дописывает ожидаемый операнд (`25 +` → `25 + 1534`),
   * иначе заменяет последнее число. Следующая цифра начинает свежее число —
   * знак оставляем на усмотрение пользователя.
   */
  const insertAmount = (amount: number) => {
    hapticSelection();
    const value = String(roundCents(amount));
    const hasChecked = checkedItems.length > 0;
    const checkedBase = hasChecked ? composeCheckedGroup(expression, checkedAmounts) : null;
    setExpression((current) => {
      const trimmed = (checkedBase ?? current).trimEnd();
      // Зафиксированный результат — чистый лист: пилюля начинает положительное число.
      if (trimmed === '' || awaitsNewNumber) {
        return value;
      }
      if (endsWithOperator(trimmed)) {
        return `${trimmed} ${value}`;
      }
      // Группа в скобках закрыта: пилюля может идти только через плюс.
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
      // Галочки живут внутри собранной записи: удаляем из собранного текста
      // и фиксируем, чтобы группа в скобках ушла целиком.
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
      // Снятие последней отмеченной траты убирает оператор, который открыл группу,
      // и запись возвращается к своей ручной части.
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

  /** Экран и клавиатура: закреплены под скроллом или внутри него на низком окне. */
  const consoleBlock = (
    <View style={styles.console}>
      {/* Экран вплотную над клавиатурой: цифры появляются там, куда жмёт палец. */}
      <View style={[styles.display, isMono ? styles.displayMono : null]}>
        <View style={styles.displayText}>
          {/* Активная запись сверху: цифры не перепрыгивают строки, когда приходит оператор. */}
          <ScrollView
            ref={setEntryScrollRef}
            horizontal
            nestedScrollEnabled={true}
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}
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
        <AppIconButton
          variant="ghost"
          shape="rounded"
          size={32}
          onPress={() => void copyTotal()}
          disabled={total === null}
          hitSlop={8}
          accessibilityLabel={isCopied ? 'Итог скопирован' : 'Скопировать итог'}
          icon={
            isCopied ? (
              <Check
                size={15}
                color={
                  theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.emerald
                }
                strokeWidth={2.6}
              />
            ) : (
              <Copy size={15} color={theme.colors.textSecondary} strokeWidth={2.2} />
            )
          }
        />
      </View>

      <View style={styles.keypad}>
        {KEYPAD_ROWS.map((row) => (
          <View key={row.join('')} style={styles.keypadRow}>
            {row.map((key) => {
              const isAccent = key === '=' || key === '÷' || key === '×' || key === '−' || key === '+';
              /** Четыре клавиши операторов носят акцентные чернила темы, без заливки. */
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

          <SheetHeader
            title="Калькулятор"
            onClose={onClose}
            closeLabel="Закрыть калькулятор"
            style={styles.header}
            actions={
              <SheetHelpButton
                onPress={() => {
                  hapticSelection();
                  setHelpOpen(true);
                }}
                accessibilityLabel="Справка по калькулятору"
                accessibilityHint="Коротко о кнопках калькулятора"
              />
            }
          />

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <SegmentedControl
              equal
              accessibilityLabel="Валюта расчёта"
              options={CURRENCY_OPTIONS}
              value={currency}
              onChange={(next) => {
                setCurrency(next);
                setExpression('');
                setChecked(new Set());
                setIsCopied(false);
                setAwaitsNewNumber(false);
              }}
            />
            <View style={styles.tools}>
              <View style={styles.pills}>
                {quickFillPills.map((pill) => {
                  const formatted = formatMoney(pill.amount, currency);
                  const disabled = pill.amount === 0;
                  return (
                    <Pressable
                      key={pill.label}
                      onPress={() => insertAmount(pill.amount)}
                      disabled={disabled}
                      accessibilityRole="button"
                      accessibilityState={disabled ? { disabled: true } : undefined}
                      accessibilityLabel={`${pill.label}, ${formatted}`}
                      style={({ pressed }) => [
                        styles.pill,
                        disabled && styles.pillDisabled,
                        pressed && !disabled && styles.pressed,
                      ]}
                    >
                      <Text style={styles.pillText}>{`${pill.label} (${formatted})`}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.checklistCard}>
                <AccordionRow
                  open={isListOpen && hasItems}
                  onToggle={() => setIsListOpen((current) => !current)}
                  disabled={!hasItems}
                  showChevron={hasItems}
                  accessibilityLabel={`Платежи периода, ${items.length}`}
                  style={styles.accordion}
                  contentStyle={styles.accordionContent}
                  bodyStyle={styles.checklist}
                  body={
                    items.length > 0 ? (
                      items.map((item, index) => {
                        const isOn = checked.has(item.id);
                        const startsGroup =
                          index === 0 || items[index - 1]?.isOverdue !== item.isOverdue;
                        return (
                          <View key={item.id}>
                            {startsGroup ? (
                              <Text style={styles.checkGroup}>
                                {item.isOverdue ? 'Просроченные' : 'Предстоящие'}
                              </Text>
                            ) : null}
                            <Pressable
                              onPress={() => toggleItem(item)}
                              accessibilityRole="checkbox"
                              accessibilityState={{ checked: isOn }}
                              accessibilityLabel={`${item.title}, ${formatMoney(item.amount, currency)}`}
                              style={({ pressed }) => [
                                styles.checkRow,
                                index < items.length - 1 && styles.checkRowDivider,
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
                          </View>
                        );
                      })
                    ) : (
                      <Text style={styles.emptyHint}>Нет неоплаченных платежей с суммой</Text>
                    )
                  }
                >
                  <Text style={[styles.accordionTitle, !hasItems && styles.accordionTitleMuted]}>
                    Платежи периода · {items.length}
                  </Text>
                  {checkedCount > 0 ? <AppBadge label={checkedCount} /> : null}
                </AccordionRow>
              </View>
            </View>
            {isShort ? consoleBlock : null}
          </ScrollView>

          {isShort ? null : consoleBlock}
        </AnimatedSheet>

        {isHelpOpen ? (
          <SheetHint
            title="Полезные фишки калькулятора"
            text={
              '• **Быстрая подстановка сумм:** кнопки над клавиатурой в один тап вставляют цифры периода — «Осталось», «Всего», «Оплачено» или «Поступление» (если оно задано).\n' +
              '• **Выбор отдельных счетов:** раскрой «Платежи периода» и отметь галочками нужные счета — калькулятор сам сложит их в скобках, чтобы удобно вычесть из баланса карты.'
            }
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
      /* Панель бренда: лунно-белый блеск основных карточек поверх сумеречного стекла. */
      ...(theme.sheetHighlight ? { borderTopColor: theme.sheetHighlight } : {}),
      overflow: 'hidden',
      ...glassBackdropFilter(theme, theme.sheetBackdropBlur),
    },
    /** Монохром: матовая графитовая панель, без блеска и размытия. */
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
      paddingBottom: 4,
    },
    scroll: {
      flexShrink: 1,
    },
    scrollContent: {
      gap: spacing.sm,
      paddingTop: spacing.sm,
      paddingBottom: spacing.xs,
    },
    /** Пилюли сумм и открывашка чек-листа делят один блок. */
    tools: {
      gap: spacing.sm,
    },
    /** Закреплённая консоль: экран и клавиши никогда не уходят из-под пальца. */
    console: {
      gap: spacing.sm,
      marginTop: spacing.sm,
    },
    /** Двухэтажная консоль с выравниванием вправо: активная запись сверху, живой результат снизу. */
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
    /** Активная запись всегда крупной верхней строкой; длинные цепочки скроллятся вбок. */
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
    /** Живой результат под записью; пусто (но место зарезервировано), пока не появится оператор. */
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
    /** Всегда резервирует два ряда пилюль, чтобы смена валюты не дёргала шторку. */
    pills: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'flex-start',
      alignContent: 'flex-start',
      gap: spacing.xs,
      minHeight: PILL_HEIGHT * 2 + spacing.xs,
    },
    /** Та же геометрия и токены, что у ChoiceChip sm. */
    pill: {
      minHeight: PILL_HEIGHT,
      justifyContent: 'center',
      paddingHorizontal: 10,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.chipBorder,
      backgroundColor: theme.colors.chipSurface,
    },
    /** Нулевая пилюля держит ту же геометрию, только спокойная и неинтерактивная. */
    pillDisabled: {
      opacity: 0.45,
    },
    pillText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: theme.colors.chipText,
    },
    /** Одна общая карточка держит триггер и развёрнутый чек-лист. */
    checklistCard: {
      ...surfaceChrome(theme),
      borderRadius: 16,
      overflow: 'hidden',
      backgroundColor: theme.colors.surface,
    },
    /** Триггер внутри общей карточки: без своей рамки и заливки. */
    accordion: {
      minHeight: MIN_TOUCH,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    accordionContent: {
      gap: spacing.xs,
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
    checklist: {
      borderTopWidth: 1,
      borderTopColor: theme.colors.borderSubtle,
    },
    checkGroup: {
      paddingHorizontal: 14,
      paddingTop: 8,
      paddingBottom: 2,
      fontSize: 11,
      fontWeight: '600',
      color: theme.colors.textMuted,
    },
    checkRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderWidth: 0,
      borderRadius: 0,
      marginBottom: 0,
      backgroundColor: 'transparent',
    },
    /** Соседние строки разделяет тонкая линия, а не собственные карточки. */
    checkRowDivider: {
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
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
    /** Операторам даём на ступень больше жирности, чем обычным цифрам. */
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
    /** BWR: плашка оператора остаётся спокойным графитом под карминовыми чернилами. */
    keyOperatorBwr: {
      backgroundColor: theme.colors.surfaceAlt,
    },
    keyEquals: {
      borderColor: theme.colors.chipActiveBorder,
      backgroundColor: theme.colors.chipActiveSurface,
      /* Янтарный ореол клавиши подтверждения. */
      ...(theme.controlGlowShadow ? { boxShadow: theme.controlGlowShadow } : {}),
    },
    /** Единственное белое действие монохромной клавиатуры. */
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
    /** Операторы читаются как акцент: кармин на BWR, чернила на крафте, оттенок темы в остальных. */
    keyLabelOperator: {
      color: theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.accent,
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
