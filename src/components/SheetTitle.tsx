import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { typography } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';

/** Базовая гарнитура заголовка шторки и минимум, до которого он может сжаться. */
const BASE_SIZE = 18;
const MIN_SIZE = 12;
/** Достаточно широко, чтобы измерительный двойник никогда не переносился своим хостом. */
const MEASURE_WIDTH = 1000;

interface SheetTitleProps {
  /** Текст заголовка, всегда в одну строку рядом с кнопкой закрытия. */
  text: string;
  /** Необязательная маленькая строка над заголовком, например "СУММА ОПЛАТЫ". */
  overline?: string;
  /** Необязательная тихая строка под заголовком. */
  subtitle?: string;
}

/**
 * Заголовок шторки, который никогда не обрезается. `adjustsFontSizeToFit` есть
 * только на iOS, поэтому самое длинное название расписания ("Добавить повторяющееся
 * поступление") молча превратилось бы в многоточие на Android и вебе. Вместо этого
 * невидимый двойник сообщает натуральную ширину при `BASE_SIZE`, а видимое лицо
 * масштабируется под фактическую ширину шапки.
 */
export function SheetTitle({ text, overline, subtitle }: SheetTitleProps) {
  const styles = useThemedStyles(createStyles);
  const [boxWidth, setBoxWidth] = useState(0);
  const [naturalWidth, setNaturalWidth] = useState(0);

  const shrinks = boxWidth > 0 && naturalWidth > boxWidth;
  const scale = shrinks ? boxWidth / naturalWidth : 1;
  // Трекинг остаётся фиксированным, пока лицо сжимается, поэтому линейная оценка
  // даёт на пару пикселей шире; запас держит последний глиф от края.
  const fontSize = shrinks
    ? Math.max(MIN_SIZE, Math.round(BASE_SIZE * scale * 0.96 * 10) / 10)
    : BASE_SIZE;

  return (
    <View
      style={styles.box}
      onLayout={({ nativeEvent: { layout } }) => setBoxWidth(layout.width)}
    >
      {overline ? (
        <Text style={styles.overline} numberOfLines={1}>
          {overline}
        </Text>
      ) : null}
      <Text style={[styles.title, { fontSize }]} numberOfLines={1}>
        {text}
      </Text>
      {subtitle ? (
        <Text style={styles.subtitle} numberOfLines={2}>
          {subtitle}
        </Text>
      ) : null}
      <View
        style={styles.measure}
        pointerEvents="none"
        accessible={false}
        aria-hidden
      >
        <Text
          style={styles.measureText}
          numberOfLines={1}
          onLayout={({ nativeEvent: { layout } }) => setNaturalWidth(layout.width)}
        >
          {text}
        </Text>
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    box: {
      flex: 1,
      gap: 2,
      justifyContent: 'center',
    },
    overline: {
      ...typography.overline,
      fontSize: 10,
      letterSpacing: 1.2,
      color: theme.colors.textMuted,
    },
    title: {
      ...typography.headline,
      fontSize: BASE_SIZE,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    subtitle: {
      ...typography.caption,
      fontSize: 11.5,
      lineHeight: 15,
      color: theme.colors.textMuted,
    },
    /** Копия заголовка вне экрана: существует только для измерения. */
    measure: {
      position: 'absolute',
      top: 0,
      left: 0,
      width: MEASURE_WIDTH,
      flexDirection: 'row',
      opacity: 0,
    },
    measureText: {
      ...typography.headline,
      flexShrink: 0,
      fontSize: BASE_SIZE,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
  });
