/**
 * Vesper palettes (#36). Nine complete themes — five dark, four light —
 * built from one core spec so every component keeps reading the same token
 * names. `paid` stays the reserved "оплачено" cue (#1) in every palette.
 * `vesper` is the brand palette and the first-launch default.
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
  /** Swatch preview: page, card, pending accent, paid accent. */
  preview: { background: string; surface: string; accent: string; paid: string };
}

/**
 * Chrome of the flat themes. The two monochrome variants keep every value a
 * grey; the OLED bento goes white-on-graphite, the Swiss one ink-on-paper.
 * BWR reuses the same flat chrome with its own hues, so the red accent
 * replaces "graphite" plate #1C1C1C and white inverse #FFFFFF unify the theme.
 */
interface MonoSpec {
  /** Payment row: card fill and its seams (single plate on the OLED theme). */
  rowLeft: string;
  rowRight: string;
  rowBorder: string;
  rowDivider: string;
  /** Settled row plate: it sinks below the open cards. */
  rowPaid: string;
  /** Settled title, date and sum inside a paid row. */
  rowDone: string;
  /** Circular paid checkbox: idle edge, filled core and its ink. */
  checkBorder: string;
  checkFill: string;
  checkInk: string;
  /** Paid-share ring: track, progress arc and the percent ink. */
  ringTrack: string;
  ringArc: string;
  ringInk: string;
  /** Dot matrix of the calendar grid and the empty feed. */
  dotGrid: string;
  dotAccent: string;
  /** 40×40 header and widget plates. */
  plate: string;
  plateBorder: string;
  plateIcon: string;
  /** Modal chrome: matte sheet, input wells and the primary action. */
  sheet: string;
  input: string;
  inputBorder: string;
  primary: string;
  primaryInk: string;
  /** Feed tabs: inverted active pill and quiet idle pills. */
  tabActive: string;
  tabActiveInk: string;
  tabIdle: string;
  tabIdleInk: string;
  /** Custom switch: track on/off and the knob colours of both states. */
  switchOn: string;
  switchOff: string;
  switchThumbOn: string;
  switchThumbOff: string;
}

interface PaletteSpec {
  id: ThemeId;
  name: string;
  group: ThemeMeta['group'];
  /** Achromatic themes keep warning/danger in grey instead of a hue. */
  achromatic?: boolean;
  /** Per-theme grey chrome of the monochrome variants. */
  mono?: MonoSpec;
  /** Translucent themes: controls and sheets read as frosted panes (#44). */
  glass?: boolean;
  /** Overrides for the uniform tactile controls of the four opaque themes. */
  controlFill?: string;
  controlEdge?: string;
  /** Optional matte chrome and secondary cues for editorial palettes. */
  borderSubtle?: string;
  chipBorder?: string;
  /** Optional warmer scrim override; otherwise the mode default is used. */
  overlay?: string;
  /** Active chip overrides for palettes that avoid a lifted accent plate. */
  chipActiveSurface?: string;
  chipActiveBorder?: string;
  chipActiveText?: string;
  headerIcon?: string;
  warning?: string;
  sparkle?: string;
  /** Ink of the small logo star; falls back to the secondary text grey. */
  sparkleSoft?: string;
  previewAccent?: string;
  /** Preview swatch overrides: the plate and the settled dot of the card. */
  previewSurface?: string;
  previewPaid?: string;
  /** Left bar of an open payment row; BWR reads it as pure white. */
  rowAccent?: string;
  /** Bright core of that bar on the brand palette; the same ink elsewhere. */
  rowAccentBright?: string;
  /** Deep ink under the two-layer halo of the brand bar. */
  rowAccentDeep?: string;
  /** Bright core of the incoming-money marker; the accent by default. */
  incomeAccentBright?: string;
  /** Deep ink under the halo of that marker. */
  incomeAccentDeep?: string;
  /** Left bar of a settled row, where white would outshout the muted plate. */
  rowSettledAccent?: string;
  /** Overrides of the overdue plate: monochrome needs contrast, not red. */
  overdueSurface?: string;
  overdueBorder?: string;
  /** Ink of the overdue bar when the plate itself stays quiet. */
  overdueAccent?: string;
  /** Bright core of the brand overdue bar; falls back to `overdueAccent`. */
  overdueAccentBright?: string;
  overdueText?: string;
  /** Compact "Просрочено: N" badge; the fold plate keeps `overdueSurface`. */
  overdueBadgeSurface?: string;
  /** Overrides of the inverted overdue counter badge. */
  badgeSurface?: string;
  badgeText?: string;
  /** Ring of the paid checkbox when the theme needs a softer edge. */
  checkboxBorder?: string;
  /** Fill of the paid checkbox when it is not the paid cue itself. */
  checkFill?: string;
  /** Ink of the tick; the hued themes fall back to pure white. */
  checkInk?: string;
  /** 40×40 header and summary plates when they differ from the card fill. */
  headerPlate?: string;
  headerPlateBorder?: string;
  /** Matte top bevel of a card: catches light like a cut stone edge. */
  cardTopHighlight?: string;
  /** Paid-share bar of the period card: rail and its fill. */
  progressTrack?: string;
  progressFill?: string;
  /** Custom switch: resting track and the knob colour of each state. */
  switchTrackOff?: string;
  switchThumbOn?: string;
  switchThumbOff?: string;
  /** Seven fixed shades of the category charts; mono themes stay achromatic. */
  chart?: readonly string[];
  background: string;
  backgroundElevated: string;
  /** Card fill; glass themes pass a translucent rgba here. */
  surface: string;
  surfaceStrong: string;
  /** Quiet fill of calculator keys, pills and grouped rows. */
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
   * Evening glass of the brand theme. Every one of them falls back to the token
   * it replaces, so the eight other palettes keep their exact plates: only
   * `vesper` overrides the fill and the hairline.
   */
  sheetGlass?: string;
  sheetGlassBorder?: string;
  /** Wells inside a sheet: inputs, chips, calculator keys. */
  wellFill?: string;
  wellEdge?: string;
  /** Wells on the Settings / Account screens and the auth segment track. */
  fieldFill?: string;
  fieldEdge?: string;
  divider: string;
  grabber: string;
}

const SPECS: readonly PaletteSpec[] = [
  {
    /**
     * Vesper — the brand palette: a deep sapphire night painted by the vector
     * backdrop scene, translucent evening glass for every card, one amber-gold
     * star accent with a soft halo and moon-milk ink. The upcoming charges
     * point with a twilight indigo marker instead of the gold accent.
     */
    id: 'vesper',
    name: 'Vesper',
    group: 'Тёмные',
    background: '#0C101D',
    backgroundElevated: '#0E1322',
    /**
     * Evening glass: the plate stays light enough for the vector ribbons to
     * read through it while the ink inside the cards stays crisp.
     */
    surface: 'rgba(14, 19, 34, 0.38)',
    surfaceStrong: '#202B45',
    surfaceAlt: 'rgba(24, 33, 58, 0.56)',
    border: 'rgba(148, 175, 230, 0.14)',
    borderStrong: 'rgba(148, 175, 230, 0.16)',
    borderSubtle: 'rgba(148, 175, 230, 0.08)',
    headerIcon: '#F3F1ED',
    headerPlate: 'rgba(14, 19, 34, 0.38)',
    headerPlateBorder: 'rgba(148, 175, 230, 0.14)',
    textPrimary: '#F3F1ED',
    /**
     * Silver labels and meta lines: bright enough to hold their own over the
     * translucent cards and the sunset band behind them.
     */
    textSecondary: '#C2CADB',
    textMuted: '#98A4BE',
    textOnAccent: '#111625',
    accent: '#D4984A',
    /** Settled cue of the evening palette: a calm turquoise-moon teal. */
    paid: '#5BB5A2',
    /**
     * Chart shades of the dusk: amber gold, twilight indigo, emerald mint,
     * sunset coral, sky blue, amethyst and warm amber — clean and glowing.
     */
    chart: ['#E5A95C', '#8B98D8', '#4BB596', '#E06658', '#60A5FA', '#C084FC', '#FBBF24'],
    warning: '#D4984A',
    sparkle: '#D4984A',
    /** The small logo star burns the twilight indigo of the evening sky. */
    sparkleSoft: '#8B98D8',
    previewAccent: '#D4984A',
    /** The swatch keeps the opaque card tone, not the on-screen glass fill. */
    previewSurface: '#182034',
    /** Preview pair: the gold accent and the twilight-indigo marker. */
    previewPaid: '#8B98D8',
    /** Upcoming charges point with indigo, settled ones with the moon teal. */
    rowAccent: '#8B98D8',
    /** The rail itself burns brighter than the marker, lit from inside. */
    rowAccentBright: '#A5B4FC',
    rowAccentDeep: '#818CF8',
    /** Gold core of an incoming charge over its amber halo. */
    incomeAccentBright: '#FCD34D',
    incomeAccentDeep: '#F59E0B',
    rowSettledAccent: '#5BB5A2',
    danger: '#E05263',
    /** Evening crimson is the debt cue: matte, balanced, never pastel or neon. */
    overdueSurface: 'rgba(224, 82, 99, 0.14)',
    overdueBorder: 'rgba(224, 82, 99, 0.34)',
    overdueBadgeSurface: 'rgba(224, 82, 99, 0.16)',
    overdueAccent: '#E05263',
    /** The late rail glows in the same evening crimson, without a neon core. */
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
    /** Translucent well fill: inputs over glass cards never become opaque boxes. */
    inputFill: 'rgba(24, 33, 58, 0.52)',
    /** Evening glass of the sheets: a dusk pane instead of a solid plate. */
    sheetGlass: 'rgba(14, 20, 36, 0.64)',
    sheetGlassBorder: 'rgba(148, 175, 230, 0.18)',
    /** Wells inside the sheets and the Settings plate. */
    wellFill: 'rgba(24, 33, 58, 0.52)',
    wellEdge: 'rgba(148, 175, 230, 0.16)',
    fieldFill: 'rgba(24, 33, 58, 0.52)',
    fieldEdge: 'rgba(148, 175, 230, 0.16)',
    divider: 'rgba(148, 175, 230, 0.08)',
    grabber: 'rgba(148, 175, 230, 0.24)',
  },
  {
    /**
     * Obsidian: a matte graphite page with a cold icy accent, bevelled card
     * edges and a quiet instrument-panel chrome. The icy sparkle brings the
     * logo accent back while the header plates and wells stay deep graphite.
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
    /** Icy star pair of the wordmark: the cut of the V and the big star. */
    sparkle: '#38BDF8',
    /** Small logo spark: a lighter frost blue over the obsidian page. */
    sparkleSoft: '#7DD3FC',
    paid: '#34D399',
    danger: '#F87171',
    /**
     * Chart shades: amber gold, twilight indigo, emerald mint, sunset coral,
     * sky blue, amethyst and warm amber.
     */
    chart: ['#E5A95C', '#8B98D8', '#4BB596', '#E06658', '#60A5FA', '#C084FC', '#FBBF24'],
    sheetSurface: '#121316',
    inputFill: '#1A1C21',
    /** Recessed wells, chips and inputs of the instrument panel. */
    wellFill: '#1B1E24',
    wellEdge: '#313540',
    fieldFill: '#1B1E24',
    fieldEdge: '#313540',
    /** Active chip: cold graphite wash, accent hairline and icy label. */
    chipActiveSurface: 'rgba(56, 189, 248, 0.12)',
    chipActiveBorder: '#38BDF8',
    chipActiveText: '#7DD3FC',
    divider: '#22252B',
    grabber: '#3A3D42',
  },
  {
    /**
     * Nocturnal glass: a clean window to a night city — a deep neutral-night
     * sky, quiet silhouettes on the bottom edge, clean translucent plates and a
     * restrained slate-sapphire accent. Warm starlight and calm jade/coral cues
     * keep the note readable without neon.
     */
    id: 'dark-glass',
    name: 'Ночное стекло',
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
    /** Warm starlight pair of the nocturnal sky. */
    sparkle: '#F0D29A',
    sparkleSoft: '#C9A56B',
    /** Slate-sapphire rail and its moon-silver core for the feed marker. */
    rowAccent: '#8B9BD1',
    rowAccentBright: '#B6C5E8',
    rowAccentDeep: '#5A699C',
    /** Calm jade and coral cues: readable on glass, never neon. */
    paid: '#46A68C',
    danger: '#D56A72',
    /**
     * Chart shades: warm amber, slate-sapphire, jade, coral, steel blue,
     * muted lavender and dusty rose.
     */
    chart: ['#D8A763', '#8B9BD1', '#58B09B', '#D56A72', '#6E9FC9', '#A78BC3', '#C58EA6'],
    /** Paid-share rail: a cool glass track with the slate-sapphire fill. */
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
     * Bento / widget UI on a deep charcoal-violet page: matte graphite cards,
     * one even plate per payment row and 8 % white hairlines instead of hard
     * outlines. Every value stays a warm grey so no hue can leak in.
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
    /** Soft slate chip: pure white read as a glaring spot on the graphite row. */
    badgeSurface: '#C8C8CE',
    badgeText: '#0E0D12',
    background: '#0E0D12',
    backgroundElevated: '#18171D',
    surface: '#26252B',
    surfaceStrong: '#26252B',
    /** Inputs and wells sit a step below the cards. */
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
    /** Chart shades: seven grey steps, no hue at all. */
    chart: ['#E8E8E8', '#8E8E8E', '#B4B4B4', '#6E6E6E', '#DCDCDC', '#A3A3A3', '#555555'],
    sheetSurface: '#1B1A20',
    inputFill: '#26252B',
    divider: 'rgba(255, 255, 255, 0.08)',
    grabber: '#3A3940',
  },
  {
    /**
     * BWR — black / white / red: an OLED page of pure black, matte graphite
     * plates and one brand red. The flat chrome of the mono variants is reused
     * verbatim — only its hues change: red marks progress, switches and debts,
     * matte silver stays the ink of settled rows and of the inverse buttons.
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
      /** Upcoming check: graphite outline; settled one is a matte silver tile. */
      checkBorder: '#525252',
      checkFill: '#E4E4E8',
      checkInk: '#000000',
      /** Progress dot matrix and the paid-share bar. */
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
      /** Idle tab ink of the outline switches: a calm mid grey. */
      tabIdleInk: '#8E8E8E',
      switchOn: '#C42B33',
      switchOff: '#262626',
      switchThumbOn: '#E4E4E8',
      switchThumbOff: '#9E9E9E',
    },
    /** Open rows keep a matte silver indicator; red is reserved for the debt. */
    rowAccent: '#E4E4E8',
    /** Settled rows step back: the white bar would outshout their grey ink. */
    rowSettledAccent: '#6E6E6E',
    /** Late charge: a quiet carmine wash instead of a sharp signal red. */
    overdueSurface: 'rgba(196, 43, 51, 0.10)',
    overdueBorder: 'rgba(196, 43, 51, 0.28)',
    overdueAccent: '#C42B33',
    overdueText: '#C42B33',
    /** Overdue counter: solid brand red with white ink. */
    badgeSurface: '#C42B33',
    badgeText: '#FFFFFF',
    checkboxBorder: '#525252',
    headerIcon: '#E4E4E8',
    warning: '#C42B33',
    sparkle: '#C42B33',
    /** Both logo stars burn the brand red, never a grey fallback. */
    sparkleSoft: '#C42B33',
    previewAccent: '#C42B33',
    previewSurface: '#191919',
    /** Preview pair: brand red progress dot and the matte settled dot. */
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
    /** Chart shades: the brand red, near-white paper and graphite steps. */
    chart: ['#C42B33', '#E4E4E4', '#8C8C8C', '#D46A70', '#B8B8B8', '#F4F4F4', '#5A5A5A'],
    sheetSurface: '#111111',
    inputFill: '#1C1C1C',
    divider: 'rgba(255, 255, 255, 0.10)',
    grabber: '#2A2A2A',
  },
  {
    /**
     * Kraft notebook: warm kraft paper (#DAC3A1) with dark sepia ink
     * (#2A1C12), crisp 1.5 px ink outlines and pastel stationery accents —
     * sky blue for upcoming charges, mint for settled money, butter, peach,
     * dusty rose and lilac for categories and debts.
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
    /** Dark sepia ink of the kraft page. */
    textPrimary: '#2A1C12',
    /** Warm sepia companions derived from the ink, readable on kraft. */
    textSecondary: '#4A3524',
    textMuted: '#5A3F27',
    textOnAccent: '#2A1C12',
    /** Pastel sky blue marks upcoming charges and primary controls. */
    accent: '#9CCBF5',
    /** Pastel mint marks settled money and receipts. */
    paid: '#A6E3C4',
    /** Deep terracotta marks debts and expenses on kraft. */
    danger: '#8E3B25',
    /** Pastel stationery shades: sky, mint, butter, peach, rose, lilac, aqua. */
    chart: ['#9CCBF5', '#A6E3C4', '#F2CE8B', '#E8A18C', '#D9A7C7', '#C9B8E6', '#8FD4CB'],
    warning: '#7A4A12',
    /** Wax-seal star pair of the notebook: terracotta seal and sepia spark. */
    sparkle: '#8E3B25',
    sparkleSoft: '#5A3F27',
    previewAccent: '#9CCBF5',
    previewSurface: '#F0E1C6',
    previewPaid: '#A6E3C4',
    /** Row markers: pastel sky for open charges, mint for settled ones. */
    rowAccent: '#9CCBF5',
    rowAccentBright: '#9CCBF5',
    rowAccentDeep: '#2A1C12',
    incomeAccentBright: '#A6E3C4',
    incomeAccentDeep: '#2A1C12',
    rowSettledAccent: '#A6E3C4',
    /** Late rows: a dusty terracotta card with the shared ink outline. */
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
    /** Active chips wear a pastel sky plate, an ink hairline and ink label. */
    chipActiveSurface: 'rgba(156, 203, 245, 0.70)',
    chipActiveBorder: '#2A1C12',
    chipActiveText: '#2A1C12',
    /** Paid share of the period: mint fill over a quiet ink wash rail. */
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
    /** Hairline rules ruled in sepia ink: visible on kraft, never heavy. */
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
    /** Chart shades: indigo, teal, amber, rose, purple, blue, olive. */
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
     * Swiss editorial: ink on paper. Same grey-only discipline as the OLED
     * theme, but the accent is black, hairlines are crisp and the plates
     * read as a printed ledger instead of a lit widget.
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
    /** Chart shades: seven graphite steps of the Swiss ledger. */
    chart: ['#181818', '#525252', '#A1A1A1', '#3F3F3F', '#717171', '#D4D4D4', '#272727'],
    sheetSurface: '#FFFFFF',
    inputFill: '#F4F4F5',
    divider: '#E4E4E7',
    grabber: 'rgba(9, 9, 11, 0.20)',
  },
  {
    /**
     * Vellum: warm paper, clean white plates and restrained pine/terracotta
     * cues. Rows are split by hairlines, nothing floats on a heavy shadow, and
     * a late charge keeps a graphite badge instead of an acid-red wash.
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
    /** Chart shades of the paper: pine, ochre, slate blue, clay, dust. */
    chart: ['#3C7462', '#8A6D3B', '#5B7C99', '#B85C43', '#6B6B8A', '#7A8B53', '#9A7B8F'],
    warning: '#C88A2B',
    /** Wordmark star pair echoes the pine accent instead of a stray amber. */
    sparkle: '#3C7462',
    sparkleSoft: '#5E8C7B',
    previewAccent: '#C88A2B',
    /**
     * Expenses and debts: clean muted terracotta brick instead of a muddy
     * burgundy. Holds 4.6:1 on cream and 5.1:1 on white cards.
     */
    danger: '#B0523A',
    overdueSurface: '#FFFFFF',
    overdueBorder: '#9B968E',
    /** Late rows mark the left rail in the same terracotta as the expense cue. */
    overdueAccent: '#B0523A',
    overdueText: '#1C1E21',
    badgeSurface: '#E4E3D7',
    badgeText: '#1C1E21',
    /** Paid share of the period: pine fill over a warm paper rail. */
    progressTrack: '#E9E4DA',
    progressFill: '#3C7462',
    checkboxBorder: '#6A6762',
    sheetSurface: '#FFFFFF',
    inputFill: '#EFECE4',
    divider: 'rgba(31, 33, 36, 0.08)',
    grabber: '#E4DFD4',
    /** Warm olive-charcoal scrim: blends sheets into the cream paper. */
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

/** `rgba()` from a hex cue, so soft plates follow the accent of each theme. */
export function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = channels(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Mix toward white; used for brighter labels and gradient stops. */
export function lighten(hex: string, amount: number): string {
  const [r, g, b] = channels(hex);
  const mix = (value: number) => Math.round(value + (255 - value) * amount);
  return `#${[mix(r), mix(g), mix(b)]
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')}`;
}

/** Relative luminance shortcut, used to pick black or white ink on a plate. */
function isLight(hex: string): boolean {
  const [r, g, b] = channels(hex);
  return (r * 0.299 + g * 0.587 + b * 0.114) / 255 > 0.55;
}

/** Ink that stays readable on a solid cue (checkbox ticks, badge text). */
export function readableOn(hex: string): string {
  return isLight(hex) ? '#0A0A0A' : '#FFFFFF';
}

/** One soft light spot of the glass backdrop (#44). */
export interface BackdropOrb {
  /** Core colour of the spot. */
  color: string;
  /** Wider halo that fades into the base. */
  glow: string;
  /** Peak opacity of the core. */
  opacity: number;
  /** Centre and radii as fractions of the screen (0…1). */
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

/** One colour stop of a ribbon's linear ramp (offset `0…1`). */
export interface BackdropRibbonStop {
  offset: number;
  color: string;
  opacity: number;
}

/** A hairline of light traced along one edge of a ribbon. */
export interface BackdropRibbonContour {
  d: string;
  color: string;
  width: number;
  opacity: number;
}

/**
 * Broad vector ribbon painted behind the top of the feed. Ribbons keep their
 * own 390 × 844 canvas, so an S-curve holds its proportions on any screen
 * instead of being squeezed with the orbs into a 0…100 square.
 */
export interface BackdropRibbon {
  /** Filled outline in the ribbon canvas (390 × 844). */
  d: string;
  /** Sunset-to-sapphire ramp running along the ribbon. */
  stops: readonly BackdropRibbonStop[];
  /** Peak opacity of the fill. */
  opacity: number;
  /** Light hairlines over the edges; drawn outside the fill opacity. */
  contours?: readonly BackdropRibbonContour[];
}

/**
 * Neon treatment of the decorative arcs: every line is painted as three stacked
 * strokes on the aurora ramp — a wide bloom, a mid glow and one bright core —
 * so the arcs read as light instead of grey threads.
 */
export interface BackdropNeon {
  /** Wide, barely there bloom (`strokeWidth: 14`). */
  halo: readonly [string, string, string];
  /** Mid glow (`strokeWidth: 5`). */
  glow: readonly [string, string, string];
  /** Bright core of the line (`strokeWidth: 1.6`). */
  core: readonly [string, string, string];
  /** Web-only CSS shadow painted around the whole arc group. */
  shadow: string;
}

/** Night-city silhouette of the nocturnal glass theme (#64). */
export interface BackdropNightCity {
  /** Distant skyline layer: paler blue-slate, softest contrast against the sky. */
  skylineFar: string;
  /** Mid-distance skyline layer between the far haze and the foreground. */
  skylineMid: string;
  /** Foreground skyline layer anchored on the bottom edge. */
  skylineNear: string;
  /** Sparse stars in the upper sky. */
  star: string;
  /** Warm amber lit windows of the outer side margins. */
  window: string;
  /** Softer gold window tint for a few panes. */
  windowSoft: string;
  /** Cool horizon mist rising from the base of the skyline. */
  horizonGlow: string;
}

/** Composition painted under the translucent plates of the glass and brand themes. */
export interface BackdropScene {
  base: string;
  orbs: readonly BackdropOrb[];
  /** Stroke of the thin orbital arcs, drawn at `opacity: 0.08`. */
  arc: string;
  /** Vector ribbons behind the content; Vesper and glass scenes stay empty. */
  ribbons?: readonly BackdropRibbon[] | null;
  /** Neon styling of the arcs; `null` keeps the faint hairline circles. */
  neon?: BackdropNeon | null;
  /** Night-city composition; only the nocturnal glass scene carries one. */
  nightCity?: BackdropNightCity | null;
}

const GLASS_SCENES: Partial<Record<ThemeId, BackdropScene>> = {
  /**
   * Vesper: balanced corner composition — two concentric neon arcs at the
   * upper-right of the content column, one rising from its lower-left, and
   * subtle sparkle/dot accents in the opposite corners. No ribbon sweep, so
   * the scene stays predictable across screen aspect ratios. The payment list
   * keeps one whisper of indigo.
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
      // One whisper of indigo rising from the bottom edge: a reflection of the
      // sky, not a second light source over the rows. Deep violet-sapphire, so
      // no electric blue ever lands under the period card.
      { color: '#312E81', glow: '#1E1B4B', opacity: 0.14, cx: 0.5, cy: 1.02, rx: 0.95, ry: 0.34 },
    ],
    ribbons: [],
  },
  'dark-glass': {
    base: '#04060B',
    arc: 'rgba(255, 255, 255, 0.42)',
    orbs: [
      // Cool high bloom behind the period card: distant city light on the sky.
      { color: '#1D3554', glow: '#0F1E33', opacity: 0.20, cx: 0.82, cy: 0.14, rx: 0.64, ry: 0.50 },
      // Slate-blue haze under the payment list.
      { color: '#183149', glow: '#0D2032', opacity: 0.15, cx: 0.14, cy: 0.54, rx: 0.60, ry: 0.44 },
      // Quiet skyline glow along the bottom edge.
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
  /** Compact overdue chip: a red wash on hued themes, inverted on the mono ones. */
  const dangerBadgeSurface =
    spec.badgeSurface ?? (spec.achromatic ? textPrimary : withAlpha(danger, 0.14));
  const dangerBadgeText =
    spec.badgeText ??
    (spec.achromatic ? spec.background : isDark ? lighten(danger, 0.3) : danger);
  /** Soft red plate of a late row; the compact counter badge may sit on its own. */
  const overduePlate =
    spec.overdueSurface ??
    (spec.achromatic
      ? withAlpha(textPrimary, isDark ? 0.16 : 0.07)
      : withAlpha(danger, isDark ? 0.1 : 0.08));
  /** Ink of the late-row marker; the brand rail brightens it a step further. */
  const overdueMark = spec.overdueAccent ?? (spec.achromatic ? textPrimary : danger);

  return {
    /** App background, darkest layer. */
    background: spec.background,
    backgroundElevated: spec.backgroundElevated,

    /** Canonical surface/border names used by the newer components. */
    surface: spec.surface,
    surfaceAlt: spec.surfaceAlt,
    border: spec.border,
    borderStrong: spec.borderStrong,
    /** Hairline under the open hero inputs of the forms (#45). */
    borderSubtle: spec.borderSubtle ?? withAlpha(textPrimary, isDark ? 0.16 : 0.12),

    /** Uniform tactile fill of inputs, chips and calculator keys. */
    controlFill: spec.controlFill ?? spec.inputFill,
    controlEdge: spec.controlEdge ?? spec.border,

    /** Card surface: matte graphite or translucent glass. */
    glass: spec.surface,
    glassStrong: spec.surfaceStrong,
    glassBorder: spec.border,
    glassBorderStrong: spec.borderStrong,
    /** Feed ink of the list on its surface. */
    textPrimary,
    textSecondary,
    textMuted: spec.textMuted,
    textOnAccent: spec.textOnAccent,
    headerIcon: spec.headerIcon ?? mono?.plateIcon ?? textSecondary,

    accent,
    /** Indicator bar of an open payment row (BWR keeps it white). */
    rowAccent: spec.rowAccent ?? accent,
    /** Brand rail: a brighter core over the deep ink of its halo. */
    rowAccentBright: spec.rowAccentBright ?? spec.rowAccent ?? accent,
    rowAccentDeep: spec.rowAccentDeep ?? spec.rowAccent ?? accent,
    /** Incoming-money marker: the brand pairs a gold core with an amber halo. */
    incomeAccentBright: spec.incomeAccentBright ?? accent,
    incomeAccentDeep: spec.incomeAccentDeep ?? spec.incomeAccentBright ?? accent,
    /** Indicator bar of a settled row; falls back to the paid cue. */
    rowSettledAccent: spec.rowSettledAccent ?? paid,
    accentStrong: isDark ? textSecondary : accent,
    accentSoft: withAlpha(accent, isDark ? 0.14 : 0.1),
    accentBorder: withAlpha(accent, 0.34),
    /** Fill used for the calendar's active period band. */
    glassBand: withAlpha(accent, isDark ? 0.14 : 0.1),

    /** Small and frequent accent marks: progress fill, switch, check fill. */
    accentIndicator: accent,
    violet: textSecondary,
    sky: accent,
    /** Superscript sparkle of the wordmark. */
    sparkle: spec.sparkle ?? (isDark ? lighten(textPrimary, 0) : accent),
    sparkleSoft: spec.sparkleSoft ?? textSecondary,

    positive: paid,
    /** Reserved "paid" cue (#1): calendar days, checks, closed periods. */
    paid,
    paidSoft: withAlpha(paid, 0.14),
    paidSurface: withAlpha(paid, isDark ? 0.12 : 0.1),
    paidBorder: withAlpha(paid, 0.32),
    pendingSurface: withAlpha(accent, isDark ? 0.1 : 0.07),
    pendingBorder: withAlpha(accent, 0.32),
    /** Coral cue of the "Всего" total and overdue day marks. */
    coral: danger,
    /** Bright accent of open money: liquid day fill, "Оплачено" arrow. */
    skyBright: accent,
    /** Readable variant of the paid cue for small text and dots. */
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
     * Overdue plate (#14). Hued themes float a soft red wash; the two
     * monochrome themes go achromatic and rely on contrast instead of red.
     */
    overdueSurface: overduePlate,
    /** Same plate under its canonical name (#43). */
    overdueBg: overduePlate,
    /** Compact "Просрочено: N" badge, content-sized instead of a full-width fold. */
    overdueBadgeSurface: spec.overdueBadgeSurface ?? overduePlate,
    overdueBorder: spec.overdueBorder ??
      (spec.achromatic
        ? withAlpha(textPrimary, isDark ? 0.55 : 0.32)
        : withAlpha(danger, 0.28)),
    overdueAccent: overdueMark,
    /** Brand rail of a late row: the bright core over the deep ruby ink. */
    overdueAccentBright: spec.overdueAccentBright ?? overdueMark,
    overdueText:
      spec.overdueText ??
      (spec.achromatic ? textPrimary : isDark ? lighten(danger, 0.3) : danger),
    /** Compact overdue counter: red wash on hued themes, inverted on mono. */
    dangerBadgeSurface,
    dangerBadgeText,

    /** Form controls: switches, checkboxes and primary buttons. */
    switchTrackOn: accent,
    switchTrackOff:
      spec.switchTrackOff ?? withAlpha(textPrimary, isDark ? 0.1 : 0.08),
    switchThumb: spec.achromatic ? readableOn(accent) : '#FFFFFF',
    /** Per-state knobs; the hued themes keep one shared white knob. */
    switchThumbOn:
      spec.switchThumbOn ?? (spec.achromatic ? readableOn(accent) : '#FFFFFF'),
    switchThumbOff:
      spec.switchThumbOff ?? (spec.achromatic ? readableOn(accent) : '#FFFFFF'),
    checkboxBorder: spec.checkboxBorder ?? spec.borderStrong,
    checkboxChecked: spec.checkFill ?? paid,
    checkboxCheck: spec.checkInk ?? (spec.achromatic ? readableOn(paid) : '#FFFFFF'),
    /** Paid-share rail of the period card (vesper: gold on a moon-white track). */
    progressTrack: spec.progressTrack ?? spec.divider,
    progressFill: spec.progressFill ?? accent,
    /** 40×40 header discs; the matte themes read the card fill by default. */
    headerPlate: spec.headerPlate ?? spec.surface,
    headerPlateBorder: spec.headerPlateBorder ?? spec.border,
    /** Top bevel of matte cards; other themes fall back to the plain hairline. */
    cardTopHighlight: spec.cardTopHighlight ?? spec.border,
    buttonPrimary: accent,
    buttonPrimaryText: spec.textOnAccent,
    buttonSecondarySurface: spec.surfaceAlt,
    buttonSecondaryBorder: spec.border,

    /** Clear ring around a selected day. */
    outline: textPrimary,
    /** Floating add button: one step lighter than the cards. */
    fabSurface: spec.surfaceStrong,
    fabBorder: spec.borderStrong,

    /** Compact chips: schedule units and other quiet toggles. */
    chipSurface: spec.wellFill ?? spec.controlFill ?? spec.inputFill,
    /** Crisp hairline of a quiet chip, matching the surrounding well triggers. */
    chipBorder: spec.chipBorder ?? spec.wellEdge ?? spec.controlEdge ?? spec.border,
    chipText: textSecondary,
    /** Active chip: accent plate with a bright hairline. */
    chipActiveSurface: spec.chipActiveSurface ?? withAlpha(accent, isDark ? 0.16 : 0.1),
    chipActiveBorder: spec.chipActiveBorder ?? accent,
    chipActiveText: spec.chipActiveText ?? accentLift,
    /** 40×40 icon plates sitting beside the period title. */
    controlSurface: spec.glass === true ? (spec.controlFill ?? spec.surfaceAlt) : spec.surfaceStrong,
    controlBorder: spec.glass === true ? (spec.controlEdge ?? spec.border) : spec.borderStrong,

    /**
     * Monochrome chrome. Components read these only when `variant === 'mono'`,
     * so the hued palettes keep harmless fallbacks instead of branching in
     * the palette builder. Every value is a grey by construction.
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
    /** Custom switch of the monochrome themes; hued themes read the accent. */
    monoSwitchOn: mono?.switchOn ?? accent,
    monoSwitchOff: mono?.switchOff ?? withAlpha(textPrimary, isDark ? 0.1 : 0.08),
    monoSwitchThumbOn: mono?.switchThumbOn ?? readableOn(accent),
    monoSwitchThumbOff: mono?.switchThumbOff ?? spec.textOnAccent,

    /** Neutral black used for elevation shadows. */
    shadow: '#000000',
    /** Hairline separators. */
    divider: spec.divider,

    /**
     * One dense scrim under every modal, sheet and popover menu. Derived from
     * the mode unless a theme supplies a warmer override, so no palette can
     * drift back to a weak dim that lets the feed dots and text glare through.
     */
    overlay: spec.overlay ?? (isDark ? 'rgba(0, 0, 0, 0.72)' : 'rgba(15, 23, 42, 0.56)'),
    /** Opaque sheet surface (forms, period editor). */
    sheetSurface: spec.sheetSurface,
    /**
     * Glass pane of the sheets. Falls back to the sheet plate and its hairline,
     * so the eight other palettes keep their exact chrome.
     */
    sheetGlass: spec.sheetGlass ?? spec.sheetSurface,
    sheetGlassBorder: spec.sheetGlassBorder ?? spec.borderStrong,
    /** Wells inside a sheet: inputs, chips, calculator keys. */
    wellFill: spec.wellFill ?? spec.controlFill ?? spec.inputFill,
    wellEdge: spec.wellEdge ?? spec.controlEdge ?? spec.border,
    /** Wells of the Settings / Account screens and the auth segment track. */
    fieldFill: spec.fieldFill ?? spec.inputFill,
    fieldEdge: spec.fieldEdge ?? spec.border,
    /** Fill for text inputs and quiet buttons. */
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
 * Fixed shades of the category charts: a category name hashes into this list,
 * so one category keeps one colour on every chart of the screen. The
 * monochrome palettes carry greys and their brand ink instead of a rainbow.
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
