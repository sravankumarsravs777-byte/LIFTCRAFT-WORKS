export const LCW_BREAKPOINTS = {
  xs: 320,
  mobile: 375,
  largeMobile: 480,
  smallTablet: 640,
  tablet: 768,
  laptop: 1024,
  desktop: 1280,
  wide: 1440,
  ultraWide: 1920,
  fourK: 2560,
} as const;

export const LCW_SPACING = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
} as const;

export const LCW_LAYOUT_TOKENS = {
  spacing: LCW_SPACING,
  pageGutter: {
    xs: 16,
    mobile: 16,
    largeMobile: 20,
    tablet: 24,
    desktop: 32,
    ultraWide: 40,
  },
  sectionSpacing: {
    compact: 32,
    default: 48,
    spacious: 64,
  },
  cardPadding: {
    mobile: 16,
    tablet: 20,
    desktop: 24,
  },
  gridGap: {
    compact: 12,
    default: 16,
    tablet: 24,
    desktop: 32,
  },
  buttonHeight: {
    sm: 36,
    md: 44,
    lg: 48,
  },
  formSpacing: {
    fieldGap: 12,
    sectionGap: 20,
  },
  contentMaxWidth: 1600,
  touchTargetMin: 44,
  cardRadius: 12,
} as const;

export type LcwBreakpoint = keyof typeof LCW_BREAKPOINTS;
