// ─── Wrapped breakdown — detail page behind the finale CTA ───

import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@/contexts/ThemeContext'
import { useWrappedStats } from '@/lib/queries/wrapped'
import { formatDuration, formatMinutes, getReliableBiggestDay, wrappedYearFor } from '@/lib/wrapped/logic'
import { BigValue, PeriodBarChart, RankedListItem, StatBlock } from '@/components/stats'
import SkeletonBlock from '@/components/skeletons/SkeletonBlock'
import { hapticLight } from '@/utils/haptics'
import { useAppStore, selectWallpaperActive } from '@/stores/appStore'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function shortDate(isoLike: string): string {
  const m = isoLike.slice(0, 10).split('-')
  if (m.length !== 3) return isoLike
  return `${MONTHS[Number(m[1]) - 1] ?? ''} ${Number(m[2])}`
}

function DetailRow({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme()
  return (
    <View style={styles.detailRow}>
      <Text style={[styles.detailLabel, { color: colors.onSurfaceVariant }]}>{label}</Text>
      <Text style={[styles.detailValue, { color: colors.onSurface }]}>{value}</Text>
    </View>
  )
}

export default function WrappedStatsScreen() {
  const { colors } = useTheme()
  const wallpaperActive = useAppStore(selectWallpaperActive)
  const insets = useSafeAreaInsets()
  const year = wrappedYearFor()
  const { data: stats, isLoading, isError, refetch } = useWrappedStats(year)

  const goBack = () => {
    hapticLight()
    if (router.canGoBack()) router.back()
    else router.replace('/(tabs)/profile')
  }

  const header = (
    <View style={styles.header}>
      <Pressable
        onPress={goBack}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Go back"
        style={styles.iconBtn}
      >
        <Ionicons name="chevron-back" size={24} color={colors.onSurfaceVariant} />
      </Pressable>
      <Text style={[styles.headerTitle, { color: colors.onSurface }]}>{year} breakdown</Text>
      <View style={styles.iconBtn} />
    </View>
  )

  if (isLoading) {
    return (
      <View
        style={[
          styles.container,
          { backgroundColor: wallpaperActive ? 'transparent' : colors.background, paddingTop: insets.top + 12 },
        ]}
      >
        {header}
        <SkeletonBlock width="100%" height={120} borderRadius={16} style={{ marginTop: 20 }} />
        <SkeletonBlock width="100%" height={200} borderRadius={16} style={{ marginTop: 16 }} />
        <SkeletonBlock width="100%" height={160} borderRadius={16} style={{ marginTop: 16 }} />
      </View>
    )
  }

  if (isError || !stats) {
    return (
      <View
        style={[
          styles.container,
          { backgroundColor: wallpaperActive ? 'transparent' : colors.background, paddingTop: insets.top + 12 },
        ]}
      >
        {header}
        <View style={styles.centerState}>
          <Ionicons name="alert-circle-outline" size={48} color={colors.error} />
          <Text style={[styles.stateTitle, { color: colors.onSurface }]}>
            {`Couldn't load your ${year} breakdown.`}
          </Text>
          <Pressable
            onPress={() => {
              hapticLight()
              refetch()
            }}
            accessibilityRole="button"
            accessibilityLabel="Retry loading breakdown"
            style={({ pressed }) => [
              styles.cta,
              { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Text style={[styles.ctaText, { color: colors.onPrimary }]}>Try again</Text>
          </Pressable>
        </View>
      </View>
    )
  }

  const totalHours = Math.round(stats.totals.total_seconds / 3600)
  const topShow = stats.top_shows[0]
  const topGenre = stats.genres[0]
  const biggest = getReliableBiggestDay(stats)

  const detailRows: Array<[string, string]> = [
    [
      'Series time',
      `${formatDuration(stats.totals.series_seconds).label} · ${formatMinutes(formatDuration(stats.totals.series_seconds).totalMinutes)} min`,
    ],
    [
      'Movie time',
      `${formatDuration(stats.totals.movie_seconds).label} · ${formatMinutes(formatDuration(stats.totals.movie_seconds).totalMinutes)} min`,
    ],
    ['Episodes', String(stats.totals.episode_count)],
    ['Films', String(stats.totals.movie_count)],
    ...(stats.movies.theater_count && stats.movies.theater_count > 0
      ? ([
          [
            'In theaters',
            `${stats.movies.theater_count} film${stats.movies.theater_count === 1 ? '' : 's'} (${stats.movies.theater_pct ?? 0}%)`,
          ],
        ] as Array<[string, string]>)
      : []),
    ['Shows', String(stats.totals.show_count)],
    ['Active days', String(stats.totals.active_days)],
    ['Top series', topShow ? `${topShow.name} - ${formatDuration(topShow.seconds).label}` : '-'],
    ...(stats.platforms && stats.platforms.length > 0
      ? ([
          [
            'Top OTT',
            `${stats.platforms[0].platform} - ${formatDuration(stats.platforms[0].seconds).label}`,
          ],
        ] as Array<[string, string]>)
      : []),
    ['Top genre', topGenre ? `${topGenre.genre} - ${topGenre.pct}%` : '-'],
    [
      'Biggest day',
      biggest ? `${formatDuration(biggest.seconds).label} - ${shortDate(biggest.date)}` : '-',
    ],
    ['Longest streak', `${stats.persona_signals.longest_streak_days} days`],
  ]

  return (
    <ScrollView
      style={{ backgroundColor: wallpaperActive ? 'transparent' : colors.background }}
      contentContainerStyle={[
        styles.scrollContent,
        { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {header}

      {stats.totals.total_seconds === 0 ? (
        <View style={styles.centerState}>
          <Ionicons name="film-outline" size={48} color={colors.primary} />
          <Text style={[styles.stateTitle, { color: colors.onSurface }]}>
            No watches logged in {year} yet.
          </Text>
        </View>
      ) : (
        <>
          <View style={styles.section}>
            <StatBlock title={`${year} at a glance`} subtitle="Series and movies combined">
              <BigValue
                primaryCount={stats.totals.episode_count + stats.totals.movie_count}
                primaryUnit="titles"
                days={Math.floor(stats.totals.total_seconds / 86400)}
                hours={totalHours % 24}
                recentSubline={`${formatDuration(stats.totals.series_seconds).label} series · ${formatDuration(stats.totals.movie_seconds).label} movies`}
              />
            </StatBlock>
          </View>

          <View style={styles.section}>
            <StatBlock title="Monthly hours" subtitle="Every month of the year">
              <PeriodBarChart
                data={stats.monthly.map((m) => ({
                  label: MONTHS[m.month - 1] ?? String(m.month),
                  value: Math.round(m.seconds / 360) / 10,
                }))}
                height={140}
                maxLabelInterval={1}
              />
            </StatBlock>
          </View>

          {stats.top_shows.length > 0 ? (
            <View style={styles.section}>
              <StatBlock title="Top series" subtitle="By hours watched">
                {stats.top_shows.map((s, i) => (
                  <RankedListItem
                    key={s.show_id}
                    label={s.name}
                    value={Math.round(s.seconds / 3600)}
                    maxValue={Math.round((topShow?.seconds ?? 0) / 3600)}
                    suffix="h"
                    rank={i + 1}
                    barColor={colors.primary}
                  />
                ))}
              </StatBlock>
            </View>
          ) : null}

          {stats.genres.length > 0 ? (
            <View style={styles.section}>
              <StatBlock title="Top genres" subtitle="Share of hours">
                {stats.genres.map((g, i) => (
                  <RankedListItem
                    key={g.genre}
                    label={g.genre}
                    value={g.pct}
                    maxValue={100}
                    suffix="%"
                    rank={i + 1}
                    barColor={colors.tertiary}
                  />
                ))}
              </StatBlock>
            </View>
          ) : null}

          <View style={styles.section}>
            <StatBlock title="The detail" subtitle="Minutes, counts, and records">
              {detailRows.map(([label, value]) => (
                <DetailRow key={label} label={label} value={value} />
              ))}
            </StatBlock>
          </View>
        </>
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 20,
  },
  scrollContent: {
    paddingHorizontal: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    fontFamily: 'Inter',
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
  },
  section: {
    marginTop: 16,
  },
  centerState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
    paddingHorizontal: 24,
  },
  stateTitle: {
    fontFamily: 'Inter',
    fontSize: 19,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 18,
  },
  cta: {
    marginTop: 24,
    borderRadius: 24,
    paddingVertical: 13,
    paddingHorizontal: 26,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaText: {
    fontFamily: 'Inter',
    fontSize: 15,
    fontWeight: '700',
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    paddingVertical: 7,
  },
  detailLabel: {
    fontFamily: 'Inter',
    fontSize: 13,
    fontWeight: '600',
  },
  detailValue: {
    fontFamily: 'Inter',
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
})
