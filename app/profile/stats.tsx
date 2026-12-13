// ─── Statistics — TV Time-style redesign ───

import { useState, useMemo } from 'react'
import {
  View,
  Text,
  ScrollView,
  Pressable,
  ActivityIndicator,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { hapticLight } from '@/utils/haptics'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@/contexts/ThemeContext'
import { useAppStore, selectWallpaperActive } from '@/stores/appStore'
import {
  useTabCounts,
  useWeeklyWatch,
  useMarathons,
  useUpcomingEpisodes,
  useCatchUpRate,
  useTimeToWatchHours,
  useFutureWatchTimeBars,
  useProjectedFinishDate,
  useWatchTimeBreakdown,
  useOttPlatformStats,
  useRemainingCounts,
} from '@/lib/queries/stats'
import { useFriendLeaderboard } from '@/lib/queries/friends'
import {
  StatBlock,
  SegmentedToggle,
  PeriodTabs,
  PeriodBarChart,
  BigValue,
  MarathonRow,
  UpcomingList,
  StatsPageSkeleton,
} from '@/components/stats'
import type { TabKind } from '@/components/stats'
import type { MarathonData } from '@/components/stats'
import type { UpcomingItem } from '@/components/stats'

const SIDE_OFFSET = 20
const CONTENT_GAP = 16

function formatNumber(n: number): string {
  return n.toLocaleString('en-US')
}

// ── Main Screen ──

export default function StatsScreen() {
  const insets = useSafeAreaInsets()
  const { colors } = useTheme()
  const wallpaperActive = useAppStore(selectWallpaperActive)
  const [tab, setTab] = useState<TabKind>('shows')

  // ── All data queries ──
  const { data: watchTime, isLoading: watchTimeLoading } = useWatchTimeBreakdown()
  const { data: tabCounts, isLoading: tabCountsLoading } = useTabCounts()
  const period = useAppStore((s) => s.statsPeriod)

  // Weekly data (for hero + total + charts)
  const { data: weeklyHours, isLoading: weeklyHoursLoading } = useWeeklyWatch(tab, 'hours', period)
  const { data: weeklyCounts, isLoading: weeklyCountsLoading } = useWeeklyWatch(tab, 'count', period)

  // Tab-specific queries
  const { data: marathons } = useMarathons()
  const { data: upcoming } = useUpcomingEpisodes()
  const { data: catchUp } = useCatchUpRate(tab)
  const { data: timeToWatch } = useTimeToWatchHours(tab)
  const { data: futureBars } = useFutureWatchTimeBars()
  const { data: finishDate } = useProjectedFinishDate(tab)
  const { data: ottPlatforms } = useOttPlatformStats()
  const { data: leaderboard } = useFriendLeaderboard(30)
  const { data: remaining } = useRemainingCounts(tab)



  // Upcoming chart data (bucketed by week)
  const upcomingChartData = useMemo(() => {
    if (!upcoming || upcoming.length === 0) return []
    const weekMap = new Map<string, number>()
    const now = new Date()
    for (let w = 0; w < 12; w++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + w * 7)
      const weekId = `${d.getFullYear()}-W${String(Math.ceil((d.getTime() - new Date(d.getFullYear(), 0, 1).getTime()) / 604800000)).padStart(2, '0')}`
      weekMap.set(weekId, 0)
    }
    for (const ep of upcoming) {
      const epItem = ep as UpcomingItem
      const parsed = new Date(epItem.dateLabel)
      if (!isNaN(parsed.getTime())) {
        const weekId = `${parsed.getFullYear()}-W${String(Math.ceil((parsed.getTime() - new Date(parsed.getFullYear(), 0, 1).getTime()) / 604800000)).padStart(2, '0')}`
        weekMap.set(weekId, (weekMap.get(weekId) ?? 0) + 1)
      }
    }
    return Array.from(weekMap.entries())
      .filter(([_, v]) => v > 0)
      .slice(0, 12)
      .map(([label, value]) => ({ label: `W${label.slice(-2)}`, value }))
  }, [upcoming])

  // ── Derived values ──

  const isLoading = watchTimeLoading || tabCountsLoading

  const tabLabel = tab === 'shows' ? 'shows' : 'movies'
  const tabUnit = tab === 'shows' ? 'episodes' : 'movies'

  // Hero values
  const heroBigValue = useMemo(() => {
    if (!watchTime) return null
    if (tab === 'shows') {
      const totalHours = watchTime.showHours
      return {
        primaryCount: watchTime.showEpisodes,
        primaryUnit: 'episodes',
        days: Math.floor(totalHours / 24),
        hours: totalHours % 24,
      }
    } else {
      const totalHours = watchTime.movieHours
      return {
        primaryCount: watchTime.movieCount,
        primaryUnit: 'movies',
        days: Math.floor(totalHours / 24),
        hours: totalHours % 24,
      }
    }
  }, [watchTime, tab])

  // Recent subline: from the first weekly bucket (most recent period)
  const recentSubline = useMemo(() => {
    if (!weeklyHours || weeklyHours.length === 0) return undefined
    const first = weeklyHours[0]
    if (first.value <= 0) return `0 hours in the last 7 days`
    return `${formatNumber(Math.round(first.value))} hours in the last ${period === 'week' ? '7 days' : 'month'}`
  }, [weeklyHours, period])

  // Total count all-time for the "Total X watched" block
  const allTimeTotal = useMemo(() => {
    if (!watchTime) return 0
    return tab === 'shows' ? watchTime.showEpisodes : watchTime.movieCount
  }, [watchTime, tab])

  // Recent count: from first bucket
  const recentCount = useMemo(() => {
    if (!weeklyCounts || weeklyCounts.length === 0) return 0
    return weeklyCounts[0].value
  }, [weeklyCounts])

  const isRemainingEmpty = remaining?.count === 0 || remaining === undefined
  const isCatchUpEmpty = catchUp?.ratePerWeek === undefined || catchUp.ratePerWeek <= 0
  const formattedFinishDate = useMemo(() => {
    if (!finishDate) return null
    const d = new Date(finishDate)
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
  }, [finishDate])

  // ── Loading state ──
  if (isLoading) return <StatsPageSkeleton />

  return (
    <View style={{ flex: 1, backgroundColor: wallpaperActive ? 'transparent' : colors.background }}>
      {/* ── Header ── */}
      <View
        style={{
          paddingTop: insets.top + 12,
          paddingBottom: 12,
          paddingHorizontal: SIDE_OFFSET,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <Pressable
          onPress={() => {
            hapticLight()
            router.back()
          }}
          hitSlop={8}
        >
          <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
        </Pressable>
        <Text
          style={{
            fontFamily: 'Inter',
            fontSize: 18,
            fontWeight: '600',
            color: colors.onSurface,
            flex: 1,
          }}
        >
          Statistics
        </Text>
      </View>

      {/* ── Tab Switch ── */}
      <View style={{ paddingHorizontal: SIDE_OFFSET, marginBottom: CONTENT_GAP }}>
        <SegmentedToggle value={tab} onChange={setTab} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: SIDE_OFFSET,
          paddingBottom: insets.bottom + 40,
          gap: CONTENT_GAP,
        }}
      >
        {/* ══════════════════════════════════════════
            1. Hero — Time spent watching
            ══════════════════════════════════════════ */}
        <StatBlock
          title={`Time spent watching ${tabLabel}`}
          headerRight={<PeriodTabs />}
        >
          {heroBigValue && (
            <BigValue
              primaryCount={heroBigValue.primaryCount}
              primaryUnit={heroBigValue.primaryUnit}
              days={heroBigValue.days}
              hours={heroBigValue.hours}
              recentSubline={recentSubline}
            />
          )}
          {weeklyHoursLoading ? (
            <View style={{ height: 120, justifyContent: 'center', alignItems: 'center' }}>
              <ActivityIndicator size="small" color={colors.primary} />
            </View>
          ) : (
            <PeriodBarChart
              data={weeklyHours ?? []}
              height={100}
              maxLabelInterval={1}
            />
          )}
        </StatBlock>

        {/* ══════════════════════════════════════════
            2. Total watched
            ══════════════════════════════════════════ */}
        <StatBlock title={`Total ${tabLabel} watched`}>
          <Text
            style={{
              fontFamily: 'Inter',
              fontSize: 28,
              fontWeight: '700',
              color: colors.onSurface,
              lineHeight: 34,
            }}
          >
            {formatNumber(allTimeTotal)}
          </Text>
          {recentCount > 0 && (
            <Text
              style={{
                fontFamily: 'Inter',
                fontSize: 11,
                fontWeight: '500',
                color: colors.secondary,
                marginTop: 2,
                marginBottom: 12,
                letterSpacing: 0.4,
                textTransform: 'uppercase',
              }}
            >
              {formatNumber(Math.round(recentCount))} in the last {period === 'week' ? '7 days' : 'month'}
            </Text>
          )}
          {weeklyCountsLoading ? (
            <View style={{ height: 80, justifyContent: 'center', alignItems: 'center' }}>
              <ActivityIndicator size="small" color={colors.primary} />
            </View>
          ) : (
            <PeriodBarChart
              data={weeklyCounts ?? []}
              height={80}
              maxLabelInterval={1}
            />
          )}
        </StatBlock>

        {/* ══════════════════════════════════════════
            3. Added counts
            ══════════════════════════════════════════ */}
        <StatBlock title={`Added ${tabLabel}`}>
          <Text
            style={{
              fontFamily: 'Inter',
              fontSize: 28,
              fontWeight: '700',
              color: colors.onSurface,
              lineHeight: 34,
            }}
          >
            {tab === 'shows'
              ? formatNumber(tabCounts?.showsAdded ?? 0)
              : formatNumber(tabCounts?.moviesAdded ?? 0)}
          </Text>
          <Text
            style={{
              fontFamily: 'Inter',
              fontSize: 11,
              fontWeight: '500',
              color: colors.secondary,
              marginTop: 2,
              letterSpacing: 0.4,
              textTransform: 'uppercase',
            }}
          >
            Total {tabLabel} in your library
          </Text>
        </StatBlock>

        {/* ══════════════════════════════════════════
            3b. Theater vs OTT — Movies only
            ══════════════════════════════════════════ */}
        {tab === 'movies' && (
          <StatBlock
            title="Where you watched"
            empty={!watchTime || watchTime.movieCount === 0}
            emptyMessage="Mark movies watched to track theater vs OTT"
          >
            {watchTime && watchTime.movieCount > 0 && (
              <>
                <Text
                  style={{
                    fontFamily: 'Inter',
                    fontSize: 28,
                    fontWeight: '700',
                    color: colors.onSurface,
                    lineHeight: 34,
                  }}
                >
                  {formatNumber(watchTime.theaterMovies)}{' '}
                  <Text style={{ fontSize: 16, fontWeight: '600', color: colors.primary }}>
                    in theaters
                  </Text>
                </Text>
                <Text
                  style={{
                    fontFamily: 'Inter',
                    fontSize: 11,
                    fontWeight: '500',
                    color: colors.secondary,
                    marginTop: 2,
                    marginBottom: 14,
                    letterSpacing: 0.4,
                    textTransform: 'uppercase',
                  }}
                >
                  {Math.round((100 * watchTime.theaterMovies) / watchTime.movieCount)}% theater ·{' '}
                  {formatNumber(watchTime.notTheaterMovies)} not theater
                </Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {[
                    { label: 'Theater', value: watchTime.theaterMovies, highlight: true },
                    { label: 'OTT', value: watchTime.ottMovies, highlight: false },
                    {
                      label: 'Home / Other',
                      value: Math.max(0, watchTime.notTheaterMovies - watchTime.ottMovies),
                      highlight: false,
                    },
                  ].map((item) => (
                    <View
                      key={item.label}
                      style={{
                        flex: 1,
                        paddingVertical: 10,
                        paddingHorizontal: 10,
                        borderRadius: 12,
                        backgroundColor: item.highlight
                          ? 'rgba(208, 188, 255, 0.14)'
                          : colors.surfaceContainerHighest,
                        alignItems: 'center',
                        gap: 2,
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: 'Inter',
                          fontSize: 18,
                          fontWeight: '700',
                          color: item.highlight ? colors.primary : colors.onSurface,
                        }}
                      >
                        {formatNumber(item.value)}
                      </Text>
                      <Text
                        style={{
                          fontFamily: 'Inter',
                          fontSize: 11,
                          fontWeight: '600',
                          color: colors.onSurfaceVariant,
                        }}
                      >
                        {item.label}
                      </Text>
                    </View>
                  ))}
                </View>
              </>
            )}
          </StatBlock>
        )}



        {/* ══════════════════════════════════════════
             5. Biggest marathons — Shows only
             ══════════════════════════════════════════ */}
        {tab === 'shows' && (
          <StatBlock
            title="Biggest marathons"
            empty={!marathons || marathons.length === 0}
            emptyMessage="Not enough data for marathons"
          >
            {marathons && marathons.length > 0 && (
              <View style={{ marginTop: 4 }}>
                {marathons.map((m, idx) => (
                  <MarathonRow key={idx} marathon={m as MarathonData} />
                ))}
              </View>
            )}
          </StatBlock>
        )}

        {/* ══════════════════════════════════════════
             5b. Most-Watched OTT Platforms (Shows or OTT Movies)
             ══════════════════════════════════════════ */}
        {(() => {
          const list =
            tab === 'shows' ? (ottPlatforms?.seriesTop ?? []) : (ottPlatforms?.moviesTop ?? [])
          const maxSecs =
            list.length > 0
              ? Math.max(...list.map((p) => (tab === 'shows' ? p.showSeconds : p.movieSeconds)), 1)
              : 1
          const topItem = list[0]
          return (
            <StatBlock
              title={tab === 'shows' ? 'Top streaming platforms' : 'Top OTT platforms'}
              empty={list.length === 0}
              emptyMessage={
                tab === 'shows'
                  ? 'Watch episodes from shows in your library to see top networks'
                  : 'Mark watched movies as OTT (or pick a platform) to see top OTTs'
              }
            >
              {topItem && (
                <View style={{ gap: 10 }}>
                  <View>
                    <Text
                      style={{
                        fontFamily: 'Inter',
                        fontSize: 22,
                        fontWeight: '700',
                        color: colors.primary,
                      }}
                    >
                      {topItem.platform}
                    </Text>
                    <Text
                      style={{
                        fontFamily: 'Inter',
                        fontSize: 11,
                        fontWeight: '500',
                        color: colors.secondary,
                        textTransform: 'uppercase',
                        letterSpacing: 0.4,
                        marginTop: 2,
                      }}
                    >
                      #1 {tab === 'shows' ? 'series' : 'OTT movie'} platform ·{' '}
                      {Math.round(
                        (tab === 'shows' ? topItem.showSeconds : topItem.movieSeconds) / 3600
                      )}
                      h
                    </Text>
                  </View>

                  <View style={{ gap: 8 }}>
                    {list.map((p) => {
                      const secs = tab === 'shows' ? p.showSeconds : p.movieSeconds
                      const hrs = Math.round(secs / 3600)
                      const count = tab === 'shows' ? p.showCount : p.movieCount
                      const pct = Math.max(8, Math.round((secs / maxSecs) * 100))
                      return (
                        <View key={p.platform} style={{ gap: 4 }}>
                          <View
                            style={{
                              flexDirection: 'row',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                            }}
                          >
                            <Text
                              style={{
                                fontFamily: 'Inter',
                                fontSize: 13,
                                fontWeight: '600',
                                color: colors.onSurface,
                              }}
                            >
                              {p.platform}
                            </Text>
                            <Text
                              style={{
                                fontFamily: 'Inter',
                                fontSize: 12,
                                color: colors.onSurfaceVariant,
                              }}
                            >
                              {hrs}h · {count} {tab === 'shows' ? (count === 1 ? 'show' : 'shows') : (count === 1 ? 'film' : 'films')}
                            </Text>
                          </View>
                          <View
                            style={{
                              height: 6,
                              borderRadius: 999,
                              backgroundColor: colors.surfaceContainerHighest,
                              overflow: 'hidden',
                            }}
                          >
                            <View
                              style={{
                                width: `${pct}%`,
                                height: '100%',
                                borderRadius: 999,
                                backgroundColor: colors.primary,
                              }}
                            />
                          </View>
                        </View>
                      )
                    })}
                  </View>
                </View>
              )}
            </StatBlock>
          )
        })()}

        {/* ══════════════════════════════════════════
            6. Remaining
            ══════════════════════════════════════════ */}
        <StatBlock
          title={`Remaining ${tabUnit}`}
          empty={isRemainingEmpty}
          emptyMessage={`No ${tabUnit} left to watch`}
        >
          <Text
            style={{
              fontFamily: 'Inter',
              fontSize: 28,
              fontWeight: '700',
              color: colors.onSurface,
              lineHeight: 34,
            }}
          >
            {formatNumber(remaining?.count ?? 0)}
          </Text>
          <Text
            style={{
              fontFamily: 'Inter',
              fontSize: 11,
              fontWeight: '500',
              color: colors.secondary,
              marginTop: 2,
              letterSpacing: 0.4,
              textTransform: 'uppercase',
            }}
          >
            {tabUnit} still in your queue
          </Text>
        </StatBlock>

        {/* ══════════════════════════════════════════
            7. Upcoming episodes — Shows only
            ══════════════════════════════════════════ */}
        {tab === 'shows' && (
          <StatBlock
            title="Upcoming episodes"
            empty={!upcoming || upcoming.length === 0}
            emptyMessage="No upcoming episodes found"
          >
            {upcoming && upcoming.length > 0 && (
              <>
                <UpcomingList items={upcoming as UpcomingItem[]} limit={5} />
                {/* Also show a weekly bar chart of upcoming */}
                {upcomingChartData.length > 0 && (
                  <View style={{ marginTop: 4 }}>
                    <PeriodBarChart data={upcomingChartData} height={80} maxLabelInterval={2} />
                  </View>
                )}
              </>
            )}
          </StatBlock>
        )}

        {/* ══════════════════════════════════════════
            8. Catch-up rate
            ══════════════════════════════════════════ */}
        <StatBlock
          title="How fast are you catching up?"
          empty={isCatchUpEmpty}
          emptyMessage="Not enough watch data yet"
        >
          {catchUp && catchUp.ratePerWeek > 0 && (
            <>
              <Text
                style={{
                  fontFamily: 'Inter',
                  fontSize: 28,
                  fontWeight: '700',
                  color: colors.onSurface,
                  lineHeight: 34,
                }}
              >
                {catchUp.ratePerWeek.toFixed(2)} {catchUp.unit}/week
              </Text>
              <Text
                style={{
                  fontFamily: 'Inter',
                  fontSize: 11,
                  fontWeight: '500',
                  color: colors.secondary,
                  marginTop: 2,
                  letterSpacing: 0.4,
                  textTransform: 'uppercase',
                }}
              >
                Based on your activity in the last 60 days
              </Text>
            </>
          )}
        </StatBlock>

        {/* ══════════════════════════════════════════
            9. Time to watch
            ══════════════════════════════════════════ */}
        <StatBlock title="Time to watch">
          <Text
            style={{
              fontFamily: 'Inter',
              fontSize: 28,
              fontWeight: '700',
              color: colors.onSurface,
              lineHeight: 34,
            }}
          >
            {formatNumber(timeToWatch ?? 0)} hours
          </Text>
          <Text
            style={{
              fontFamily: 'Inter',
              fontSize: 11,
              fontWeight: '500',
              color: colors.secondary,
              marginTop: 2,
              letterSpacing: 0.4,
              textTransform: 'uppercase',
            }}
          >
            Estimated time to finish your queue
          </Text>
        </StatBlock>

        {/* ══════════════════════════════════════════
            10. Future watch time — Movies only
            ══════════════════════════════════════════ */}
        {tab === 'movies' && (
          <StatBlock
            title="Future watch time"
            empty={!futureBars || futureBars.length === 0 || futureBars.every((b) => b.value === 0)}
            emptyMessage="No projected data yet"
          >
            {futureBars && futureBars.length > 0 && (
              <PeriodBarChart
                data={futureBars.map((b) => ({ label: b.label, value: b.value }))}
                height={100}
                maxLabelInterval={2}
                showTotal
                totalLabel="Projected monthly watch hours"
              />
            )}
          </StatBlock>
        )}

        {/* ══════════════════════════════════════════
            11. Projected finish date
            ══════════════════════════════════════════ */}
        <StatBlock
          title={`When will you catch up on your ${tabLabel}?`}
          empty={!finishDate}
          emptyMessage="Not enough data to calculate"
        >
          {finishDate && formattedFinishDate && (
            <>
              <Text
                style={{
                  fontFamily: 'Inter',
                  fontSize: 28,
                  fontWeight: '700',
                  color: colors.onSurface,
                  lineHeight: 34,
                }}
              >
                {formattedFinishDate}
              </Text>
              <Text
                style={{
                  fontFamily: 'Inter',
                  fontSize: 11,
                  fontWeight: '500',
                  color: colors.secondary,
                  marginTop: 2,
                  letterSpacing: 0.4,
                  textTransform: 'uppercase',
                }}
              >
                Based on your current watch rate
              </Text>
            </>
          )}
        </StatBlock>

        {/* ══════════════════════════════════════════
            12. Friends Leaderboard (Last 30 Days)
            ══════════════════════════════════════════ */}
        {leaderboard && leaderboard.length > 1 && (
          <StatBlock title="Friends leaderboard (30 days)">
            <View style={{ gap: 10 }}>
              {leaderboard.map((entry, idx) => (
                <Pressable
                  key={entry.user_id}
                  onPress={() => {
                    if (!entry.is_me) {
                      hapticLight()
                      router.push(`/friends/${entry.user_id}` as any)
                    }
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    paddingVertical: 8,
                    paddingHorizontal: 10,
                    borderRadius: 12,
                    backgroundColor: entry.is_me
                      ? 'rgba(208, 188, 255, 0.12)'
                      : 'rgba(255,255,255,0.03)',
                  }}
                >
                  <Text
                    style={{
                      fontFamily: 'Inter',
                      fontSize: 14,
                      fontWeight: '700',
                      width: 24,
                      color: idx === 0 ? colors.primary : colors.onSurfaceVariant,
                    }}
                  >
                    #{idx + 1}
                  </Text>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        fontFamily: 'Inter',
                        fontSize: 14,
                        fontWeight: entry.is_me ? '700' : '600',
                        color: colors.onSurface,
                      }}
                    >
                      {entry.is_me ? `You (@${entry.username})` : `@${entry.username}`}
                    </Text>
                    <Text
                      style={{
                        fontFamily: 'Inter',
                        fontSize: 11,
                        color: colors.onSurfaceVariant,
                      }}
                    >
                      {entry.episodes} eps · {entry.movies} movies
                    </Text>
                  </View>
                  <Text
                    style={{
                      fontFamily: 'Inter',
                      fontSize: 15,
                      fontWeight: '700',
                      color: colors.primary,
                    }}
                  >
                    {entry.hours}h
                  </Text>
                </Pressable>
              ))}
            </View>
          </StatBlock>
        )}
      </ScrollView>
    </View>
  )
}
