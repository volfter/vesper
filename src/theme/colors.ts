/**
 * Палитры Vesper (#36). Девять полных тем — пять тёмных, четыре светлых —
 * собраны из одной основной спецификации, чтобы все компоненты читали одни и
 * те же имена токенов. `paid` в каждой палитре остаётся зарезервированным
 * сигналом «оплачено» (#1). `vesper` — фирменная палитра и выбор по умолчанию
 * при первом запуске.
 */

export type ThemeId =
  | 'vesper'
  | 'dark-minimal'
  | 'dark-glass'
  | 'dark-mono'
  | 'bwr'
  | 'light-minimal'
  | 'light-glass'
  | 'light-mono'
  | 'vellum';

export const DEFAULT_THEME_ID: ThemeId = 'vesper';

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  group: 'Тёмные' | 'Светлые';
  isDark: boolean;
  /** Превью свотча: страница, карточка, акцент ожидающего платежа, акцент оплаченного. */
  preview: { background: string; surface: string; accent: string; paid: string };
}

/**
 * Хром плоских тем. В двух монохромных вариантах каждое значение — серый;
 * OLED-бенто идёт белым по графиту, швейцарская — чернилами по бумаге.
 * BWR берёт тот же плоский хром со своими оттенками: красный акцент заменяет
 * «графитовую» плашку #1C1C1C, а белая инверсия #FFFFFF объединяет тему.
 */
interface MonoSpec {
  /** Строка платежа: заливка карточки и её швы (на OLED — одна сплошная плашка). */
  rowLeft: string;
  rowRight: string;
  rowBorder: string;
  rowDivider: string;
  /** Плашка оплаченной строки: она уходит ниже открытых карточек. */
  rowPaid: string;
  /** Заголовок, дата и сумма внутри оплаченной строки. */
  rowDone: string;
  /** Круглый чекбокс оплаты: край в покое, заполненное ядро и его чернила. */
  checkBorder: string;
  checkFill: string;
  checkInk: string;
  /** Кольцо доли оплаченного: трек, дуга прогресса и подпись процента. */
  ringTrack: string;
  ringArc: string;
  ringInk: string;
  /** Точечная сетка календаря и пустой ленты. */
  dotGrid: string;
  dotAccent: string;
  /** Плашки шапки и виджетов 40×40. */
  plate: string;
  plateBorder: string;
  plateIcon: string;
  /** Хром модалок: матовый шит, поля ввода и основное действие. */
  sheet: string;
  input: string;
  inputBorder: string;
  primary: string;
  primaryInk: string;
  /** Вкладки ленты: инвертированная активная таблетка и тихие неактивные. */
  tabActive: string;
  tabActiveInk: string;
  tabIdle: string;
  tabIdleInk: string;
  /** Свой переключатель: трек вкл/выкл и цвета ручки в обоих состояниях. */
  switchOn: string;
  switchOff: string;
  switchThumbOn: string;
  switchThumbOff: string;
}

interface PaletteSpec {
  id: ThemeId;
  name: string;
  group: ThemeMeta['group'];
  /** Ахроматичные темы держат предупреждение/опасность в сером, а не в цвете. */
  achromatic?: boolean;
  /** Серый хром монохромных вариантов для каждой темы. */
  mono?: MonoSpec;
  /** Полупрозрачные темы: контролы и шиты читаются как матовые стёкла (#44). */
  glass?: boolean;
  /** Переопределения для единообразных тактильных контролов четырёх непрозрачных тем. */
  controlFill?: string;
  controlEdge?: string;
  /** Необязательный матовый хром и вторичные сигналы для редакционных палитр. */
  borderSubtle?: string;
  chipBorder?: string;
  /** Необязательное переопределение более тёплого затемнения; иначе берётся значение режима. */
  overlay?: string;
  /** Переопределения активного чипа для палитр, которые избегают приподнятой акцентной плашки. */
  chipActiveSurface?: string;
  chipActiveBorder?: string;
  chipActiveText?: string;
  headerIcon?: string;
  warning?: string;
  sparkle?: string;
  /** Чернила маленькой звезды логотипа; по умолчанию серый вторичного текста. */
  sparkleSoft?: string;
  previewAccent?: string;
  /** Переопределения для превью-свотча: плашка и точка оплаченного на карточке. */
  previewSurface?: string;
  previewPaid?: string;
  /** Левая полоса открытой строки платежа; в BWR она чисто белая. */
  rowAccent?: string;
  /** Яркое ядро этой полосы в фирменной палитре; в остальных — те же чернила. */
  rowAccentBright?: string;
  /** Глубокие чернила под двухслойным ореолом фирменной полосы. */
  rowAccentDeep?: string;
  /** Яркое ядро маркера поступления денег; по умолчанию акцент. */
  incomeAccentBright?: string;
  /** Глубокие чернила под ореолом этого маркера. */
  incomeAccentDeep?: string;
  /** Левая полоса оплаченной строки, где белый перекричал бы приглушённую плашку. */
  rowSettledAccent?: string;
  /** Переопределения плашки просрочки: монохрому нужен контраст, а не красный. */
  overdueSurface?: string;
  overdueBorder?: string;
  /** Чернила полосы просрочки, когда сама плашка остаётся тихой. */
  overdueAccent?: string;
  /** Яркое ядро фирменной полосы просрочки; по умолчанию `overdueAccent`. */
  overdueAccentBright?: string;
  overdueText?: string;
  /** Компактный бейдж «Просрочено: N»; плашка сворачивания держит `overdueSurface`. */
  overdueBadgeSurface?: string;
  /** Переопределения инвертированного бейджа-счётчика просрочки. */
  badgeSurface?: string;
  badgeText?: string;
  /** Обводка чекбокса оплаты, когда теме нужен более мягкий край. */
  checkboxBorder?: string;
  /** Заливка чекбокса оплаты, когда он сам не является сигналом paid. */
  checkFill?: string;
  /** Чернила галочки; цветные темы по умолчанию берут чисто белый. */
  checkInk?: string;
  /** Плашки шапки и сводки 40×40, когда они отличаются от заливки карточки. */
  headerPlate?: string;
  headerPlateBorder?: string;
  /** Матовый верхний скос карточки: ловит свет, как грань камня. */
  cardTopHighlight?: string;
  /** Полоса доли оплаченного в карточке периода: трек и его заливка. */
  progressTrack?: string;
  progressFill?: string;
  /** Свой переключатель: трек в покое и цвет ручки каждого состояния. */
  switchTrackOff?: string;
  switchThumbOn?: string;
  switchThumbOff?: string;
  /** Семь фиксированных оттенков графиков категорий; моно-темы остаются ахроматичными. */
  chart?: readonly string[];
  background: string;
  backgroundElevated: string;
  /** Заливка карточки; стеклянные темы передают сюда полупрозрачный rgba. */
  surface: string;
  surfaceStrong: string;
  /** Тихая заливка клавиш калькулятора, пилюль и сгруппированных строк. */
  surfaceAlt: string;
  border: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textOnAccent: string;
  accent: string;
  paid: string;
  danger: string;
  sheetSurface: string;
  inputFill: string;
  /**
   * Вечернее стекло фирменной темы. Каждое значение падает обратно на токен,
   * который оно заменяет, так что восемь остальных палитр сохраняют свои
   * точные плашки: только `vesper` переопределяет заливку и разделитель.
   */
  sheetGlass?: string;
  sheetGlassBorder?: string;
  /** Поля внутри шита: инпуты, чипы, клавиши калькулятора. */
  wellFill?: string;
  wellEdge?: string;
  /** Поля на экранах Настройки / Аккаунт и трек сегмента авторизации. */
  fieldFill?: string;
  fieldEdge?: string;
  divider: string;
  grabber: string;
}

const SPECS: readonly PaletteSpec[] = [
  {
    /**
     * Vesper — фирменная палитра: глубокая сапфировая ночь, нарисованная векторной
     * сценой на фоне, полупрозрачное вечернее стекло для каждой карточки, одна
     * янтарно-золотая звёздочка с мягким ореолом и лунно-молочные чернила.
     * Будущие списания указывает сумеречно-индиговый маркер вместо золотого акцента.
     */
    id: 'vesper',
    name: 'Vesper',
    group: 'Тёмные',
    background: '#0C101D',
    backgroundElevated: '#0E1322',
    /**
     * Вечернее стекло: более плотная сумеречная плашка, чтобы звёзды и светящиеся
     * дуги оставались в ореоле вокруг карточек, а не просвечивали сквозь цифры и подписи.
     */
    surface: 'rgba(14, 19, 34, 0.66)',
    surfaceStrong: '#202B45',
    surfaceAlt: 'rgba(24, 33, 58, 0.56)',
    border: 'rgba(148, 175, 230, 0.14)',
    borderStrong: 'rgba(148, 175, 230, 0.16)',
    borderSubtle: 'rgba(148, 175, 230, 0.08)',
    headerIcon: '#F3F1ED',
    headerPlate: 'rgba(14, 19, 34, 0.66)',
    headerPlateBorder: 'rgba(148, 175, 230, 0.14)',
    textPrimary: '#F3F1ED',
    /**
     * Серебристые подписи и служебные строки: достаточно яркие, чтобы держаться
     * на полупрозрачных карточках и полосе заката позади них.
     */
    textSecondary: '#C2CADB',
    textMuted: '#98A4BE',
    textOnAccent: '#111625',
    accent: '#D4984A',
    /** Сигнал оплаченного в вечерней палитре: спокойный бирюзово-лунный оттенок. */
    paid: '#5BB5A2',
    /**
     * Оттенки графиков сумерек: янтарное золото, сумеречный индиго, изумрудная мята,
     * коралловый закат, небесно-голубой, аметист и тёплый янтарь — чистые и светящиеся.
     */
    chart: ['#E5A95C', '#8B98D8', '#4BB596', '#E06658', '#60A5FA', '#C084FC', '#FBBF24'],
    warning: '#D4984A',
    sparkle: '#D4984A',
    /** Маленькая звезда логотипа горит сумеречным индиго вечернего неба. */
    sparkleSoft: '#8B98D8',
    previewAccent: '#D4984A',
    /** Свотч держит непрозрачный тон карточки, а не экранную стеклянную заливку. */
    previewSurface: '#182034',
    /** Превью-пара: золотой акцент и сумеречно-индиговый маркер. */
    previewPaid: '#8B98D8',
    /** Будущие списания указывает индиго, оплаченные — лунная бирюза. */
    rowAccent: '#8B98D8',
    /** Сама полоса горит ярче маркера, как будто светится изнутри. */
    rowAccentBright: '#A5B4FC',
    rowAccentDeep: '#818CF8',
    /** Золотое ядро поступления поверх янтарного ореола. */
    incomeAccentBright: '#FCD34D',
    incomeAccentDeep: '#F59E0B',
    rowSettledAccent: '#5BB5A2',
    danger: '#E05263',
    /** Вечерний багровый — сигнал долга: матовый, уравновешенный, никогда не пастельный и не неоновый. */
    overdueSurface: 'rgba(224, 82, 99, 0.14)',
    overdueBorder: 'rgba(224, 82, 99, 0.34)',
    overdueBadgeSurface: 'rgba(224, 82, 99, 0.16)',
    overdueAccent: '#E05263',
    /** Полоса просрочки светится тем же вечерним багровым, но без неонового ядра. */
    overdueAccentBright: '#E05263',
    overdueText: '#E05263',
    checkboxBorder: '#647294',
    checkFill: '#D4984A',
    checkInk: '#111625',
    progressTrack: 'rgba(243, 241, 237, 0.10)',
    progressFill: '#D4984A',
    switchTrackOff: '#202B45',
    switchThumbOn: '#111625',
    switchThumbOff: '#9AA6C4',
    sheetSurface: '#13192B',
    /** Полупрозрачная заливка полей: инпуты на стеклянных карточках не превращаются в непрозрачные коробки. */
    inputFill: 'rgba(24, 33, 58, 0.52)',
    /** Вечернее стекло шитов: сумеречная панель вместо сплошной плашки. */
    sheetGlass: 'rgba(14, 20, 36, 0.64)',
    sheetGlassBorder: 'rgba(148, 175, 230, 0.18)',
    /** Поля внутри шитов и плашки Настроек. */
    wellFill: 'rgba(24, 33, 58, 0.52)',
    wellEdge: 'rgba(148, 175, 230, 0.16)',
    fieldFill: 'rgba(24, 33, 58, 0.52)',
    fieldEdge: 'rgba(148, 175, 230, 0.16)',
    divider: 'rgba(148, 175, 230, 0.08)',
    grabber: 'rgba(148, 175, 230, 0.24)',
  },
  {
    /**
     * Обсидиан: матовая графитовая страница с холодным ледяным акцентом,
     * скошенными краями карточек и тихим хромом приборной панели. Ледяная искра
     * возвращает акцент логотипа, а плашки шапки и поля остаются глубоко графитовыми.
     */
    id: 'dark-minimal',
    name: 'Обсидиан',
    group: 'Тёмные',
    headerPlate: '#111214',
    headerPlateBorder: '#3A3E45',
    cardTopHighlight: 'rgba(255, 255, 255, 0.10)',
    background: '#0B0C0E',
    backgroundElevated: '#111214',
    surface: '#141517',
    surfaceStrong: '#1C1E22',
    surfaceAlt: '#1A1C21',
    border: '#26282C',
    borderStrong: '#3A3E45',
    textPrimary: '#FFFFFF',
    textSecondary: '#A1A8B3',
    textMuted: '#6E7580',
    textOnAccent: '#062A3D',
    accent: '#38BDF8',
    /** Ледяная пара звёзд вордмарка: срез V и большая звезда. */
    sparkle: '#38BDF8',
    /** Маленькая искра логотипа: более светлый морозный синий на обсидиановой странице. */
    sparkleSoft: '#7DD3FC',
    paid: '#34D399',
    danger: '#F87171',
    /**
     * Оттенки графиков: янтарное золото, сумеречный индиго, изумрудная мята,
     * коралловый закат, небесно-голубой, аметист и тёплый янтарь.
     */
    chart: ['#E5A95C', '#8B98D8', '#4BB596', '#E06658', '#60A5FA', '#C084FC', '#FBBF24'],
    sheetSurface: '#121316',
    inputFill: '#1A1C21',
    /** Утопленные поля, чипы и инпуты приборной панели. */
    wellFill: '#1B1E24',
    wellEdge: '#313540',
    fieldFill: '#1B1E24',
    fieldEdge: '#313540',
    /** Активный чип: холодная графитовая заливка, акцентный разделитель и ледяная подпись. */
    chipActiveSurface: 'rgba(56, 189, 248, 0.12)',
    chipActiveBorder: '#38BDF8',
    chipActiveText: '#7DD3FC',
    divider: '#22252B',
    grabber: '#3A3D42',
  },
  {
    /**
     * Ночное стекло: чистое окно в ночной город — глубокое нейтрально-ночное
     * небо, тихие силуэты по нижнему краю, чистые полупрозрачные плашки и
     * сдержанный сланцево-сапфировый акцент. Тёплый звёздный свет и спокойные
     * сигналы нефрита/коралла держат запись читаемой без неона.
     */
    id: 'dark-glass',
    name: 'Ночь',
    group: 'Тёмные',
    glass: true,
    controlFill: 'rgba(255, 255, 255, 0.06)',
    controlEdge: 'rgba(255, 255, 255, 0.12)',
    background: '#04060B',
    backgroundElevated: '#080C15',
    surface: 'rgba(11, 15, 22, 0.48)',
    surfaceStrong: 'rgba(19, 23, 32, 0.62)',
    surfaceAlt: 'rgba(255, 255, 255, 0.06)',
    border: 'rgba(198, 212, 236, 0.14)',
    borderSubtle: 'rgba(198, 212, 236, 0.10)',
    borderStrong: 'rgba(198, 212, 236, 0.24)',
    textPrimary: '#EEF1F8',
    textSecondary: '#A7B1C5',
    textMuted: '#748096',
    textOnAccent: '#0A0D16',
    accent: '#8B9BD1',
    /** Пара тёплого звёздного света ночного неба. */
    sparkle: '#F0D29A',
    sparkleSoft: '#C9A56B',
    /** Сланцево-сапфировая полоса и её лунно-серебряное ядро для маркера ленты. */
    rowAccent: '#8B9BD1',
    rowAccentBright: '#B6C5E8',
    rowAccentDeep: '#5A699C',
    /** Спокойные сигналы нефрита и коралла: читаются на стекле, никогда не неон. */
    paid: '#46A68C',
    danger: '#D56A72',
    /**
     * Оттенки графиков: тёплый янтарь, сланцевый сапфир, нефрит, коралл,
     * стальной синий, приглушённая лаванда и пыльная роза.
     */
    chart: ['#D8A763', '#8B9BD1', '#58B09B', '#D56A72', '#6E9FC9', '#A78BC3', '#C58EA6'],
    /** Полоса доли оплаченного: прохладный стеклянный трек с сланцево-сапфировой заливкой. */
    progressTrack: 'rgba(198, 212, 236, 0.12)',
    progressFill: '#8B9BD1',
    sheetSurface: 'rgba(9, 12, 20, 0.78)',
    inputFill: 'rgba(255, 255, 255, 0.06)',
    divider: 'rgba(255, 255, 255, 0.09)',
    grabber: 'rgba(255, 255, 255, 0.20)',
  },
  {
    id: 'dark-mono',
    name: 'B&W',
    group: 'Тёмные',
    achromatic: true,
    /**
     * Bento / виджетный UI на глубокой угольно-фиолетовой странице: матовые
     * графитовые карточки, одна ровная плашка на строку платежа и белые разделители
     * 8 % вместо жёстких контуров. Каждое значение — тёплый серый, чтобы ни один
     * оттенок не просочился.
     */
    mono: {
      rowLeft: '#26252B',
      rowRight: '#26252B',
      rowBorder: 'rgba(255, 255, 255, 0.08)',
      rowDivider: 'rgba(255, 255, 255, 0.08)',
      rowPaid: '#17161C',
      rowDone: '#7A7982',
      checkBorder: '#5E5D66',
      checkFill: '#DCDCE0',
      checkInk: '#0E0D12',
      ringTrack: '#3A3940',
      ringArc: '#D4D4DA',
      ringInk: '#E4E4E8',
      dotGrid: '#3A3940',
      dotAccent: '#D4D4DA',
      plate: '#26252B',
      plateBorder: 'rgba(255, 255, 255, 0.08)',
      plateIcon: '#E4E4E8',
      sheet: '#1B1A20',
      input: '#1D1C22',
      inputBorder: 'rgba(255, 255, 255, 0.08)',
      primary: '#DCDCE0',
      primaryInk: '#0E0D12',
      tabActive: '#DCDCE0',
      tabActiveInk: '#0E0D12',
      tabIdle: '#26252B',
      tabIdleInk: '#8E8D94',
      switchOn: '#D4D4DA',
      switchOff: '#3A3940',
      switchThumbOn: '#0E0D12',
      switchThumbOff: '#A1A1AA',
    },
    overdueSurface: '#35333E',
    overdueBorder: 'rgba(255, 255, 255, 0.08)',
    /** Мягкий сланцевый чип: чистый белый выглядел бы кричащим пятном на графитовой строке. */
    badgeSurface: '#C8C8CE',
    badgeText: '#0E0D12',
    background: '#0E0D12',
    backgroundElevated: '#18171D',
    surface: '#26252B',
    surfaceStrong: '#26252B',
    /** Инпуты и поля сидят на ступеньку ниже карточек. */
    surfaceAlt: '#1D1C22',
    border: 'rgba(255, 255, 255, 0.08)',
    borderStrong: '#3A3940',
    textPrimary: '#E4E4E8',
    textSecondary: '#8E8D94',
    textMuted: '#8E8D94',
    textOnAccent: '#0E0D12',
    accent: '#DCDCE0',
    paid: '#8E8D94',
    danger: '#E4E4E8',
    /** Оттенки графиков: семь серых ступеней, без всякого оттенка. */
    chart: ['#E8E8E8', '#8E8E8E', '#B4B4B4', '#6E6E6E', '#DCDCDC', '#A3A3A3', '#555555'],
    sheetSurface: '#1B1A20',
    inputFill: '#26252B',
    divider: 'rgba(255, 255, 255, 0.08)',
    grabber: '#3A3940',
  },
  {
    /**
     * BWR — чёрный / белый / красный: OLED-страница чисто чёрного, матовые
     * графитовые плашки и один фирменный красный. Плоский хром моно-вариантов
     * берётся дословно — меняются только оттенки: красный отмечает прогресс,
     * переключатели и долги, а матовое серебро остаётся чернилами оплаченных
     * строк и инверсных кнопок.
     */
    id: 'bwr',
    name: 'BWR',
    group: 'Тёмные',
    mono: {
      rowLeft: '#161616',
      rowRight: '#161616',
      rowBorder: '#2A2A2A',
      rowDivider: 'rgba(255, 255, 255, 0.10)',
      rowPaid: '#111111',
      rowDone: '#6E6E6E',
      /** Будущая галочка: графитовый контур; оплаченная — матовая серебряная плитка. */
      checkBorder: '#525252',
      checkFill: '#E4E4E8',
      checkInk: '#000000',
      /** Точечная сетка прогресса и полоса доли оплаченного. */
      ringTrack: '#2A2A2A',
      ringArc: '#C42B33',
      ringInk: '#E4E4E8',
      dotGrid: '#2A2A2A',
      dotAccent: '#C42B33',
      plate: '#1C1C1C',
      plateBorder: '#2C2C2C',
      plateIcon: '#E4E4E8',
      sheet: '#111111',
      input: '#1C1C1C',
      inputBorder: '#2A2A2A',
      primary: '#E4E4E8',
      primaryInk: '#000000',
      tabActive: '#E4E4E8',
      tabActiveInk: '#000000',
      tabIdle: '#222222',
      /** Чернила неактивной вкладки у контурных переключателей: спокойный средний серый. */
      tabIdleInk: '#8E8E8E',
      switchOn: '#C42B33',
      switchOff: '#262626',
      switchThumbOn: '#E4E4E8',
      switchThumbOff: '#9E9E9E',
    },
    /** Открытые строки держат матово-серебряный индикатор; красный зарезервирован за долгом. */
    rowAccent: '#E4E4E8',
    /** Оплаченные строки отступают: белая полоса перекричала бы их серые чернила. */
    rowSettledAccent: '#6E6E6E',
    /** Просроченная трата: тихая карминовая заливка вместо резкого сигнального красного. */
    overdueSurface: 'rgba(196, 43, 51, 0.10)',
    overdueBorder: 'rgba(196, 43, 51, 0.28)',
    overdueAccent: '#C42B33',
    overdueText: '#C42B33',
    /** Счётчик просрочки: сплошной фирменный красный с белыми чернилами. */
    badgeSurface: '#C42B33',
    badgeText: '#FFFFFF',
    checkboxBorder: '#525252',
    headerIcon: '#E4E4E8',
    warning: '#C42B33',
    sparkle: '#C42B33',
    /** Обе звезды логотипа горят фирменным красным, никогда серым фолбэком. */
    sparkleSoft: '#C42B33',
    previewAccent: '#C42B33',
    previewSurface: '#191919',
    /** Превью-пара: точка прогресса фирменного красного и матовая точка оплаченного. */
    previewPaid: '#E4E4E8',
    borderSubtle: 'rgba(255, 255, 255, 0.10)',
    background: '#000000',
    backgroundElevated: '#0A0A0A',
    surface: '#161616',
    surfaceStrong: '#1C1C1C',
    surfaceAlt: '#222222',
    border: '#2A2A2A',
    borderStrong: '#2C2C2C',
    textPrimary: '#E4E4E8',
    textSecondary: '#9E9E9E',
    textMuted: '#5E5E5E',
    textOnAccent: '#FFFFFF',
    accent: '#C42B33',
    paid: '#E4E4E8',
    danger: '#C42B33',
    /** Оттенки графиков: фирменный красный, почти белая бумага и графитовые ступени. */
    chart: ['#C42B33', '#E4E4E4', '#8C8C8C', '#D46A70', '#B8B8B8', '#F4F4F4', '#5A5A5A'],
    sheetSurface: '#111111',
    inputFill: '#1C1C1C',
    divider: 'rgba(255, 255, 255, 0.10)',
    grabber: '#2A2A2A',
  },
  {
    /**
     * Крафтовый блокнот: тёплая крафтовая бумага (#DAC3A1) с тёмными сепийными
     * чернилами (#2A1C12), чёткими контурами 1.5 px и пастельными канцелярскими
     * акцентами — небесно-голубой для будущих трат, мятный для оплаченных денег,
     * сливочный, персиковый, пыльная роза и сирень для категорий и долгов.
     */
    id: 'light-minimal',
    name: 'Тёплая бумага',
    group: 'Светлые',
    background: '#DAC3A1',
    backgroundElevated: '#E9D8BC',
    surface: '#F0E1C6',
    surfaceStrong: '#E4D0AF',
    surfaceAlt: 'rgba(42, 28, 18, 0.08)',
    border: '#2A1C12',
    borderStrong: '#2A1C12',
    borderSubtle: 'rgba(42, 28, 18, 0.20)',
    /** Тёмные сепийные чернила крафтовой страницы. */
    textPrimary: '#2A1C12',
    /** Тёплые сепийные спутники, выведенные из чернил, читаемые на крафте. */
    textSecondary: '#4A3524',
    textMuted: '#5A3F27',
    textOnAccent: '#2A1C12',
    /** Пастельный небесно-голубой отмечает будущие траты и основные контролы. */
    accent: '#9CCBF5',
    /** Пастельная мята отмечает оплаченные деньги и поступления. */
    paid: '#A6E3C4',
    /** Глубокая терракота отмечает долги и расходы на крафте. */
    danger: '#8E3B25',
    /** Пастельные канцелярские оттенки: небо, мята, сливочный, персик, роза, сирень, аква. */
    chart: ['#9CCBF5', '#A6E3C4', '#F2CE8B', '#E8A18C', '#D9A7C7', '#C9B8E6', '#8FD4CB'],
    warning: '#7A4A12',
    /** Пара звёзд с сургучной печатью блокнота: терракотовая печать и сепийная искра. */
    sparkle: '#8E3B25',
    sparkleSoft: '#5A3F27',
    previewAccent: '#9CCBF5',
    previewSurface: '#F0E1C6',
    previewPaid: '#A6E3C4',
    /** Маркеры строк: пастельное небо для открытых трат, мята для оплаченных. */
    rowAccent: '#9CCBF5',
    rowAccentBright: '#9CCBF5',
    rowAccentDeep: '#2A1C12',
    incomeAccentBright: '#A6E3C4',
    incomeAccentDeep: '#2A1C12',
    rowSettledAccent: '#A6E3C4',
    /** Просроченные строки: пыльно-терракотовая карточка с общим контуром чернил. */
    overdueSurface: '#E7B3A1',
    overdueBorder: '#2A1C12',
    overdueBadgeSurface: '#E7B3A1',
    badgeSurface: '#E7B3A1',
    badgeText: '#2A1C12',
    overdueAccent: '#8E3B25',
    overdueText: '#7E2F1E',
    checkboxBorder: '#2A1C12',
    checkFill: '#A6E3C4',
    checkInk: '#2A1C12',
    /** Активные чипы носят пастельно-небесную плашку, чернильный разделитель и чернильную подпись. */
    chipActiveSurface: 'rgba(156, 203, 245, 0.70)',
    chipActiveBorder: '#2A1C12',
    chipActiveText: '#2A1C12',
    /** Доля оплаченного за период: мятная заливка поверх тихого трека с чернильной заливкой. */
    progressTrack: 'rgba(42, 28, 18, 0.16)',
    progressFill: '#A6E3C4',
    switchTrackOff: 'rgba(42, 28, 18, 0.18)',
    switchThumbOn: '#2A1C12',
    switchThumbOff: '#F0E1C6',
    sheetSurface: '#F0E1C6',
    inputFill: '#E4D0AF',
    wellFill: '#E4D0AF',
    wellEdge: '#2A1C12',
    fieldFill: '#E4D0AF',
    fieldEdge: '#2A1C12',
    overlay: 'rgba(42, 28, 18, 0.56)',
    /** Линии-разделители, проведённые сепийными чернилами: видны на крафте, но не тяжёлые. */
    divider: 'rgba(42, 28, 18, 0.28)',
    grabber: 'rgba(42, 28, 18, 0.45)',
  },
  {
    id: 'light-glass',
    name: 'Морозное стекло',
    group: 'Светлые',
    glass: true,
    controlFill: 'rgba(255, 255, 255, 0.62)',
    controlEdge: 'rgba(255, 255, 255, 0.85)',
    background: '#E8EEF5',
    backgroundElevated: '#FFFFFF',
    surface: 'rgba(255, 255, 255, 0.48)',
    surfaceStrong: 'rgba(255, 255, 255, 0.72)',
    surfaceAlt: 'rgba(255, 255, 255, 0.62)',
    border: 'rgba(255, 255, 255, 0.9)',
    borderStrong: 'rgba(148, 163, 184, 0.45)',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#7A8798',
    textOnAccent: '#FFFFFF',
    accent: '#4F46E5',
    paid: '#0D9488',
    danger: '#DC2626',
    /** Оттенки графиков: индиго, бирюза, янтарь, роза, пурпур, синий, олива. */
    chart: ['#4F46E5', '#0D9488', '#D97706', '#E11D48', '#9333EA', '#2563EB', '#65A30D'],
    sheetSurface: 'rgba(248, 251, 255, 0.78)',
    inputFill: 'rgba(255, 255, 255, 0.72)',
    divider: 'rgba(15, 23, 42, 0.08)',
    grabber: 'rgba(15, 23, 42, 0.18)',
  },
  {
    id: 'light-mono',
    name: 'Швейцарский монохром',
    group: 'Светлые',
    achromatic: true,
    /**
     * Швейцарская редакционная: чернила по бумаге. Та же серо-только дисциплина,
     * что у OLED-темы, но акцент — чёрный, разделители чёткие, а плашки читаются
     * как напечатанный гроссбух, а не светящийся виджет.
     */
    mono: {
      rowLeft: '#FFFFFF',
      rowRight: '#F4F4F5',
      rowBorder: '#D4D4D8',
      rowDivider: '#E4E4E7',
      rowPaid: '#F4F4F5',
      rowDone: '#71717A',
      checkBorder: '#A1A1AA',
      checkFill: '#18181B',
      checkInk: '#FAFAFA',
      ringTrack: '#E4E4E7',
      ringArc: '#18181B',
      ringInk: '#09090B',
      dotGrid: '#D4D4D8',
      dotAccent: '#18181B',
      plate: '#FFFFFF',
      plateBorder: '#D4D4D8',
      plateIcon: '#09090B',
      sheet: '#FFFFFF',
      input: '#F4F4F5',
      inputBorder: '#D4D4D8',
      primary: '#18181B',
      primaryInk: '#FAFAFA',
      tabActive: '#18181B',
      tabActiveInk: '#FAFAFA',
      tabIdle: '#F4F4F5',
      tabIdleInk: '#52525B',
      switchOn: '#18181B',
      switchOff: '#D4D4D8',
      switchThumbOn: '#FFFFFF',
      switchThumbOff: '#FFFFFF',
    },
    overdueSurface: '#FFFFFF',
    overdueBorder: '#18181B',
    badgeSurface: '#18181B',
    badgeText: '#FAFAFA',
    background: '#FAFAFA',
    backgroundElevated: '#FFFFFF',
    surface: '#FFFFFF',
    surfaceStrong: '#F4F4F5',
    surfaceAlt: '#F4F4F5',
    border: '#D4D4D8',
    borderStrong: '#18181B',
    textPrimary: '#09090B',
    textSecondary: '#52525B',
    textMuted: '#8A8A93',
    textOnAccent: '#FAFAFA',
    accent: '#18181B',
    paid: '#71717A',
    danger: '#3F3F46',
    /** Оттенки графиков: семь графитовых ступеней швейцарского гроссбуха. */
    chart: ['#181818', '#525252', '#A1A1A1', '#3F3F3F', '#717171', '#D4D4D4', '#272727'],
    sheetSurface: '#FFFFFF',
    inputFill: '#F4F4F5',
    divider: '#E4E4E7',
    grabber: 'rgba(9, 9, 11, 0.20)',
  },
  {
    /**
     * Веленевая: тёплая бумага, чистые белые плашки и сдержанные сигналы
     * сосны/терракоты. Строки разделены тонкими линиями, ничего не парит на
     * тяжёлой тени, а просроченная трата держит графитовый бейдж вместо кислотно-красной заливки.
     */
    id: 'vellum',
    name: 'Vellum',
    group: 'Светлые',
    background: '#F6F4EF',
    backgroundElevated: '#FCFBF8',
    surface: '#FFFFFF',
    surfaceStrong: '#FCFBF8',
    surfaceAlt: '#EFECE4',
    border: '#E4DFD4',
    borderStrong: '#E4DFD4',
    borderSubtle: 'rgba(31, 33, 36, 0.08)',
    chipBorder: '#E4DFD4',
    headerIcon: '#1C1E21',
    textPrimary: '#1C1E21',
    textSecondary: '#6A6762',
    textMuted: '#9B968E',
    textOnAccent: '#FFFFFF',
    accent: '#3C7462',
    paid: '#3C7462',
    /** Оттенки графиков бумаги: сосна, охра, сланцево-синий, глина, пыль. */
    chart: ['#3C7462', '#8A6D3B', '#5B7C99', '#B85C43', '#6B6B8A', '#7A8B53', '#9A7B8F'],
    warning: '#C88A2B',
    /** Пара звёзд вордмарка повторяет сосновый акцент вместо случайного янтаря. */
    sparkle: '#3C7462',
    sparkleSoft: '#5E8C7B',
    previewAccent: '#C88A2B',
    /**
     * Расходы и долги: чистая приглушённая терракотовая глина вместо мутного
     * бордо. Держит 4.6:1 на креме и 5.1:1 на белых карточках.
     */
    danger: '#B0523A',
    overdueSurface: '#FFFFFF',
    overdueBorder: '#9B968E',
    /** Просроченные строки отмечают левую полосу той же терракотой, что и сигнал расходов. */
    overdueAccent: '#B0523A',
    overdueText: '#1C1E21',
    badgeSurface: '#E4E3D7',
    badgeText: '#1C1E21',
    /** Доля оплаченного за период: сосновая заливка поверх тёплого бумажного трека. */
    progressTrack: '#E9E4DA',
    progressFill: '#3C7462',
    checkboxBorder: '#6A6762',
    sheetSurface: '#FFFFFF',
    inputFill: '#EFECE4',
    divider: 'rgba(31, 33, 36, 0.08)',
    grabber: '#E4DFD4',
    /** Тёплое оливково-угольное затемнение: вписывает шиты в кремовую бумагу. */
    overlay: 'rgba(42, 40, 31, 0.56)',
  },
] as const;

function channels(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((char) => char + char)
          .join('')
      : clean;
  return [
    Number.parseInt(full.slice(0, 2), 16),
    Number.parseInt(full.slice(2, 4), 16),
    Number.parseInt(full.slice(4, 6), 16),
  ];
}

/** `rgba()` из hex-цвета, чтобы мягкие плашки следовали акценту каждой темы. */
export function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = channels(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Смешивает с белым; нужно для более ярких подписей и стопов градиентов. */
export function lighten(hex: string, amount: number): string {
  const [r, g, b] = channels(hex);
  const mix = (value: number) => Math.round(value + (255 - value) * amount);
  return `#${[mix(r), mix(g), mix(b)]
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')}`;
}

/** Быстрый способ посчитать относительную яркость — выбирает чёрные или белые чернила на плашке. */
function isLight(hex: string): boolean {
  const [r, g, b] = channels(hex);
  return (r * 0.299 + g * 0.587 + b * 0.114) / 255 > 0.55;
}

/** Чернила, остающиеся читаемыми на сплошном цвете (галочки чекбоксов, текст бейджей). */
export function readableOn(hex: string): string {
  return isLight(hex) ? '#0A0A0A' : '#FFFFFF';
}

/** Одно мягкое световое пятно стеклянного фона (#44). */
export interface BackdropOrb {
  /** Цвет ядра пятна. */
  color: string;
  /** Широкий ореол, растворяющийся в основе. */
  glow: string;
  /** Пиковая непрозрачность ядра. */
  opacity: number;
  /** Центр и радиусы как доли экрана (0…1). */
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

/** Один цветовой стоп линейного градиента ленты (offset `0…1`). */
export interface BackdropRibbonStop {
  offset: number;
  color: string;
  opacity: number;
}

/** Волосяная линия света, проведённая вдоль одного края ленты. */
export interface BackdropRibbonContour {
  d: string;
  color: string;
  width: number;
  opacity: number;
}

/**
 * Широкая векторная лента, нарисованная позади верхней части ленты. У лент
 * свой холст 390 × 844, чтобы S-образный изгиб сохранял пропорции на любом
 * экране, а не сплющивался вместе с орбами в квадрат 0…100.
 */
export interface BackdropRibbon {
  /** Контур заливки в холсте ленты (390 × 844). */
  d: string;
  /** Градиент от заката к сапфиру вдоль ленты. */
  stops: readonly BackdropRibbonStop[];
  /** Пиковая непрозрачность заливки. */
  opacity: number;
  /** Тонкие световые линии по краям; рисуются вне непрозрачности заливки. */
  contours?: readonly BackdropRibbonContour[];
}

/**
 * Неоновая обработка декоративных дуг: каждая линия рисуется тремя
 * наложенными штрихами по градиенту авроры — широкое свечение, средний ореол
 * и одно яркое ядро, — чтобы дуги читались как свет, а не серые нити.
 */
export interface BackdropNeon {
  /** Широкое, едва заметное свечение (`strokeWidth: 14`). */
  halo: readonly [string, string, string];
  /** Средний ореол (`strokeWidth: 5`). */
  glow: readonly [string, string, string];
  /** Яркое ядро линии (`strokeWidth: 1.6`). */
  core: readonly [string, string, string];
  /** CSS-тень только для веба, рисуется вокруг всей группы дуг. */
  shadow: string;
}

/** Силуэт ночного города темы «ночное стекло» (#64). */
export interface BackdropNightCity {
  /** Дальний слой скайлайна: более бледный сине-сланцевый, самый мягкий контраст с небом. */
  skylineFar: string;
  /** Средний слой скайлайна между дальней дымкой и передним планом. */
  skylineMid: string;
  /** Передний слой скайлайна, привязанный к нижнему краю. */
  skylineNear: string;
  /** Редкие звёзды в верхнем небе. */
  star: string;
  /** Тёплые янтарные светящиеся окна на внешних боковых полях. */
  window: string;
  /** Более мягкий золотой оттенок окон у нескольких стёкол. */
  windowSoft: string;
  /** Прохладная дымка у горизонта, поднимающаяся от основания скайлайна. */
  horizonGlow: string;
}

/** Композиция, нарисованная под полупрозрачными плашками стеклянных и фирменной тем. */
export interface BackdropScene {
  base: string;
  orbs: readonly BackdropOrb[];
  /** Штрих тонких орбитальных дуг, рисуется с `opacity: 0.08`. */
  arc: string;
  /** Векторные ленты за контентом; у Vesper и стеклянных сцен пусто. */
  ribbons?: readonly BackdropRibbon[] | null;
  /** Неоновая стилизация дуг; `null` оставляет бледные волосяные окружности. */
  neon?: BackdropNeon | null;
  /** Композиция ночного города; есть только у сцены «ночное стекло». */
  nightCity?: BackdropNightCity | null;
}

const GLASS_SCENES: Partial<Record<ThemeId, BackdropScene>> = {
  /**
   * Vesper: сбалансированная композиция по углам — две концентрические неоновые
   * дуги вверху справа от контентной колонки, одна поднимается снизу слева, и
   * тонкие акценты-искры/точки в противоположных углах. Без размашистой ленты,
   * чтобы сцена оставалась предсказуемой на любом соотношении сторон. Список
   * платежей держит один шёпот индиго.
   */
  'vesper': {
    base: '#0C101D',
    arc: 'rgba(243, 241, 237, 0.4)',
    neon: {
      halo: ['#F59E0B', '#F43F5E', '#4F46E5'],
      glow: ['#F59E0B', '#F43F5E', '#4F46E5'],
      core: ['#FBBF24', '#FB7185', '#818CF8'],
      shadow: 'drop-shadow(0 0 8px rgba(245, 158, 11, 0.25))',
    },
    orbs: [
      // Один шёпот индиго, поднимающийся от нижнего края: отражение
      // неба, а не второй источник света над строками. Глубокий фиолетово-сапфировый, чтобы
      // под карточкой периода никогда не оказался электрический синий.
      { color: '#312E81', glow: '#1E1B4B', opacity: 0.14, cx: 0.5, cy: 1.02, rx: 0.95, ry: 0.34 },
    ],
    ribbons: [],
  },
  'dark-glass': {
    base: '#04060B',
    arc: 'rgba(255, 255, 255, 0.42)',
    orbs: [
      // Прохладное высокое свечение за карточкой периода: далёкий свет города на небе.
      { color: '#1D3554', glow: '#0F1E33', opacity: 0.20, cx: 0.82, cy: 0.14, rx: 0.64, ry: 0.50 },
      // Сланцево-синяя дымка под списком платежей.
      { color: '#183149', glow: '#0D2032', opacity: 0.15, cx: 0.14, cy: 0.54, rx: 0.60, ry: 0.44 },
      // Тихий отсвет скайлайна вдоль нижнего края.
      { color: '#1B2945', glow: '#111A31', opacity: 0.12, cx: 0.55, cy: 1.0, rx: 0.72, ry: 0.38 },
    ],
    nightCity: {
      skylineFar: '#0F1B2D',
      skylineMid: '#09111F',
      skylineNear: '#03060C',
      star: '#DCE5F3',
      window: '#E9C17E',
      windowSoft: '#C99B5E',
      horizonGlow: '#22395C',
    },
  },
  'light-glass': {
    base: '#E8EEF5',
    arc: 'rgba(15, 23, 42, 0.5)',
    orbs: [
      { color: '#7DD3FC', glow: '#BAE6FD', opacity: 0.48, cx: 0.8, cy: 0.14, rx: 0.66, ry: 0.5 },
      { color: '#C4B5FD', glow: '#DDD6FE', opacity: 0.4, cx: 0.16, cy: 0.56, rx: 0.64, ry: 0.48 },
      { color: '#93C5FD', glow: '#BFDBFE', opacity: 0.34, cx: 0.56, cy: 0.98, rx: 0.72, ry: 0.42 },
    ],
  },
};

export function backdropSceneFor(id: ThemeId): BackdropScene | null {
  return GLASS_SCENES[id] ?? null;
}

function buildPalette(spec: PaletteSpec) {
  const isDark = spec.group === 'Тёмные';
  const { accent, paid, danger, textPrimary, textSecondary } = spec;
  const accentLift = lighten(accent, isDark ? 0.32 : 0);
  const mono = spec.mono;
  /** Компактный чип просрочки: красная заливка в цветных темах, инвертированная в моно. */
  const dangerBadgeSurface =
    spec.badgeSurface ?? (spec.achromatic ? textPrimary : withAlpha(danger, 0.14));
  const dangerBadgeText =
    spec.badgeText ??
    (spec.achromatic ? spec.background : isDark ? lighten(danger, 0.3) : danger);
  /** Мягкая красная плашка просроченной строки; компактный бейдж-счётчик может стоять особняком. */
  const overduePlate =
    spec.overdueSurface ??
    (spec.achromatic
      ? withAlpha(textPrimary, isDark ? 0.16 : 0.07)
      : withAlpha(danger, isDark ? 0.1 : 0.08));
  /** Чернила маркера просроченной строки; фирменная полоса делает их ещё на ступень ярче. */
  const overdueMark = spec.overdueAccent ?? (spec.achromatic ? textPrimary : danger);

  return {
    /** Фон приложения, самый тёмный слой. */
    background: spec.background,
    backgroundElevated: spec.backgroundElevated,

    /** Канонические имена поверхностей/границ, которые используют новые компоненты. */
    surface: spec.surface,
    surfaceAlt: spec.surfaceAlt,
    border: spec.border,
    borderStrong: spec.borderStrong,
    /** Разделитель под открытыми инпутами героя в формах (#45). */
    borderSubtle: spec.borderSubtle ?? withAlpha(textPrimary, isDark ? 0.16 : 0.12),

    /** Единая тактильная заливка инпутов, чипов и клавиш калькулятора. */
    controlFill: spec.controlFill ?? spec.inputFill,
    controlEdge: spec.controlEdge ?? spec.border,

    /** Поверхность карточки: матовый графит или полупрозрачное стекло. */
    glass: spec.surface,
    glassStrong: spec.surfaceStrong,
    glassBorder: spec.border,
    glassBorderStrong: spec.borderStrong,
    /** Чернила ленты списка на её поверхности. */
    textPrimary,
    textSecondary,
    textMuted: spec.textMuted,
    textOnAccent: spec.textOnAccent,
    headerIcon: spec.headerIcon ?? mono?.plateIcon ?? textSecondary,

    accent,
    /** Полоса-индикатор открытой строки платежа (в BWR остаётся белой). */
    rowAccent: spec.rowAccent ?? accent,
    /** Фирменная полоса: более яркое ядро поверх глубоких чернил ореола. */
    rowAccentBright: spec.rowAccentBright ?? spec.rowAccent ?? accent,
    rowAccentDeep: spec.rowAccentDeep ?? spec.rowAccent ?? accent,
    /** Маркер поступления: фирменная тема сочетает золотое ядро с янтарным ореолом. */
    incomeAccentBright: spec.incomeAccentBright ?? accent,
    incomeAccentDeep: spec.incomeAccentDeep ?? spec.incomeAccentBright ?? accent,
    /** Полоса-индикатор оплаченной строки; по умолчанию сигнал paid. */
    rowSettledAccent: spec.rowSettledAccent ?? paid,
    accentStrong: isDark ? textSecondary : accent,
    accentSoft: withAlpha(accent, isDark ? 0.14 : 0.1),
    accentBorder: withAlpha(accent, 0.34),
    /** Заливка активной полосы периода в календаре. */
    glassBand: withAlpha(accent, isDark ? 0.14 : 0.1),

    /** Мелкие и частые акцентные метки: заливка прогресса, переключатель, заливка галочки. */
    accentIndicator: accent,
    violet: textSecondary,
    sky: accent,
    /** Надстрочная искра вордмарка. */
    sparkle: spec.sparkle ?? (isDark ? lighten(textPrimary, 0) : accent),
    sparkleSoft: spec.sparkleSoft ?? textSecondary,

    positive: paid,
    /** Зарезервированный сигнал «оплачено» (#1): дни календаря, галочки, закрытые периоды. */
    paid,
    paidSoft: withAlpha(paid, 0.14),
    paidSurface: withAlpha(paid, isDark ? 0.12 : 0.1),
    paidBorder: withAlpha(paid, 0.32),
    pendingSurface: withAlpha(accent, isDark ? 0.1 : 0.07),
    pendingBorder: withAlpha(accent, 0.32),
    /** Коралловый сигнал итога «Всего» и отметок просроченных дней. */
    coral: danger,
    /** Яркий акцент открытых денег: заливка текущего дня, стрелка «Оплачено». */
    skyBright: accent,
    /** Читаемый вариант сигнала paid для мелкого текста и точек. */
    emerald: isDark ? lighten(paid, 0.22) : paid,
    warning: spec.warning ?? (spec.achromatic
      ? isDark
        ? '#B8B5B8'
        : '#3F3F46'
      : isDark
        ? '#D6B078'
        : '#B45309'),
    danger,
    dangerSoft: withAlpha(danger, 0.1),
    dangerBorder: spec.achromatic
      ? withAlpha(textPrimary, isDark ? 0.4 : 0.6)
      : withAlpha(danger, 0.32),
    /**
     * Плашка просрочки (#14). Цветные темы кладут мягкую красную заливку; две
     * монохромные уходят в ахроматику и держатся на контрасте, а не на красном.
     */
    overdueSurface: overduePlate,
    /** Та же плашка под каноническим именем (#43). */
    overdueBg: overduePlate,
    /** Компактный бейдж «Просрочено: N» по ширине контента, а не на всю ширину. */
    overdueBadgeSurface: spec.overdueBadgeSurface ?? overduePlate,
    overdueBorder: spec.overdueBorder ??
      (spec.achromatic
        ? withAlpha(textPrimary, isDark ? 0.55 : 0.32)
        : withAlpha(danger, 0.28)),
    overdueAccent: overdueMark,
    /** Фирменная полоса просроченной строки: яркое ядро поверх глубоких рубиновых чернил. */
    overdueAccentBright: spec.overdueAccentBright ?? overdueMark,
    overdueText:
      spec.overdueText ??
      (spec.achromatic ? textPrimary : isDark ? lighten(danger, 0.3) : danger),
    /** Компактный счётчик просрочки: красная заливка в цветных темах, инвертированный в моно. */
    dangerBadgeSurface,
    dangerBadgeText,

    /** Контролы форм: переключатели, чекбоксы и основные кнопки. */
    switchTrackOn: accent,
    switchTrackOff:
      spec.switchTrackOff ?? withAlpha(textPrimary, isDark ? 0.1 : 0.08),
    switchThumb: spec.achromatic ? readableOn(accent) : '#FFFFFF',
    /** Ручки для каждого состояния; цветные темы держат одну общую белую ручку. */
    switchThumbOn:
      spec.switchThumbOn ?? (spec.achromatic ? readableOn(accent) : '#FFFFFF'),
    switchThumbOff:
      spec.switchThumbOff ?? (spec.achromatic ? readableOn(accent) : '#FFFFFF'),
    checkboxBorder: spec.checkboxBorder ?? spec.borderStrong,
    checkboxChecked: spec.checkFill ?? paid,
    checkboxCheck: spec.checkInk ?? (spec.achromatic ? readableOn(paid) : '#FFFFFF'),
    /** Трек доли оплаченного в карточке периода (vesper: золото на лунно-белом треке). */
    progressTrack: spec.progressTrack ?? spec.divider,
    progressFill: spec.progressFill ?? accent,
    /** Диски шапки 40×40; матовые темы по умолчанию берут заливку карточки. */
    headerPlate: spec.headerPlate ?? spec.surface,
    headerPlateBorder: spec.headerPlateBorder ?? spec.border,
    /** Верхний скос матовых карточек; остальные темы берут обычный разделитель. */
    cardTopHighlight: spec.cardTopHighlight ?? spec.border,
    buttonPrimary: accent,
    buttonPrimaryText: spec.textOnAccent,
    buttonSecondarySurface: spec.surfaceAlt,
    buttonSecondaryBorder: spec.border,

    /** Чистое кольцо вокруг выбранного дня. */
    outline: textPrimary,
    /** Плавающая кнопка добавления: на ступеньку светлее карточек. */
    fabSurface: spec.surfaceStrong,
    fabBorder: spec.borderStrong,

    /** Компактные чипы: единицы расписания и прочие тихие переключатели. */
    chipSurface: spec.wellFill ?? spec.controlFill ?? spec.inputFill,
    /** Чёткий разделитель тихого чипа, в тон окружающим триггерам-полям. */
    chipBorder: spec.chipBorder ?? spec.wellEdge ?? spec.controlEdge ?? spec.border,
    chipText: textSecondary,
    /** Активный чип: акцентная плашка с ярким разделителем. */
    chipActiveSurface: spec.chipActiveSurface ?? withAlpha(accent, isDark ? 0.16 : 0.1),
    chipActiveBorder: spec.chipActiveBorder ?? accent,
    chipActiveText: spec.chipActiveText ?? accentLift,
    /** Плашки-иконки 40×40 рядом с заголовком периода. */
    controlSurface: spec.glass === true ? (spec.controlFill ?? spec.surfaceAlt) : spec.surfaceStrong,
    controlBorder: spec.glass === true ? (spec.controlEdge ?? spec.border) : spec.borderStrong,

    /**
     * Монохромный хром. Компоненты читают его только при `variant === 'mono'`,
     * так что цветные палитры держат безобидные фолбэки вместо ветвления в
     * сборщике палитры. Каждое значение по построению — серый.
     */
    monoRowLeft: mono?.rowLeft ?? spec.surfaceAlt,
    monoRowRight: mono?.rowRight ?? spec.surfaceAlt,
    monoRowBorder: mono?.rowBorder ?? spec.border,
    monoRowDivider: mono?.rowDivider ?? spec.divider,
    monoRowPaid: mono?.rowPaid ?? spec.surfaceAlt,
    monoRowDone: mono?.rowDone ?? spec.textMuted,
    monoCheckBorder: mono?.checkBorder ?? spec.borderStrong,
    monoCheckFill: mono?.checkFill ?? paid,
    monoCheckInk: mono?.checkInk ?? readableOn(paid),
    monoRingTrack: mono?.ringTrack ?? spec.divider,
    monoRingArc: mono?.ringArc ?? accent,
    monoRingInk: mono?.ringInk ?? accent,
    monoDotGrid: mono?.dotGrid ?? spec.divider,
    monoDotAccent: mono?.dotAccent ?? accent,
    monoPlate: mono?.plate ?? spec.surfaceStrong,
    monoPlateBorder: mono?.plateBorder ?? spec.border,
    monoPlateIcon: mono?.plateIcon ?? textPrimary,
    monoSheet: mono?.sheet ?? spec.sheetSurface,
    monoInput: mono?.input ?? spec.inputFill,
    monoInputBorder: mono?.inputBorder ?? spec.border,
    monoPrimary: mono?.primary ?? accent,
    monoPrimaryInk: mono?.primaryInk ?? spec.textOnAccent,
    monoTabActive: mono?.tabActive ?? accent,
    monoTabActiveInk: mono?.tabActiveInk ?? spec.textOnAccent,
    monoTabIdle: mono?.tabIdle ?? spec.surfaceAlt,
    monoTabIdleInk: mono?.tabIdleInk ?? textSecondary,
    /** Свой переключатель монохромных тем; цветные темы читают акцент. */
    monoSwitchOn: mono?.switchOn ?? accent,
    monoSwitchOff: mono?.switchOff ?? withAlpha(textPrimary, isDark ? 0.1 : 0.08),
    monoSwitchThumbOn: mono?.switchThumbOn ?? readableOn(accent),
    monoSwitchThumbOff: mono?.switchThumbOff ?? spec.textOnAccent,

    /** Нейтральный чёрный для теней приподнятости. */
    shadow: '#000000',
    /** Волосяные разделители. */
    divider: spec.divider,

    /**
     * Одно плотное затемнение под каждой модалкой, шитом и меню-поповером.
     * Выводится из режима, если тема не задаёт более тёплое переопределение, —
     * так ни одна палитра не откатится к слабому затемнению, сквозь которое
     * просвечивают точки ленты и текст.
     */
    overlay: spec.overlay ?? (isDark ? 'rgba(0, 0, 0, 0.72)' : 'rgba(15, 23, 42, 0.56)'),
    /** Непрозрачная поверхность шита (формы, редактор периода). */
    sheetSurface: spec.sheetSurface,
    /**
     * Стеклянная панель шитов. Падает обратно на плашку шита и её разделитель,
     * так что восемь остальных палитр сохраняют точный хром.
     */
    sheetGlass: spec.sheetGlass ?? spec.sheetSurface,
    sheetGlassBorder: spec.sheetGlassBorder ?? spec.borderStrong,
    /** Поля внутри шита: инпуты, чипы, клавиши калькулятора. */
    wellFill: spec.wellFill ?? spec.controlFill ?? spec.inputFill,
    wellEdge: spec.wellEdge ?? spec.controlEdge ?? spec.border,
    /** Поля экранов Настройки / Аккаунт и трек сегмента авторизации. */
    fieldFill: spec.fieldFill ?? spec.inputFill,
    fieldEdge: spec.fieldEdge ?? spec.border,
    /** Заливка текстовых инпутов и тихих кнопок. */
    inputFill: spec.inputFill,
    grabber: spec.grabber,
    trackFill: withAlpha(textPrimary, isDark ? 0.1 : 0.07),
  };
}

export type Colors = ReturnType<typeof buildPalette>;

export const THEME_META: readonly ThemeMeta[] = SPECS.map((spec) => ({
  id: spec.id,
  name: spec.name,
  group: spec.group,
  isDark: spec.group === 'Тёмные',
  preview: {
    background: spec.background,
    surface: spec.previewSurface ?? spec.surface,
    accent: spec.previewAccent ?? spec.accent,
    paid: spec.previewPaid ?? spec.paid,
  },
}));

export const THEME_IDS: readonly ThemeId[] = SPECS.map((spec) => spec.id);

const PALETTES = Object.fromEntries(
  SPECS.map((spec) => [spec.id, buildPalette(spec)]),
) as Record<ThemeId, Colors>;

export function paletteFor(id: ThemeId): Colors {
  return PALETTES[id];
}

/**
 * Фиксированные оттенки графиков категорий: имя категории хешируется в этот
 * список, так что одна категория держит один цвет на всех графиках экрана.
 * Монохромные палитры несут серые и свои фирменные чернила вместо радуги.
 */
const CHART_PALETTES = Object.fromEntries(
  SPECS.map((spec) => [
    spec.id,
    spec.chart ?? [
      spec.accent,
      spec.paid,
      spec.danger,
      spec.textSecondary,
      spec.textPrimary,
      spec.textMuted,
      spec.border,
    ],
  ]),
) as Record<ThemeId, readonly string[]>;

export function chartPaletteFor(id: ThemeId): readonly string[] {
  return CHART_PALETTES[id];
}

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && (THEME_IDS as readonly string[]).includes(value);
}

export type ColorToken = keyof Colors;
