// ─── Show Enrichment Hook — Stable TMDb queries for episode name/season data ───
// Moved out of render cycle to prevent continuous query recreation

import { useQueries } from '@tanstack/react-query'
import { getShowBasicDetails, getSeasonDetails } from '@/lib/tmdb'

export interface ShowPair {
  showId: string
  tmdbId: number
}

export interface EpisodeNamePair {
  showId: string
  tmdbId: number
  seasonNumber: number
}

/**
 * Stable hook for fetching show basic details (season episode counts)
 * Called with stable showPairs array - query keys don't change between renders
 */
export function useShowBasicDetails(showPairs: ShowPair[]) {
  return useQueries({
    queries: showPairs.map(pair => ({
      queryKey: ['tmdb', 'show-basic', pair.tmdbId] as const,
      queryFn: () => getShowBasicDetails(pair.tmdbId),
      staleTime: 1000 * 60 * 60, // 1 hour
      gcTime: 1000 * 60 * 60 * 24 * 7, // 7 days
      retry: 1,
      enabled: showPairs.length > 0,
    })),
  })
}

/**
 * Stable hook for fetching season details (episode names + air dates)
 * Called with stable episodeNamePairs array
 */
export function useSeasonDetails(episodeNamePairs: EpisodeNamePair[]) {
  return useQueries({
    queries: episodeNamePairs.map(pair => ({
      queryKey: ['tmdb', 'season-details', pair.tmdbId, pair.seasonNumber] as const,
      queryFn: () => getSeasonDetails(pair.tmdbId, pair.seasonNumber),
      staleTime: 1000 * 60 * 60, // 1 hour
      gcTime: 1000 * 60 * 60 * 24 * 7, // 7 days
      retry: 1,
      enabled: episodeNamePairs.length > 0,
    })),
  })
}