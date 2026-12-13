// ─── Derived Show Lists Hook — All heavy computation moved out of render ───
// Replaces 10+ useMemo chains in ShowsScreen with a single stable hook

import { useMemo } from 'react'
import { useWatchedEpisodesHistory } from './episodes'
import { useUpcomingEpisodes } from './upcoming'
import { useNewSeasonIds } from './shows'
import { useShowBasicDetails, useSeasonDetails } from './showEnrichment'
import { deriveWatchNextEpisodes, deriveHaventWatchedEpisodes, type NextEpisodeInfo } from './shows'
import type { ShowWithUserData, ShowsListItem, ShowsTabKind, EpisodeCardData } from '@/types'
import { isAired } from '@/utils'

interface UseDerivedShowListsParams {
  shows: ShowWithUserData[] | undefined
  viewMode: 'thumbnail-list' | 'poster-grid'
  activeTab: ShowsTabKind
  haventLimit: number
  isShowsLoading?: boolean
}

interface UseDerivedShowListsResult {
  // Watchlist tab data
  watchListItems: ShowsListItem[]
  watchNextEpisodes: EpisodeCardData[]
  haventWatchedEpisodes: EpisodeCardData[]
  rawWatchNext: NextEpisodeInfo[]
  rawHaventWatched: NextEpisodeInfo[]
  isWatchNextLoading: boolean
  newSeasonIds: string[]
  watchedHistory: ReturnType<typeof useWatchedEpisodesHistory>['data']
  // Upcoming tab data
  upcomingItems: ShowsListItem[]
  upcomingSections: ReturnType<typeof useUpcomingEpisodes>['data']
  upcomingLoading: boolean
  upcomingRefetching: boolean
  refetchUpcoming: ReturnType<typeof useUpcomingEpisodes>['refetch']
  refetchHistory: ReturnType<typeof useWatchedEpisodesHistory>['refetch']
}

const HAVENT_BATCH_SIZE = 20

export function useDerivedShowLists({
  shows,
  viewMode,
  activeTab,
  haventLimit,
  isShowsLoading,
}: UseDerivedShowListsParams): UseDerivedShowListsResult {
  const isGrid = viewMode === 'poster-grid'

  // Data hooks (stable - don't recreate on render)
  const { data: watchedHistory, refetch: refetchHistory } = useWatchedEpisodesHistory()
  const {
    data: upcomingSections,
    isLoading: upcomingLoading,
    isRefetching: upcomingRefetching,
    refetch: refetchUpcoming,
  } = useUpcomingEpisodes()
  const newSeasonIds = useNewSeasonIds(shows)

  // ── Step 1: Raw episode derivations (cheap, sync) ──
  const rawWatchNext = useMemo(() => {
    if (!shows || isGrid) return []
    return deriveWatchNextEpisodes(shows)
  }, [shows, isGrid])

  const rawHaventWatched = useMemo(() => {
    if (!shows || isGrid) return []
    return deriveHaventWatchedEpisodes(shows)
  }, [shows, isGrid])

  // ── Step 2: Build unique TMDb ID pairs for enrichment ──
  const showPairs = useMemo(() => {
    const seen = new Set<number>()
    return [...rawWatchNext, ...rawHaventWatched]
      .filter((ep): ep is NextEpisodeInfo & { tmdbId: number } => ep.tmdbId != null)
      .filter(ep => {
        if (seen.has(ep.tmdbId)) return false
        seen.add(ep.tmdbId)
        return true
      })
      .map(ep => ({ showId: ep.showId, tmdbId: ep.tmdbId }))
  }, [rawWatchNext, rawHaventWatched])

  const episodeNamePairs = useMemo(() => {
    const seen = new Set<string>()
    return [...rawWatchNext, ...rawHaventWatched]
      .filter((ep): ep is NextEpisodeInfo & { tmdbId: number } => ep.tmdbId != null)
      .filter(ep => {
        const key = `${ep.tmdbId}:${ep.seasonNumber}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      .map(ep => ({ showId: ep.showId, tmdbId: ep.tmdbId, seasonNumber: ep.seasonNumber }))
  }, [rawWatchNext, rawHaventWatched])

  // ── Step 3: Stable TMDb enrichment queries (from dedicated hook) ──
  const showQueries = useShowBasicDetails(showPairs)
  const seasonQueries = useSeasonDetails(episodeNamePairs)

  // ── Step 4: Progressive readiness ──
  // We need a way to know if initial shows query is loading
  // This will be passed from the parent component via a ref or we check shows === undefined
  // For now, the parent will pass isShowsLoading separately

  // ── Step 5: Build episode data maps ──
  const episodeDataMap = useMemo(() => {
    const nameMap = new Map<string, string>()
    const airDateMap = new Map<string, string | null>()
    for (let i = 0; i < episodeNamePairs.length; i++) {
      const pair = episodeNamePairs[i]
      const data = seasonQueries[i]?.data
      if (!data) continue
      for (const ep of data.episodes) {
        nameMap.set(`${pair.showId}:${ep.episode_number}`, ep.name)
        airDateMap.set(`${pair.showId}:${ep.episode_number}`, ep.air_date)
      }
    }
    return { nameMap, airDateMap }
  }, [episodeNamePairs, seasonQueries])

  const seasonInfoMap = useMemo(() => {
    const map = new Map<string, Map<number, number>>()
    for (let i = 0; i < showPairs.length; i++) {
      const pair = showPairs[i]
      const data = showQueries[i]?.data
      if (!data?.seasons) continue
      const seasonMap = new Map<number, number>()
      for (const season of data.seasons) {
        if (season.season_number > 0) {
          seasonMap.set(season.season_number, season.episode_count)
        }
      }
      map.set(pair.showId, seasonMap)
    }
    return map
  }, [showPairs, showQueries])

  // ── Step 6: Final enriched episode lists (as EpisodeCardData) ──
  const watchNextEpisodes = useMemo((): EpisodeCardData[] => {
    return rawWatchNext
      .map((ep): EpisodeCardData | null => {
        let sn = ep.seasonNumber
        let en = ep.episodeNumber
        const seasonCounts = seasonInfoMap.get(ep.showId)
        if (seasonCounts) {
          const limit = seasonCounts.get(sn)
          if (limit != null && en > limit) {
            sn = sn + 1
            en = 1
            if (!seasonCounts.has(sn)) return null
          }
        }

        const airDate = episodeDataMap.airDateMap.get(`${ep.showId}:${en}`) ?? null
        const knownAirDate = episodeDataMap.airDateMap.has(`${ep.showId}:${en}`)
        if (knownAirDate && airDate != null && !isAired(airDate)) return null

        return {
          showId: ep.showId,
          showName: ep.showName,
          posterPath: ep.posterPath,
          seasonNumber: sn,
          episodeNumber: en,
          episodeName: episodeDataMap.nameMap.get(`${ep.showId}:${en}`) || null,
          airDate,
          totalEpisodes: ep.totalEpisodes,
          episodesRemaining: ep.episodesRemaining,
          isWatched: false,
          showStatus: ep.showStatus,
        }
      })
      .filter((ep): ep is EpisodeCardData => ep !== null)
  }, [rawWatchNext, episodeDataMap, seasonInfoMap])

  const haventWatchedEpisodes = useMemo((): EpisodeCardData[] => {
    return rawHaventWatched
      .map((ep): EpisodeCardData | null => {
        let sn = ep.seasonNumber
        let en = ep.episodeNumber
        const seasonCounts = seasonInfoMap.get(ep.showId)
        if (seasonCounts) {
          const limit = seasonCounts.get(sn)
          if (limit != null && en > limit) {
            sn = sn + 1
            en = 1
            if (!seasonCounts.has(sn)) return null
          }
        }

        const airDate = episodeDataMap.airDateMap.get(`${ep.showId}:${en}`) ?? null
        const knownAirDate = episodeDataMap.airDateMap.has(`${ep.showId}:${en}`)
        if (knownAirDate && airDate != null && !isAired(airDate)) return null

        return {
          showId: ep.showId,
          showName: ep.showName,
          posterPath: ep.posterPath,
          seasonNumber: sn,
          episodeNumber: en,
          episodeName: episodeDataMap.nameMap.get(`${ep.showId}:${en}`) || null,
          airDate,
          totalEpisodes: ep.totalEpisodes,
          episodesRemaining: ep.episodesRemaining,
          isWatched: false,
          showStatus: ep.showStatus,
        }
      })
      .filter((ep): ep is EpisodeCardData => ep !== null)
  }, [rawHaventWatched, episodeDataMap, seasonInfoMap])

  // ── Step 7: Build flattened watchListItems (complete — parent just renders it) ──
  const isWatchNextLoading = !!isShowsLoading && !shows
  const watchListItems = useMemo(() => {
    if (isGrid) return []

    const items: ShowsListItem[] = []

    // Section: Watch Next — progressive: skeleton while Supabase loads,
    // then optimistic episodes, skeletons briefly if all filtered as future
    items.push({ type: 'section-header', kind: 'watch-next', title: 'WATCH NEXT' })
    if (isWatchNextLoading) {
      items.push({ type: 'skeleton', kind: 'watch-next' })
      items.push({ type: 'skeleton', kind: 'watch-next' })
      items.push({ type: 'skeleton', kind: 'watch-next' })
    } else if (watchNextEpisodes.length > 0) {
      items.push(
        ...watchNextEpisodes.map((ep): ShowsListItem => ({
          type: 'episode',
          sectionKind: 'watch-next',
          data: ep,
        }))
      )
    } else if (rawWatchNext.length > 0) {
      items.push({ type: 'skeleton', kind: 'watch-next' })
      items.push({ type: 'skeleton', kind: 'watch-next' })
    }

    // Section: Watched History
    if (watchedHistory && watchedHistory.length > 0) {
      items.push({ type: 'section-header', kind: 'watched-history', title: 'WATCHED HISTORY' })
      for (const ep of watchedHistory) {
        items.push({ type: 'episode', sectionKind: 'watched-history', data: ep })
      }
    }

    // Section: Haven't Watched (paginated)
    if (haventWatchedEpisodes.length > 0) {
      items.push({ type: 'section-header', kind: 'haven-watched', title: "HAVEN'T WATCHED FOR A WHILE" })
      const visible = haventWatchedEpisodes.slice(0, haventLimit)
      items.push(
        ...visible.map((ep): ShowsListItem => ({
          type: 'episode',
          sectionKind: 'haven-watched',
          data: ep,
        }))
      )
      const remaining = haventWatchedEpisodes.length - haventLimit
      if (remaining > 0) {
        items.push({ type: 'more', kind: 'haven-watched', remaining })
      }
    }

    return items
  }, [watchedHistory, watchNextEpisodes, rawWatchNext.length, haventWatchedEpisodes, isGrid, haventLimit, isWatchNextLoading])

  // ── Step 8: Build upcoming items ──
  const upcomingItems = useMemo(() => {
    if (!upcomingSections || upcomingSections.length === 0) return []

    const items: ShowsListItem[] = []
    for (const section of upcomingSections) {
      items.push({ type: 'section-header', kind: 'upcoming', title: section.title })
      for (const ep of section.episodes) {
        items.push({ type: 'episode', sectionKind: 'upcoming', data: ep })
      }
    }
    return items
  }, [upcomingSections])

  return {
    // Watchlist
    watchListItems,
    watchNextEpisodes,
    haventWatchedEpisodes,
    rawWatchNext,
    rawHaventWatched,
    isWatchNextLoading,
    newSeasonIds,
    watchedHistory,
    // Upcoming
    upcomingItems,
    upcomingSections,
    upcomingLoading,
    upcomingRefetching,
    refetchUpcoming,
    refetchHistory,
  }
}