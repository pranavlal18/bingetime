import { memo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import type { WrappedStats } from '@/lib/queries/wrapped'
import { formatDuration, formatMinutes } from '@/lib/wrapped/logic'
import { WRAPPED_COLORS, WRAPPED_FONTS } from '@/theme/wrappedTokens'
import { AmbientGlow } from '../AmbientGlow'
import { GlassCard } from '../GlassCard'
import { GradientText } from '../GradientText'
import { useIsShareCapture } from '../ShareCaptureContext'
import { Eyebrow, PosterTile, shortDate, StaggerReveal } from '../shared'

export const TheaterSlide = memo(function TheaterSlide({
  stats,
  active = true,
}: {
  stats: WrappedStats
  active?: boolean
}) {
  const isShare = useIsShareCapture()
  const count = stats.movies.theater_count ?? 0
  if (count <= 0) return null

  const theaterSecs = stats.movies.theater_seconds ?? 0
  const theaterPct = stats.movies.theater_pct ?? 0
  const notTheater = stats.movies.not_theater_count ?? Math.max(0, stats.movies.film_count - count)
  const films = (stats.movies.theater_movies ?? []).slice(0, isShare ? 4 : 6)
  const dur = formatDuration(theaterSecs)

  return (
    <View style={[styles.root, isShare ? { paddingTop: 4, paddingBottom: 4 } : null]}>
      <AmbientGlow color={WRAPPED_COLORS.amberStart} size={280} opacity={0.18} style={{ top: -20 }} />
      <AmbientGlow color={WRAPPED_COLORS.amberDeep} size={240} opacity={0.16} style={{ bottom: 10, left: -30 }} />

      <StaggerReveal active={active} delay={0} fromY={-10} style={styles.headerBlock}>
        <Eyebrow icon="ticket-outline" text="AT THE THEATER" color={WRAPPED_COLORS.amberStart} />
        <GradientText
          colors={[WRAPPED_COLORS.amberStart, WRAPPED_COLORS.amberMid]}
          style={styles.bigValue}
        >
          {count} {count === 1 ? 'FILM' : 'FILMS'}
        </GradientText>
        <Text style={styles.subtitle}>
          watched on the big screen{theaterPct > 0 ? ` · ${theaterPct}% of your movies` : ''}
        </Text>
      </StaggerReveal>

      <StaggerReveal active={active} delay={100} fromY={14} fromScale={0.95} style={{ width: '100%' }}>
        <GlassCard
          padding={14}
          borderColor="rgba(253, 230, 138, 0.25)"
          tintColors={['rgba(245, 158, 11, 0.14)', 'rgba(180, 83, 9, 0.05)']}
        >
          <View style={styles.statsRow}>
            <View style={styles.statCol}>
              <Text style={styles.statVal}>{theaterSecs > 0 ? dur.label : `${count}`}</Text>
              <Text style={styles.statLbl}>
                {theaterSecs > 0 ? `${formatMinutes(dur.totalMinutes)} MIN IN CINEMA` : 'THEATER TICKETS'}
              </Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.statCol}>
              <Text style={styles.statVal}>{notTheater}</Text>
              <Text style={styles.statLbl}>OTT / AT HOME</Text>
            </View>
          </View>
        </GlassCard>
      </StaggerReveal>

      {films.length > 0 ? (
        <View style={styles.posterSection}>
          <Text style={styles.sectionLabel}>YOUR BIG-SCREEN RUN</Text>
          <View style={styles.posterGrid}>
            {films.map((m, idx) => (
              <StaggerReveal
                key={m.movie_id}
                active={active}
                delay={180 + idx * 55}
                fromY={12}
                fromScale={0.92}
                style={[styles.posterCard, isShare && { width: 68 }]}
              >
                <PosterTile
                  path={m.poster_path}
                  width={isShare ? 60 : 82}
                  height={isShare ? 90 : 120}
                  radius={10}
                  borderColor={m.is_favorited ? 'rgba(253, 230, 138, 0.45)' : 'rgba(255,255,255,0.14)'}
                />
                <Text style={styles.posterTitle} numberOfLines={1}>
                  {m.title}
                </Text>
                <Text style={styles.posterDate}>{shortDate(m.watched_at)}</Text>
              </StaggerReveal>
            ))}
          </View>
        </View>
      ) : null}

      <Text style={styles.footnote}>
        Every theater trip logged in {stats.year}
      </Text>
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
  bigValue: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 54,
    lineHeight: 56,
    letterSpacing: -0.5,
    marginTop: 8,
  },
  subtitle: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 13,
    color: WRAPPED_COLORS.textSecondary,
    marginTop: 4,
    textAlign: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statCol: {
    flex: 1,
    alignItems: 'center',
  },
  divider: {
    width: 1,
    height: 36,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  statVal: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 28,
    lineHeight: 30,
    color: WRAPPED_COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  statLbl: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 10,
    letterSpacing: 1.1,
    color: WRAPPED_COLORS.textSecondary,
    marginTop: 3,
    textAlign: 'center',
  },
  posterSection: {
    width: '100%',
    alignItems: 'center',
  },
  sectionLabel: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 12,
    letterSpacing: 1.4,
    color: WRAPPED_COLORS.textSecondary,
    marginBottom: 10,
  },
  posterGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
  },
  posterCard: {
    width: 84,
    alignItems: 'center',
  },
  posterTitle: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 11,
    color: WRAPPED_COLORS.textPrimary,
    marginTop: 5,
    textAlign: 'center',
  },
  posterDate: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 10,
    color: WRAPPED_COLORS.textMuted,
    marginTop: 1,
  },
  footnote: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 12,
    color: WRAPPED_COLORS.textMuted,
  },
})
