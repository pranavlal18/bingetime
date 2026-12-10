import { memo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import type { WrappedStats } from '@/lib/queries/wrapped'
import { formatDuration, formatMinutes } from '@/lib/wrapped/logic'
import { WRAPPED_COLORS, WRAPPED_FONTS } from '@/theme/wrappedTokens'
import { AmbientGlow } from '../AmbientGlow'
import { GlassCard } from '../GlassCard'
import { avgLabel, Eyebrow, PosterTile, shortDate, StaggerReveal } from '../shared'

export const MoviesSlide = memo(function MoviesSlide({
  stats,
  active = true,
}: {
  stats: WrappedStats
  active?: boolean
}) {
  const longest = stats.movies.longest_film
  const dur = formatDuration(stats.totals.movie_seconds)
  const theaterCount = stats.movies.theater_count ?? 0
  const ottCount = stats.movies.ott_count ?? 0
  const homeCount = stats.movies.home_count ?? 0
  const notTheaterCount =
    stats.movies.not_theater_count ?? Math.max(0, stats.movies.film_count - theaterCount)
  const theaterPct = stats.movies.theater_pct ?? 0
  const showVenuePill =
    stats.movies.film_count > 0 && (theaterCount > 0 || ottCount > 0 || homeCount > 0)
  const filmStrip =
    stats.top_movies && stats.top_movies.length > 0
      ? stats.top_movies.slice(0, 5)
      : longest
        ? [{ movie_id: 'longest', title: longest.title, poster_path: longest.poster_path }]
        : []

  const cells: Array<{ value: string; label: string }> = [
    { value: String(stats.movies.film_count), label: 'FILMS' },
    { value: avgLabel(stats.movies.avg_runtime_seconds), label: 'AVG FILM' },
    { value: longest ? formatDuration(longest.runtime_seconds).label : '-', label: 'LONGEST' },
    { value: String(stats.movies.active_days), label: 'ACTIVE DAYS' },
  ]

  return (
    <View style={styles.root}>
      <AmbientGlow color={WRAPPED_COLORS.amberMid} size={280} opacity={0.16} style={{ top: -30 }} />
      <AmbientGlow color={WRAPPED_COLORS.amberDeep} size={240} opacity={0.18} style={{ bottom: 10, right: -30 }} />

      <StaggerReveal active={active} delay={0} fromY={-10} style={styles.headerBlock}>
        <Eyebrow icon="film-outline" text="MOVIE TIME" color={WRAPPED_COLORS.amberMid} />
        <Text style={styles.bigValue}>{dur.label}</Text>
        <Text style={styles.subtitle}>{formatMinutes(dur.totalMinutes)} minutes of cinema</Text>
        {showVenuePill ? (
          <View style={styles.venuePill}>
            <Text style={styles.venuePillText}>
              {theaterCount} IN THEATERS{theaterPct > 0 ? ` (${theaterPct}%)` : ''} · {notTheaterCount} AT HOME
            </Text>
          </View>
        ) : null}
      </StaggerReveal>

      <View style={styles.grid}>
        {cells.map((cell, idx) => (
          <StaggerReveal
            key={cell.label}
            active={active}
            delay={80 + idx * 60}
            fromY={14}
            fromScale={0.92}
            style={styles.gridCardWrap}
          >
            <GlassCard padding={14}>
              <Text style={styles.cellValue}>{cell.value}</Text>
              <Text style={styles.cellLabel}>{cell.label}</Text>
            </GlassCard>
          </StaggerReveal>
        ))}
      </View>

      {filmStrip.length > 0 ? (
        <View style={styles.stripSection}>
          <Text style={styles.sectionLabel}>YOUR BIGGEST FILMS</Text>
          <View style={styles.stripRow}>
            {filmStrip.map((m, idx) => (
              <StaggerReveal
                key={m.movie_id}
                active={active}
                delay={260 + idx * 45}
                fromY={12}
                fromScale={0.9}
                style={styles.stripItem}
              >
                <PosterTile path={m.poster_path} width={54} height={80} radius={8} />
                <Text style={styles.stripTitle} numberOfLines={1}>
                  {m.title}
                </Text>
              </StaggerReveal>
            ))}
          </View>
        </View>
      ) : null}

      {longest ? (
        <StaggerReveal active={active} delay={380} fromY={18} style={styles.heroCard}>
          <GlassCard
            padding={14}
            borderColor="rgba(245, 158, 11, 0.30)"
            tintColors={['rgba(245, 158, 11, 0.16)', 'rgba(180, 83, 9, 0.05)']}
          >
            <View style={styles.heroRow}>
              <View style={styles.heroLeft}>
                <Text style={styles.heroEyebrow}>LONGEST FILM:</Text>
                <Text style={styles.heroTitle} numberOfLines={1}>
                  {longest.title.toUpperCase()}
                </Text>
                <Text style={styles.heroSub}>
                  Watched {shortDate(longest.watched_at)} · {formatDuration(longest.runtime_seconds).label}
                </Text>
              </View>
              <PosterTile
                path={longest.poster_path}
                width={48}
                height={70}
                radius={8}
                borderColor="rgba(253, 230, 138, 0.38)"
              />
            </View>
          </GlassCard>
        </StaggerReveal>
      ) : null}
    </View>
  )
})

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 14,
  },
  headerBlock: {
    alignItems: 'center',
  },
  bigValue: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 52,
    lineHeight: 54,
    letterSpacing: -0.5,
    color: WRAPPED_COLORS.textPrimary,
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  subtitle: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 13,
    color: WRAPPED_COLORS.textSecondary,
    marginTop: 2,
  },
  venuePill: {
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.32)',
  },
  venuePillText: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 11,
    letterSpacing: 1.1,
    color: WRAPPED_COLORS.amberStart,
  },
  grid: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  gridCardWrap: {
    width: '48.3%',
  },
  cellValue: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 30,
    lineHeight: 32,
    color: WRAPPED_COLORS.textPrimary,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  cellLabel: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 11,
    letterSpacing: 1.2,
    color: WRAPPED_COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 4,
  },
  stripSection: {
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
  stripRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  stripItem: {
    width: 54,
    alignItems: 'center',
  },
  stripTitle: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 10,
    color: WRAPPED_COLORS.textSecondary,
    marginTop: 5,
    textAlign: 'center',
  },
  heroCard: {
    width: '100%',
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  heroLeft: {
    flex: 1,
  },
  heroEyebrow: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 11,
    letterSpacing: 1.1,
    color: WRAPPED_COLORS.textSecondary,
  },
  heroTitle: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 22,
    lineHeight: 24,
    color: WRAPPED_COLORS.amberStart,
    marginTop: 2,
  },
  heroSub: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 12,
    color: WRAPPED_COLORS.textSecondary,
    marginTop: 3,
  },
})
