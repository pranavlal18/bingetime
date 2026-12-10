import { memo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import type { WrappedStats } from '@/lib/queries/wrapped'
import { formatDuration } from '@/lib/wrapped/logic'
import { WRAPPED_COLORS, WRAPPED_FONTS } from '@/theme/wrappedTokens'
import { AmbientGlow } from '../AmbientGlow'
import { GlassCard } from '../GlassCard'
import { GradientText } from '../GradientText'
import { useIsShareCapture } from '../ShareCaptureContext'
import { Eyebrow, PosterTile, shortDate, StaggerReveal } from '../shared'

export const TheaterFavoritesSlide = memo(function TheaterFavoritesSlide({
  stats,
  active = true,
}: {
  stats: WrappedStats
  active?: boolean
}) {
  const isShare = useIsShareCapture()
  const favs = stats.movies.theater_favorites ?? []
  if (favs.length === 0) return null

  const [lead, ...rest] = favs
  const extra = rest.slice(0, isShare ? 3 : 4)

  return (
    <View style={[styles.root, isShare ? { paddingTop: 4, paddingBottom: 4 } : null]}>
      <AmbientGlow color="#FB7185" size={280} opacity={0.18} style={{ top: -15 }} />
      <AmbientGlow color={WRAPPED_COLORS.amberMid} size={240} opacity={0.14} style={{ bottom: 0, right: -30 }} />

      <StaggerReveal active={active} delay={0} fromY={-10} style={styles.headerBlock}>
        <Eyebrow icon="heart" text="THEATER FAVORITES" color="#FB7185" />
        <Text style={styles.headline}>
          {favs.length} {favs.length === 1 ? 'CINEMA GEM' : 'CINEMA GEMS'}
        </Text>
        <Text style={styles.subtitle}>
          Big-screen watches you loved in {stats.year}
        </Text>
      </StaggerReveal>

      <StaggerReveal active={active} delay={90} fromY={16} fromScale={0.94} style={{ width: '100%' }}>
        <GlassCard
          padding={isShare ? 12 : 16}
          borderColor="rgba(251, 113, 133, 0.34)"
          tintColors={['rgba(251, 113, 133, 0.16)', 'rgba(245, 158, 11, 0.06)']}
        >
          <View style={styles.heroCenter}>
            <View style={styles.favBadge}>
              <Ionicons name="heart" size={12} color="#FFF" />
              <Text style={styles.favBadgeText}>THEATER FAVORITE</Text>
            </View>
            <PosterTile
              path={lead.poster_path}
              width={isShare ? 88 : 112}
              height={isShare ? 130 : 164}
              radius={12}
              borderColor="rgba(251, 113, 133, 0.45)"
            />
            <GradientText
              colors={['#FDA4AF', WRAPPED_COLORS.amberStart]}
              style={[styles.heroTitle, isShare ? { fontSize: 22, lineHeight: 24 } : null]}
              numberOfLines={2}
            >
              {lead.title.toUpperCase()}
            </GradientText>
            <Text style={styles.heroMeta}>
              Seen in theater {shortDate(lead.watched_at)} · {formatDuration(lead.runtime_seconds).label}
            </Text>
          </View>
        </GlassCard>
      </StaggerReveal>

      {extra.length > 0 ? (
        <View style={styles.extraWrap}>
          <Text style={styles.sectionLabel}>MORE THEATER FAVORITES</Text>
          <View style={styles.extraRow}>
            {extra.map((m, idx) => (
              <StaggerReveal
                key={m.movie_id}
                active={active}
                delay={200 + idx * 55}
                fromY={12}
                fromScale={0.92}
                style={styles.extraItem}
              >
                <PosterTile
                  path={m.poster_path}
                  width={isShare ? 52 : 62}
                  height={isShare ? 76 : 92}
                  radius={8}
                  borderColor="rgba(251, 113, 133, 0.32)"
                />
                <Text style={styles.extraTitle} numberOfLines={1}>
                  {m.title}
                </Text>
              </StaggerReveal>
            ))}
          </View>
        </View>
      ) : (
        <Text style={styles.footnote}>
          Heart any theater watch to feature it here next year
        </Text>
      )}
    </View>
  )
})

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 16,
  },
  headerBlock: {
    alignItems: 'center',
  },
  headline: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 40,
    lineHeight: 42,
    color: WRAPPED_COLORS.textPrimary,
    marginTop: 6,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 13,
    color: WRAPPED_COLORS.textSecondary,
    marginTop: 2,
    textAlign: 'center',
  },
  heroCenter: {
    alignItems: 'center',
  },
  favBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(251, 113, 133, 0.25)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 10,
  },
  favBadgeText: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 10,
    letterSpacing: 1.2,
    color: '#FFE4E6',
  },
  heroTitle: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 26,
    lineHeight: 28,
    textAlign: 'center',
    marginTop: 10,
  },
  heroMeta: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 12,
    color: WRAPPED_COLORS.textSecondary,
    marginTop: 4,
  },
  extraWrap: {
    width: '100%',
    alignItems: 'center',
  },
  sectionLabel: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 11,
    letterSpacing: 1.3,
    color: WRAPPED_COLORS.textSecondary,
    marginBottom: 8,
  },
  extraRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
  },
  extraItem: {
    width: 66,
    alignItems: 'center',
  },
  extraTitle: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 10,
    color: WRAPPED_COLORS.textSecondary,
    marginTop: 4,
    textAlign: 'center',
  },
  footnote: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 12,
    color: WRAPPED_COLORS.textMuted,
    textAlign: 'center',
  },
})
