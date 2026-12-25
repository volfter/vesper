import { ChevronDown } from 'lucide-react-native';
import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Theme } from '@/theme';
import { radius, spacing, typography, useResponsive } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticSelection } from '@/utils/haptics';

import { AppButton } from './AppButton';

/** Наибольшая ширина, до которой растёт карточка помощи на десктопе. */
const CARD_MAX_WIDTH = 420;

export interface HintCardProps {
  title: string;
  /** Живое описание плашки: что она делает, без воды. */
  text: string;
  /** Бытовые сцены функции: без них ссылка скрыта. */
  examples?: readonly string[];
  /** «Понятно»: сворачивает карточку обратно к бейджам экрана. */
  onClose: () => void;
  /** «Выйти из подсказок»: выход предлагает только режим подсказок. */
  onExit?: () => void;
  /** Ширина плашки; оверлей и шит считают свою. */
  width?: number;
  /** Потолок высоты окна: тело прокручивается, действия остаются прижаты. */
  maxHeight?: number;
  /** Отрисованная высота, чтобы оверлей не давал карточке перекрыть плашку. */
  onHeight?: (height: number) => void;
  /** Блок сцен изменил размер: оверлей сбрасывает старый потолок высоты. */
  onExpanded?: () => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * Плотная карточка режима подсказок и помощи шита: непрозрачная плашка с
 * описанием, необязательным блоком сцен и двумя закрывающими действиями.
 * Тело прокручивается, так что длинный текст никогда не выталкивает действия
 * за короткий экран.
 */
export function HintCard({
  title,
  text,
  examples,
  onClose,
  onExit,
  width,
  maxHeight,
  onHeight,
  onExpanded,
  style,
}: HintCardProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  const [isOpen, setOpen] = useState(false);
  const hasExamples = examples !== undefined && examples.length > 0;

  const toggleExamples = () => {
    hapticSelection();
    onExpanded?.();
    setOpen((current) => !current);
  };

  const lines = text.split('\n');

  /** Одна строка текста: `**lead:**` становится выделением-зачином основного цвета. */
  const renderLine = (line: string) => {
    const match = line.match(/^(.*?)\*\*(.+?)\*\*(.*)$/);
    if (!match) {
      return line;
    }
    return (
      <>
        {match[1]}
        <Text style={styles.strong}>{match[2]}</Text>
        {match[3]}
      </>
    );
  };

  return (
    <View
      onLayout={
        onHeight === undefined
          ? undefined
          : (event) => onHeight(Math.round(event.nativeEvent.layout.height))
      }
      style={[
        styles.card,
        isMono ? styles.cardMono : null,
        width === undefined ? null : { width },
        maxHeight === undefined ? null : { maxHeight },
        style,
      ]}
    >
      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
      >
        <Text style={styles.title}>{title}</Text>
        {lines.length === 1 ? (
          <Text style={styles.text}>{renderLine(lines[0] ?? '')}</Text>
        ) : (
          <View>
            {lines.map((line, index) => {
              const gap = index === lines.length - 1 ? null : styles.lineGap;
              const key = `${index}-${line.slice(0, 24)}`;
              if (line.startsWith('• ')) {
                return (
                  <View key={key} style={[styles.bulletRow, gap]}>
                    <Text style={styles.bullet}>•</Text>
                    <Text style={[styles.text, styles.bulletText]}>
                      {renderLine(line.slice(2))}
                    </Text>
                  </View>
                );
              }
              return (
                <Text key={key} style={[styles.text, gap]}>
                  {renderLine(line)}
                </Text>
              );
            })}
          </View>
        )}

        {hasExamples ? (
          <>
            <Pressable
              onPress={toggleExamples}
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              accessibilityLabel="Когда пригодится"
              accessibilityHint="Показать или скрыть примеры из жизни"
              hitSlop={spacing.xxs}
              style={({ pressed }) => [styles.link, pressed && styles.pressed]}
            >
              <Text style={styles.linkText}>Когда пригодится</Text>
              <View style={{ transform: [{ rotate: isOpen ? '180deg' : '0deg' }] }}>
                <ChevronDown
                  size={14}
                  color={
                    theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.accent
                  }
                  strokeWidth={2.4}
                />
              </View>
            </Pressable>

            {isOpen ? (
              <View style={[styles.examples, isMono ? styles.examplesMono : null]}>
                {examples.map((example) => (
                  <View key={example} style={styles.exampleRow}>
                    <View style={[styles.exampleDot, isMono ? styles.exampleDotMono : null]} />
                    <Text style={styles.exampleText}>{example}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>

      <View style={styles.actions}>
        <AppButton
          variant="primary"
          flex
          label="Понятно"
          onPress={() => {
            hapticSelection();
            onClose();
          }}
          accessibilityLabel="Понятно, закрыть подсказку"
        />

        {onExit === undefined ? null : (
          <AppButton
            variant="secondary"
            flex
            label="Выйти из подсказок"
            onPress={() => {
              hapticSelection();
              onExit();
            }}
            accessibilityLabel="Выйти из подсказок"
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
          />
        )}
      </View>
    </View>
  );
}

export interface SheetHintProps {
  title: string;
  text: string;
  examples?: readonly string[];
  onClose: () => void;
}

/**
 * Помощь одного шита: та же плотная карточка на полном затемнении,
 * смонтированная внутри собственного `Modal` шита, чтобы всегда оставаться
 * поверх шита, который она объясняет.
 */
export function SheetHint({ title, text, examples, onClose }: SheetHintProps) {
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const cardWidth = Math.min(width - responsive.gutter * 2, CARD_MAX_WIDTH);
  const maxHeight = Math.max(240, height - insets.top - insets.bottom - spacing.xl * 2);

  return (
    <View style={[StyleSheet.absoluteFill, styles.sheetRoot]}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Закрыть справку"
      />
      <View style={styles.sheetCenter} pointerEvents="box-none">
        <HintCard
          title={title}
          text={text}
          examples={examples}
          onClose={onClose}
          width={cardWidth}
          maxHeight={maxHeight}
        />
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    /** Плотная плашка подсказки: непрозрачная, чтобы текст не просвечивал. */
    card: {
      gap: spacing.xs,
      padding: spacing.md,
      borderRadius: theme.cardRadius,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
      ...theme.shadows.card,
    },
    /** Моно: матовый графитовый шит с чётким разделителем. */
    cardMono: {
      borderColor: theme.colors.monoInputBorder,
      backgroundColor: theme.colors.monoSheet,
    },
    /** Длинный текст прокручивается вместо выталкивания действий. */
    body: {
      flexGrow: 0,
      flexShrink: 1,
    },
    bodyContent: {
      gap: spacing.xs,
      paddingBottom: spacing.xxs,
    },
    title: {
      ...typography.headline,
      fontSize: 16.5,
      color: theme.colors.textPrimary,
    },
    text: {
      ...typography.body,
      fontSize: 13.5,
      lineHeight: 19,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    strong: {
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },
    lineGap: {
      marginBottom: 8,
    },
    bulletRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
    },
    bullet: {
      ...typography.body,
      fontSize: 13.5,
      lineHeight: 19,
      fontWeight: '500',
      color: theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.accent,
    },
    bulletText: {
      flex: 1,
    },
    /** Свёрнутые сцены функции: тихая акцентная строка, без плашки. */
    link: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      minHeight: 28,
      marginTop: 2,
    },
    linkText: {
      fontSize: 12.5,
      fontWeight: '700',
      color: theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.accent,
    },
    examples: {
      gap: spacing.xs,
      padding: spacing.sm,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.inputFill,
    },
    examplesMono: {
      borderColor: theme.colors.monoInputBorder,
      backgroundColor: theme.colors.monoInput,
    },
    exampleRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.xs,
    },
    exampleDot: {
      width: 5,
      height: 5,
      marginTop: 6,
      borderRadius: radius.pill,
      backgroundColor: theme.colors.accent,
    },
    exampleDotMono: {
      backgroundColor: theme.colors.monoPrimary,
    },
    exampleText: {
      flex: 1,
      fontSize: 12.5,
      lineHeight: 17.5,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      marginTop: spacing.xxs,
    },
    sheetRoot: {
      backgroundColor: theme.colors.overlay,
    },
    sheetCenter: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.md,
    },
    pressed: {
      opacity: 0.75,
    },
  });
