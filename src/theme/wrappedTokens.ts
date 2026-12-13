export const WRAPPED_COLORS = {
  // Deep OLED-black base (not grey-purple)
  bg: '#09090D',
  // Translucent dark glass tiles
  cardBg: 'rgba(255, 255, 255, 0.045)',
  cardBorder: 'rgba(255, 255, 255, 0.09)',
  // Accent gradients
  amberStart: '#FDE68A',
  amberMid: '#F59E0B',
  amberDeep: '#B45309',
  purpleStart: '#E9D5FF',
  purpleMid: '#A855F7',
  purpleDeep: '#6D28D9',
  // Text hierarchy
  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  // Slide 6 genre wave accents
  genres: [
    { fillTop: '#6D28D9', fillBottom: '#2E1065', stroke: '#A855F7', dot: '#C084FC' }, // #1 Purple
    { fillTop: '#0E7490', fillBottom: '#083344', stroke: '#22D3EE', dot: '#38BDF8' }, // #2 Cyan
    { fillTop: '#B45309', fillBottom: '#451A03', stroke: '#F59E0B', dot: '#FBBF24' }, // #3 Amber
    { fillTop: '#B91C1C', fillBottom: '#450A0A', stroke: '#EF4444', dot: '#F87171' }, // #4 Crimson
    { fillTop: '#5B21B6', fillBottom: '#1E1B4B', stroke: '#8B5CF6', dot: '#A78BFA' }, // #5 Indigo
  ],
} as const

export const WRAPPED_FONTS = {
  display: 'BarlowCondensed_800ExtraBold',
  displayBold: 'BarlowCondensed_700Bold',
  bodySemi: 'Inter_600SemiBold',
  bodyReg: 'Inter_400Regular',
} as const

export const WRAPPED_RADII = {
  card: 18,
  row: 14,
  pill: 999,
  poster: 10,
  smallPoster: 8,
} as const
