import { memo, useEffect, useRef } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import type { WrappedStats } from '@/lib/queries/wrapped'
import { WRAPPED_FONTS } from '@/theme/wrappedTokens'
import { AmbientGlow } from '../AmbientGlow'
import CountUp from '../CountUp'
import { GradientText } from '../GradientText'
import { AnimatedViewingDial } from '../AnimatedViewingDial'
import { SeriesMoviesSplitBar } from '../TimeDialAndBar'
import { StaggerReveal } from '../shared'

export const TimeSlide = memo(function TimeSlide({
  stats,
  active = true,
  onTick,
}: {
  stats: WrappedStats
  active?: boolean
  onTick?: () => void
}) {
  const onTickRef = useRef(onTick)
  onTickRef.current = onTick

  const { totals, persona_signals: signals } = stats
  const totalHours = Math.round(totals.total_seconds / 3600)
  const days = Math.floor(totals.total_seconds / 86400)
  const seriesHours = Math.round(totals.series_seconds / 3600)
  const movieHours = Math.round(totals.movie_seconds / 3600)
  const seriesPct =
    totals.total_seconds > 0 ? Math.round((totals.series_seconds / totals.total_seconds) * 100) : 0
  const yearPct = ((totals.total_seconds / (365 * 86400)) * 100).toFixed(1)

  // Keep ~35–42% of the circle dark/unfilled so the active arc finishes cleanly
  const dialFillRatio = days > 0 ? Math.min(0.75, 0.56 + (days / 365) * 0.19) : 0.28

  useEffect(() => {
    if (!active) return
    const t1 = setTimeout(() => onTickRef.current?.(), 180)
    const t2 = setTimeout(() => onTickRef.current?.(), 460)
    const t3 = setTimeout(() => onTickRef.current?.(), 740)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
      clearTimeout(t3)
    }
  }, [active])

  return (
    <View style={styles.root}>
      {/* Faint top-edge glow behind YOUR TIME only */}
      <AmbientGlow color="#E8A85A" size={260} opacity={0.09} style={{ top: -72 }} />

      <StaggerReveal active={active} delay={0} fromY={-10} style={styles.topBlock}>
        <View style={styles.eyebrowRow}>
          <Ionicons name="time-outline" size={16} color="#D8964A" />
          <Text style={styles.eyebrowText}>YOUR TIME</Text>
        </View>
        <View style={styles.headlineWrap}>
          <CountUp
            active={active}
            value={totalHours}
            format={(n) => `${n.toLocaleString('en-US')} ${n === 1 ? 'HOUR' : 'HOURS'}`}
            render={(formatted) => (
              <GradientText
                colors={['#F9D28A', '#EAA24E', '#C9772E']}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={styles.bigHeadline}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {formatted}
              </GradientText>
            )}
          />
        </View>
        <Text style={styles.subtitle}>= {days} full days of your life</Text>
      </StaggerReveal>

      <AnimatedViewingDial days={days} fillRatio={dialFillRatio} isActive={active} />

      <StaggerReveal active={active} delay={280} fromY={12} style={styles.splitWrap}>
        <SeriesMoviesSplitBar
          seriesPct={seriesPct}
          seriesHours={seriesHours}
          movieHours={movieHours}
        />
      </StaggerReveal>

      <StaggerReveal active={active} delay={420} fromY={10} style={styles.footer}>
        <Text style={styles.footerPrimary}>
          {totals.episode_count} episodes · {totals.movie_count} films
        </Text>
        <Text style={styles.footerPrimary}>
          {totals.active_days} active days
          {signals.longest_streak_days > 0 ? ` · ${signals.longest_streak_days}-day streak` : ''}
        </Text>
        <Text style={styles.footerMuted}>That's {yearPct}% of your entire year</Text>
      </StaggerReveal>
    </View>
  )
})

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 4,
    paddingBottom: 14,
  },
  topBlock: {
    alignItems: 'center',
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  eyebrowText: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 13,
    letterSpacing: 2,
    color: '#ECECEF',
  },
  headlineWrap: {
    marginTop: 6,
  },
  bigHeadline: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 56,
    lineHeight: 58,
    letterSpacing: -0.5,
    textTransform: 'uppercase',
    fontVariant: ['tabular-nums'],
  },
  subtitle: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 14,
    color: '#B5B8C4',
    marginTop: 2,
  },
  splitWrap: {
    width: '100%',
    alignItems: 'center',
  },
  footer: {
    alignItems: 'center',
    gap: 3,
  },
  footerPrimary: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 13.5,
    color: '#F3F4F6',
  },
  footerMuted: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 12.5,
    color: '#8B90A0',
    marginTop: 4,
  },
})
