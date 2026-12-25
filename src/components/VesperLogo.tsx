import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Path,
  Polygon,
  RadialGradient,
  Stop,
} from 'react-native-svg';

import { useTheme } from '@/theme/ThemeProvider';

/**
 * Фирменный арт — точный экспорт из Illustrator, в собственных единицах ассета.
 * Ни одно значение здесь не пересчитывается: тема лишь поставляет чернила.
 */
interface ArtBox {
  width: number;
  height: number;
}

const WORDMARK_BOX: ArtBox = { width: 335.75, height: 91.55 };
const MARK_BOX: ArtBox = { width: 96, height: 82 };

/** Где заканчивается последняя буква; всё правее — пара звёзд. */
const WORDMARK_WORD_END = 274.1;
/** Доля высоты знака, которую занимают звёзды, свисающие справа от V. */
const MARK_STAR_SHARE = 0.55;

/** Пять букв после V: E S P E R. Сама V — многоугольник ниже. */
const WORDMARK_PATHS = [
  'M259.34,77.38l-9.9.06v-37.6s9.88,0,9.88,0l.15,6.98c2.2-4.23,6.05-6.95,10.72-7.62l3.9-.2v9.75c-2.7-.37-5.34-.3-8.01.48-3.93,1.15-6.45,4.53-6.71,8.68L259.34,77.38Z',
  'M182.67,47.59c-3.02-6.65-10.24-10.11-17.23-7.8-2.71.9-4.64,2.85-6.28,5.17l-.09-5.14-9.88.04v51.69s9.88-.01,9.88-.01l.12-18.97c2.51,3.51,5.74,5.31,9.67,5.51,4.9.34,9.29-1.78,12.12-5.8C185.63,65.46,186.07,55.09,182.67,47.59ZM167.76,69.07c-2.48.25-4.93-.66-6.5-2.79-3.22-4.35-3.22-10.74-.12-15.18,1.61-2.32,4.2-3.24,6.87-2.94,2.43.27,4.49,1.96,5.56,4.49C176.29,59.04,174.25,68.43,167.76,69.07Z',
  'M223.18,39.93c-2.65-.89-5.33-1.03-8.17-.78-6.38.55-11.68,4.44-14.14,10.4-2.39,5.8-2.39,12.37-.07,18.22,2.22,5.58,7.05,9.3,12.94,10.15,8.08,1.16,15.15-1.24,19.16-8.38l-7.72-4.68-1.91,2.58c-1.91,2.01-4.37,2.9-7.08,2.49-3.84-.58-6.37-3.89-6.84-7.86l24.07-.03C235.35,52.66,232.35,43.01,223.18,39.93ZM209.59,54.21c.36-2.8,1.9-5.16,3.91-6.21,2.6-1.36,5.6-1.23,7.77.45,1.68,1.3,2.38,3.28,2.67,5.69L209.59,54.21Z',
  'M127.43,76.64c-3.94,1.68-7.93,1.8-12.08,1.29-5.37-.67-10.08-3.77-12.5-8.53l7.44-4.89c2.28,4.56,7.3,6.79,12.09,5.22,1.03-.41,1.82-1.17,2.03-1.98,1.32-4.87-7.53-4.7-13.54-7.55-2.23-1.06-4.44-2.49-5.63-4.73-2.91-5.47-.47-11.96,5.05-14.62,3-1.45,6.15-1.92,9.53-1.79,5.82.01,10.98,2.86,14.07,7.94l-7.23,4.94c-2.18-3.88-6.56-5.9-10.68-4.3-1.06.41-1.8,1.22-1.97,2.07-.55,2.6,2.51,3.71,5.49,4.46,5.13,1.29,11.87,2.89,13.99,7.63C136.1,67.64,133.38,74.1,127.43,76.64Z',
  'M79.17,39.95c-4.53-1.42-9.47-1.27-13.83.69-9.58,4.29-12.09,16.46-8.93,26.14,1.73,5.3,5.86,9.26,11.24,10.68,8.17,2.15,17.16-.23,21.16-7.94l-7.76-4.59c-2.7,5.05-7.74,6.47-11.93,3.81-2.04-1.29-3.45-3.77-3.68-6.67h23.94C91.42,53.02,88.41,42.86,79.17,39.95ZM65.59,54.2c.35-2.81,1.82-5.19,3.91-6.24,2.61-1.3,5.62-1.22,7.79.5,1.68,1.32,2.39,3.3,2.64,5.69L65.59,54.2Z',
];

/** V как чернила плюс срез её правого кончика, вырезанный акцентным тоном. */
const V_BASE_POINTS = '37.47 27.34 48.58 27.32 29.53 77.37 19.1 77.43 4.46 39.12 15.29 39.07 24.32 64.19 37.47 27.34';
const V_CUT_PATH = 'M11.1,27.34l-11.1-.02,3.97,10.35h10.82L11.1,27.34Z';

/** Четырёхлучевые звёзды: большая над словом, маленькая под её лучом. */
const STAR_MAIN_PATH =
  'M293.43,33.56c-3.64-7.86-9.53-11.35-17.94-13.31,3.1-.91,6.16-1.74,9-3.39,2.72-1.48,4.97-3.43,6.71-6,2.37-3.26,3.51-6.94,4.53-10.86,1.2,5.32,3.05,9.81,6.66,13.53,3.76,3.45,8.26,5.41,13.49,6.67-11.54,2.88-17.31,8.19-20.14,20.26L293.43,33.56Z';
const STAR_SMALL_PATH =
  'M324.07,60.08c-.86-2.7-1.63-5.24-3.55-7.27-2.13-2.29-4.89-3.41-8.1-4.27,3.15-.74,6.15-1.89,8.32-4.37,1.78-1.96,2.5-4.34,3.36-7.04,1.76,7.01,5.03,9.68,11.65,11.46-3.31.76-6.11,1.97-8.26,4.34C325.64,54.87,324.97,57.24,324.07,60.08Z';

/**
 * Знак — та же V на своём холсте; звёзды сохраняют арт и лишь подтянуты к
 * букве, отсюда смещения в единицах ассета.
 */
const MARK_MAIN_SHIFT = 'translate(-226, 2)';
const MARK_SMALL_SHIFT = 'translate(-242, 4)';

/** Одно падение и подъём звезды, в миллисекундах. */
const DIP_MS = 550;
/** Маленькая звезда идёт чуть быстрее и не в такт. */
const SMALL_DIP_MS = 480;
const SMALL_PHASE_MS = 220;
/** Возврат к спокойной яркости после выключения мигания. */
const SETTLE_MS = 240;
const SMALL_IDLE_OPACITY = 0.9;

/** Центр большой звезды в каждом арте — для фирменного ореола позади неё. */
const WORDMARK_STAR_CENTRE = { x: 298, y: 31 };
const MARK_STAR_CENTRE = { x: 72, y: 33 };
/** Радиус ореола в единицах арта: шире звезды, но всё ещё внутри короба. */
const STAR_GLOW_RADIUS = 34;

export type VesperLogoVariant = 'wordmark' | 'mark';

export interface VesperLogoProps {
  /** `wordmark` для шапки, `mark` для экрана загрузки и компактного знака. */
  variant?: VesperLogoVariant;
  /** Высота в точках; ширина следует собственным пропорциям арта. */
  size?: number;
  /** Мягкое независимое мигание звёзд; буквы никогда не двигаются. */
  twinkle?: boolean;
}

interface StarLayerProps {
  box: ArtBox;
  d: string;
  fill: string;
  opacity: Animated.Value;
  /** Размещение в единицах ассета, нужно знаку, чтобы переиспользовать арт звёзд. */
  transform?: string;
}

/**
 * Одна звезда на своём холсте поверх арта. Анимируется только `style.opacity`:
 * нативный драйвер не умеет вести SVG-пропсы, но этот слой ведёт с удовольствием.
 */
function StarLayer({ box, d, fill, opacity, transform }: StarLayerProps) {
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity }]} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox={`0 0 ${box.width} ${box.height}`}>
        <Path d={d} fill={fill} transform={transform} />
      </Svg>
    </Animated.View>
  );
}

/**
 * Один логотип на всё приложение (#36), прямо из фирменного арта:
 * wordmark — полное имя, mark — одна V. Оба держат чернила текущей темы и
 * одну и ту же пару акцентных звёзд.
 */
export function VesperLogo({ variant = 'wordmark', size, twinkle = false }: VesperLogoProps) {
  const theme = useTheme();
  // Ленивое состояние, а не рефы: анимированные значения читаются во время рендера.
  const [mainStarOpacity] = useState(() => new Animated.Value(1));
  const [smallStarOpacity] = useState(() => new Animated.Value(0.85));

  useEffect(() => {
    const timing = (value: Animated.Value, toValue: number, duration: number) =>
      Animated.timing(value, {
        toValue,
        duration,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      });

    if (!twinkle) {
      const settle = Animated.parallel([
        timing(mainStarOpacity, 1, SETTLE_MS),
        timing(smallStarOpacity, SMALL_IDLE_OPACITY, SETTLE_MS),
      ]);
      settle.start();
      return () => settle.stop();
    }

    const mainLoop = Animated.loop(
      Animated.sequence([
        timing(mainStarOpacity, 0.38, DIP_MS),
        timing(mainStarOpacity, 1, DIP_MS),
      ]),
    );

    // Тот же цикл с задержкой старта, чтобы пара никогда не мигала в такт.
    const smallLoop = Animated.loop(
      Animated.sequence([
        Animated.delay(SMALL_PHASE_MS),
        timing(smallStarOpacity, 0.3, SMALL_DIP_MS),
        timing(smallStarOpacity, 1, SMALL_DIP_MS),
      ]),
    );

    mainLoop.start();
    smallLoop.start();

    return () => {
      mainLoop.stop();
      smallLoop.stop();
    };
  }, [twinkle, mainStarOpacity, smallStarOpacity]);

  const ink = theme.colors.textPrimary;
  const accent = theme.colors.sparkle;
  const soft = theme.colors.sparkleSoft;
  /** Только фирменная палитра: большая звезда несёт мягкий янтарный ореол. */
  const glow = theme.accentGlow;
  const glowCentre = variant === 'mark' ? MARK_STAR_CENTRE : WORDMARK_STAR_CENTRE;

  const isMark = variant === 'mark';
  const box = isMark ? MARK_BOX : WORDMARK_BOX;
  const height = size ?? (isMark ? 52 : 24);
  const width = Math.round(height * (box.width / box.height));

  // Звёзды свисают справа от слова (или одной V), поэтому центрированный
  // короб оставил бы буквы левее центра. Вычет этой хвостовой ширины
  // из вёрстки заставляет родителя центрировать слово: половина её — смещение.
  const trailing = isMark
    ? Math.round(height * MARK_STAR_SHARE)
    : Math.round(height * ((box.width - WORDMARK_WORD_END) / box.height));

  return (
    <View
      style={[styles.wrap, { width, height }, trailing > 0 && { marginRight: -trailing }]}
    >
      <Svg width={width} height={height} viewBox={`0 0 ${box.width} ${box.height}`}>
        {glow !== null ? (
          <Defs>
            <RadialGradient id="logo-star-glow" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={accent} stopOpacity={0.45} />
              <Stop offset="1" stopColor={accent} stopOpacity={0} />
            </RadialGradient>
          </Defs>
        ) : null}
        {/* Ореол лежит под артом: он никогда не размывает буквы. */}
        {glow !== null ? (
          <Circle
            cx={glowCentre.x}
            cy={glowCentre.y}
            r={STAR_GLOW_RADIUS}
            fill="url(#logo-star-glow)"
          />
        ) : null}
        <Polygon points={V_BASE_POINTS} fill={ink} />
        <Path d={V_CUT_PATH} fill={accent} />
        {isMark
          ? null
          : WORDMARK_PATHS.map(d => <Path d={d} fill={ink} key={d} />)}
      </Svg>
      <StarLayer
        box={box}
        d={STAR_MAIN_PATH}
        fill={accent}
        opacity={mainStarOpacity}
        transform={isMark ? MARK_MAIN_SHIFT : undefined}
      />
      <StarLayer
        box={box}
        d={STAR_SMALL_PATH}
        fill={soft}
        opacity={smallStarOpacity}
        transform={isMark ? MARK_SMALL_SHIFT : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
