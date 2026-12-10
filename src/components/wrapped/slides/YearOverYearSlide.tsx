import { memo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import type { WrappedStats } from '@/lib/queries/wrapped'
import { formatDuration, getYearOverYear, type YearMetricDelta } from '@/lib/wrapped/logic'
import { WRAPPED_COLORS, WRAPPED_FONTS } from '@/theme/wrappedTokens'
import { AmbientGlow } from '../AmbientGlow'
import { GlassCard } from '../GlassCard'
import { AnimatedGlowBar, Eyebrow } from '../shared'

function deltaCaption(metric: YearMetricDelta): string {
  if (metric.isNew) return 'New this year'
  if (metric.useAbsolute) {
    const sign = metric.deltaSeconds >= 0 ? '+' : '-'
    return `${sign}${formatDuration(Math.abs(metric.deltaSeconds)).label} vs last year`
  }
  if (metric.pct === null) return ''
  return `${metric.pct > 0 ? '+' : ''}${metric.pct}% vs last year`
}

export const YearOverYearSlide = memo(function YearOverYearSlide({
  stats,
  prevStats,
}: {
  stats: WrappedStats
  prevStats: WrappedStats
}) {
  const yoy = getYearOverYear(stats, prevStats)
  if (!yoy) return null

  const total = yoy.total
  let headline: string
  if (total.pct === null) {
    const sign = total.deltaSeconds >= 0 ? '+' : '-'
    headline = `${sign}${formatDuration(Math.abs(total.deltaSeconds)).label} vs last year`
  } else if (total.pct >= 1) {
    headline = `${total.pct}% MORE WATCHING`
  } else if (total.pct <= -1) {
    headline = `${Math.abs(total.pct)}% LESS WATCHING`
  } else {
    headline = 'SAME AS LAST YEAR'
  }

  const metrics: Array<{ label: string; metric: YearMetricDelta; color: string }> = [
    { label: 'Total', metric: yoy.total, color: WRAPPED_COLORS.amberMid },
    { label: 'Series', metric: yoy.series, color: WRAPPED_COLORS.purpleMid },
    { label: 'Movies', metric: yoy.movies, color: '#38BDF8' },
  ]

  return (
    <View style={styles.root}>
      <AmbientGlow color={WRAPPED_COLORS.purpleMid} size={280} opacity={0.16} style={{ top: 0 }} />

      <View style={styles.headerBlock}>
        <Eyebrow icon="analytics-outline" text="YEAR OVER YEAR" color={WRAPPED_COLORS.amberMid} />
        <View style={styles.yearsRow}>
          <Text style={styles.yearMuted}>{yoy.prevYear}</Text>
          <Ionicons name="arrow-forward" size={20} color={WRAPPED_COLORS.textSecondary} />
          <Text style={styles.yearCurrent}>{stats.year}</Text>
        </View>
        <Text style={styles.headline}>{headline}</Text>
      </View>

      <View style={styles.list}>
        {metrics.map((m, i) => {
          const max = Math.max(m.metric.currentSeconds, m.metric.previousSeconds, 1)
          return (
            <GlassCard key={m.label} padding={14} radius={16}>
              <View style={styles.rowHead}>
                <Text style={styles.metricLabel}>{m.label.toUpperCase()}</Text>
                <Text style={styles.metricValue}>{formatDuration(m.metric.currentSeconds).label}</Text>
              </View>
              <AnimatedGlowBar fraction={m.metric.currentSeconds / max} color={m.color} delay={i * 60} height={8} />
              <View style={{ marginTop: 6 }}>
                <AnimatedGlowBar
                  fraction={m.metric.previousSeconds / max}
                  color="rgba(255,255,255,0.28)"
                  delay={i * 60 + 30}
                  height={6}
                />
              </View>
              <View style={styles.rowFoot}>
                <Text style={styles.prevCaption}>
                  {formatDuration(m.metric.previousSeconds).label} · {yoy.prevYear}
                </Text>
                <Text style={[styles.deltaCaption, { color: m.color }]}>{deltaCaption(m.metric)}</Text>
              </View>
            </GlassCard>
          )
        })}
      </View>

      <Text style={styles.footnote}>
        Compared with your {yoy.prevYear} total of {formatDuration(yoy.total.previousSeconds).label}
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
  yearsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
  },
  yearMuted: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 32,
    color: WRAPPED_COLORS.textSecondary,
  },
  yearCurrent: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 32,
    color: WRAPPED_COLORS.amberStart,
  },
  headline: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 28,
    color: WRAPPED_COLORS.textPrimary,
    marginTop: 6,
  },
  list: {
    width: '100%',
    gap: 12,
  },
  rowHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  metricLabel: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 13,
    letterSpacing: 1.2,
    color: WRAPPED_COLORS.textSecondary,
  },
  metricValue: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 18,
    color: WRAPPED_COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  rowFoot: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  prevCaption: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 11,
    color: WRAPPED_COLORS.textSecondary,
  },
  deltaCaption: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 11,
  },
  footnote: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 12,
    color: WRAPPED_COLORS.textMuted,
    textAlign: 'center',
  },
})
