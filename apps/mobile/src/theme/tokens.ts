export const palette = {
  background: '#FBFCFA',
  surface: '#FFFFFF',
  ink: '#172720',
  forest: '#286236',
  forestDark: '#163D29',
  forestLight: '#E7F6DF',
  sage: '#D8F3C5',
  sageLight: '#EFF8EA',
  lime: '#AFE46D',
  limeBorder: '#A2C988',
  primary: '#286B33',
  primaryEnd: '#3A751F',
  peach: '#F5DFCB',
  stone: '#EEF3EC',
  sky: '#E7EFED',
  muted: '#53635A',
  placeholder: '#616E65',
  border: '#DFE8DD',
  accent: '#A55336',
  accentLight: '#FBE9DD',
  gold: '#806338',
  goldLight: '#F5ECD4',
  danger: '#A14335',
  dangerLight: '#F9EDE8',
  white: '#FFFFFF',
  kakao: '#FEE500',
  shadow: '#0F2418',
} as const;

export const layout = { maxWidth: 640, gutter: 20, radius: 20 } as const;

/** Soft floating elevation used by cards, rails and sticky action bars (Meetup-style). */
export const elevation = {
  card: { shadowColor: '#0F2418', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.06, shadowRadius: 14, elevation: 2 },
  floating: { shadowColor: '#0F2418', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.12, shadowRadius: 22, elevation: 8 },
} as const;
