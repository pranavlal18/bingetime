import { memo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import type { WrappedStats } from '@/lib/queries/wrapped'
import { formatDuration } from '@/lib/wrapped/logic'
import { WRAPPED_COLORS, WRAPPED_FONTS } from '@/theme/wrappedTokens'
import { AmbientGlow } from '../AmbientGlow'
import { GlassCard } from '../GlassCard'
import { GradientText } from '../GradientText'
import { useIsShareCapture } from '../ShareCaptureContext'
import { AnimatedGlowBar, Eyebrow, StaggerReveal } from '../shared'

export const PlatformsSlide = memo(function PlatformsSlide({
  stats,
  active = true,
}: {
  stats: WrappedStats
  active?: boolean
}) {
  const isShare = useIsShareCapture()
  const list = stats.platforms ?? []
  if (list.length === 0) return null

  const top = list[0]
  const topSeries = [...list]
    .filter((p) => p.show_seconds > 0)
    .sort((a, b) => b.show_seconds - a.show_seconds)[0]
  const topMovies = [...list]
    .filter((p) => p.movie_seconds > 0)
    .sort((a, b) => b.movie_seconds - a.movie_seconds)[0]

  const rows = list.slice(0, isShare ? 4 : 5)
  const barColors = ['#38BDF8', WRAPPED_COLORS.purpleMid, WRAPPED_COLORS.amberMid, '#34D399', '#A78BFA']

  return (
    <View style={[styles.root, isShare ? { paddingTop: 4, paddingBottom: 4 } : null]}>
      <AmbientGlow color="#38BDF8" size={280} opacity={0.16} style={{ top: -20 }} />
      <AmbientGlow color={WRAPPED_COLORS.purpleMid} size={240} opacity={0.14} style={{ bottom: 0, right: -30 }} />

      <StaggerReveal active={active} delay={0} fromY={-10} style={styles.headerBlock}>
        <Eyebrow icon="tv-outline" text="TOP OTT PLATFORMS" color="#38BDF8" />
        <GradientText colors={['#38BDF8', WRAPPED_COLORS.purpleMid]} style={styles.bigValue}>
          {top.platform.toUpperCase()}
        </GradientText>
        <Text style={styles.subtitle}>
          #1 streaming home · {formatDuration(top.seconds).label} watched
        </Text>
      </StaggerReveal>

      {(topSeries || topMovies) && (
        <View style={styles.splitRow}>
          {topSeries ? (
            <StaggerReveal active={active} delay={80} fromY={12} style={{ flex: 1 }}>
              <GlassCard padding={12}>
                <Text style={styles.splitKicker}>MOST SERIES</Text>
                <Text style={styles.splitName} numberOfLines={1}>
                  {topSeries.platform}
                </Text>
                <Text style={styles.splitMeta}>
                  {formatDuration(topSeries.show_seconds).label} · {topSeries.show_count}{' '}
                  {topSeries.show_count === 1 ? 'show' : 'shows'}
                </Text>
              </GlassCard>
            </StaggerReveal>
          ) : null}

          {topMovies ? (
            <StaggerReveal active={active} delay={130} fromY={12} style={{ flex: 1 }}>
              <GlassCard padding={12}>
                <Text style={styles.splitKicker}>MOST OTT FILMS</Text>
                <Text style={styles.splitName} numberOfLines={1}>
                  {topMovies.platform}
                </Text>
                <Text style={styles.splitMeta}>
                  {formatDuration(topMovies.movie_seconds).label} · {topMovies.movie_count}{' '}
                  {topMovies.movie_count === 1 ? 'film' : 'films'}
                </Text>
              </GlassCard>
            </StaggerReveal>
          ) : null}
        </View>
      )}

      <View style={styles.list}>
        {rows.map((p, i) => {
          const accent = barColors[i % barColors.length]
          return (
            <StaggerReveal key={p.platform} active={active} delay={160 + i * 55} fromY={12}>
              <GlassCard radius={14} padding={isShare ? 9 : 11}>
                <View style={styles.rowTop}>
                  <Text style={styles.rowRank}>#{i + 1}</Text>
                  <Text style={styles.rowName} numberOfLines={1}>
                    {p.platform}
                  </Text>
                  <Text style={styles.rowHrs}>{formatDuration(p.seconds).label}</Text>
                </View>
                <View style={{ marginTop: 6 }}>
                  <AnimatedGlowBar
                    active={active}
                    fraction={top.seconds > 0 ? p.seconds / top.seconds : 0}
                    color={accent}
                    delay={200 + i * 60}
                    height={5}
                  />
                </View>
              </GlassCard>
            </StaggerReveal>
          )
        })}
      </View>

      <Text style={styles.footnote}>
        Combined across series networks & OTT movie logs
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
    fontSize: 44,
    lineHeight: 46,
    marginTop: 6,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 13,
    color: WRAPPED_COLORS.textSecondary,
    marginTop: 3,
    textAlign: 'center',
  },
  splitRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  splitKicker: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 10,
    letterSpacing: 1.1,
    color: '#38BDF8',
  },
  splitName: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 20,
    lineHeight: 22,
    color: WRAPPED_COLORS.textPrimary,
    marginTop: 2,
  },
  splitMeta: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 11,
    color: WRAPPED_COLORS.textSecondary,
    marginTop: 2,
  },
  list: {
    width: '100%',
    gap: 8,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rowRank: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 12,
    color: WRAPPED_COLORS.textMuted,
    width: 22,
  },
  rowName: {
    flex: 1,
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 14,
    color: WRAPPED_COLORS.textPrimary,
  },
  rowHrs: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 12,
    color: WRAPPED_COLORS.textSecondary,
  },
  footnote: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 11,
    color: WRAPPED_COLORS.textMuted,
    textAlign: 'center',
  },
})
