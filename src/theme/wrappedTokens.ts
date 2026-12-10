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
    { fillTop: '#7C3AED66', fillBottom: '#4C1D9522', stroke: '#C084FC' }, // Drama
    { fillTop: '#0891B266', fillBottom: '#164E6322', stroke: '#38BDF8' }, // Sci-Fi
    { fillTop: '#D9770666', fillBottom: '#78350F22', stroke: '#FBBF24' }, // Comedy
    { fillTop: '#DC262666', fillBottom: '#7F1D1D22', stroke: '#F87171' }, // Crime
    { fillTop: '#6D28D966', fillBottom: '#3B076422', stroke: '#A78BFA' }, // Animation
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
