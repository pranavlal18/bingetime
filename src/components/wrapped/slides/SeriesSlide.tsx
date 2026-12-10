import { memo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import type { WrappedStats } from '@/lib/queries/wrapped'
import { formatDuration, formatMinutes } from '@/lib/wrapped/logic'
import { WRAPPED_COLORS, WRAPPED_FONTS } from '@/theme/wrappedTokens'
import { AmbientGlow } from '../AmbientGlow'
import { GlassCard } from '../GlassCard'
import { avgLabel, compactHoursLabel, Eyebrow, PosterTile, StaggerReveal } from '../shared'

export const SeriesSlide = memo(function SeriesSlide({
  stats,
  active = true,
}: {
  stats: WrappedStats
  active?: boolean
}) {
  const top = stats.top_shows[0]
  const dur = formatDuration(stats.totals.series_seconds)
  const cells: Array<{ value: string; label: string }> = [
    { value: String(stats.series.episode_count), label: 'EPISODES' },
    { value: String(stats.series.show_count), label: 'SHOWS' },
    { value: avgLabel(stats.series.avg_episode_seconds), label: 'AVG EPISODE' },
    { value: String(stats.series.active_days), label: 'ACTIVE DAYS' },
  ]

  return (
    <View style={styles.root}>
      <AmbientGlow color={WRAPPED_COLORS.purpleMid} size={280} opacity={0.18} style={{ top: -30 }} />
      <AmbientGlow color="#38BDF8" size={240} opacity={0.12} style={{ bottom: 10, right: -30 }} />

      <StaggerReveal active={active} delay={0} fromY={-10} style={styles.headerBlock}>
        <Eyebrow icon="tv-outline" text="SERIES TIME" color={WRAPPED_COLORS.amberMid} />
        <Text style={styles.bigValue}>{dur.label}</Text>
        <Text style={styles.subtitle}>{formatMinutes(dur.totalMinutes)} minutes logged</Text>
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

      {stats.top_shows.length > 0 ? (
        <View style={styles.worldsSection}>
          <Text style={styles.sectionLabel}>YOUR TOP WORLDS</Text>
          <View style={styles.worldsRow}>
            {stats.top_shows.slice(0, 5).map((s, idx) => (
              <StaggerReveal
                key={s.show_id}
                active={active}
                delay={260 + idx * 45}
                fromY={12}
                fromScale={0.9}
                style={styles.worldItem}
              >
                <PosterTile path={s.poster_path} width={54} height={80} radius={8} />
                <Text style={styles.worldTitle} numberOfLines={1}>
                  {s.name}
                </Text>
              </StaggerReveal>
            ))}
          </View>
        </View>
      ) : null}

      {top ? (
        <StaggerReveal active={active} delay={380} fromY={18} style={styles.heroCard}>
          <GlassCard
            padding={14}
            borderColor="rgba(129, 140, 248, 0.28)"
            tintColors={['rgba(99, 102, 241, 0.14)', 'rgba(139, 92, 246, 0.05)']}
          >
            <View style={styles.heroRow}>
              <View style={styles.heroLeft}>
                <Text style={styles.heroEyebrow}>MOST WATCHED:</Text>
                <Text style={styles.heroTitle} numberOfLines={1}>
                  {top.name.toUpperCase()} — {compactHoursLabel(top.seconds).toUpperCase()}
                </Text>
                <Text style={styles.heroSub}>{top.episodes} episodes logged</Text>
              </View>
              <PosterTile
                path={top.poster_path}
                width={48}
                height={70}
                radius={8}
                borderColor="rgba(165, 180, 252, 0.35)"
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
  worldsSection: {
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
  worldsRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  worldItem: {
    width: 54,
    alignItems: 'center',
  },
  worldTitle: {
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
