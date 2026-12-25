import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Platform, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';

interface GlassBackdropProps {
  /** Шиты размывают сильнее, чем карточки, парящие на ленте. */
  tone?: 'sheet' | 'card';
  /** Радиус углов панели, чтобы размытие и блик оставались внутри рамки. */
  radius?: number;
  /** Нижние шиты скругляют только верхний край; парящие карточки — все четыре. */
  corners?: 'top' | 'all';
}

/**
 * Настоящая стеклянная оптика для двух стеклянных тем (#44): размытая копия
 * цветного фона, полупрозрачная тонированная плашка, световой блик вдоль
 * верхнего края и светящийся разделитель. В вебе размытие берётся из CSS
 * `backdrop-filter` стиля хоста; на нативе здесь рендерится `BlurView`.
 * Фирменная палитра держит свою двухслойную панель шита ниже.
 */
/**
 * Закатная заливка фирменных шитов: янтарь, коралл, индиго, затем прозрачность.
 * Стопы расставлены так, чтобы последнему оттенку было долго растворяться,
 * а не обрываться видимым краем.
 */
const VESPER_WASH = [
  'rgba(245, 158, 11, 0.14)',
  'rgba(244, 63, 94, 0.10)',
  'rgba(99, 102, 241, 0.12)',
  'transparent',
] as const;

/** Позиции `VESPER_WASH`: хвост растворяется за последние 38 % полосы. */
const VESPER_WASH_STOPS = [0, 0.34, 0.62, 1] as const;

/** Неоновый разделитель фирменных шитов: тот же градиент, что у дуг. */
const VESPER_EDGE = ['#F59E0B', '#F43F5E', '#818CF8'] as const;

export function GlassBackdrop({ tone = 'card', radius = 0, corners = 'top' }: GlassBackdropProps) {
  const theme = useTheme();
  const clip =
    corners === 'all'
      ? { borderRadius: radius }
      : { borderTopLeftRadius: radius, borderTopRightRadius: radius };

  /**
   * Фирменная палитра: её шиты — сумеречное стекло, поэтому они берут
   * закатную заливку лент за блоком героя — мягкий градиент, падающий от
   * верхнего края, плюс один неоновый разделитель. Градиент идёт сверху вниз
   * и заканчивается прозрачностью, так что панель никогда не показывает
   * резкий шов там, где заканчивается полоса. Vesper идёт по варианту
   * `minimal`, поэтому не доходит до морозного потока ниже и получает только
   * эти два слоя; восемь остальных тем сохраняют свою точную оптику.
   */
  if (theme.id === 'vesper') {
    if (tone !== 'sheet') {
      return null;
    }
    return (
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, clip, styles.clip]}>
        <LinearGradient
          colors={VESPER_WASH as unknown as [string, string, string, string]}
          locations={VESPER_WASH_STOPS as unknown as [number, number, number, number]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={styles.wash}
        />
        <LinearGradient
          colors={VESPER_EDGE as unknown as [string, string, string]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.neonEdge}
        />
      </View>
    );
  }

  if (theme.variant !== 'glass') {
    return null;
  }

  const sheen = theme.glassSheen ?? null;

  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, clip, styles.clip]}
    >
      {Platform.OS === 'web' ? null : (
        <>
          <BlurView
            intensity={tone === 'sheet' ? 55 : 35}
            tint={theme.isDark ? 'dark' : 'light'}
            style={StyleSheet.absoluteFill}
          />
          <View
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor:
                  tone === 'sheet' ? theme.colors.sheetSurface : theme.colors.glass,
              },
            ]}
          />
        </>
      )}

      {sheen !== null ? (
        <LinearGradient
          colors={[sheen, 'transparent'] as unknown as [string, string]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={[styles.sheen, { height: theme.glassSheenHeight ?? 96 }]}
        />
      ) : null}
      <View
        style={[styles.edge, { backgroundColor: theme.cardHighlight ?? 'transparent' }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
  /** Мягкий свет, падающий от верхнего края каждой стеклянной панели. */
  sheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 96,
  },
  /** Фирменная панель: закатные ленты просвечивают через верхние 200 px. */
  wash: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 200,
  },
  /** Фирменная панель: один неоновый разделитель вдоль самого верхнего края. */
  neonEdge: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    opacity: 0.75,
  },
  edge: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
  },
});
