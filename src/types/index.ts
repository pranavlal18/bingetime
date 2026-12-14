// ─── BingeTime Type Definitions ───

// ── Shows ──
export interface Show {
  id: string
  tmdb_id: number | null
  tvdb_id: number
  name: string
  status: string | null
  poster_path: string | null
  total_episodes: number | null
  last_air_date: string | null
  average_runtime: number | null // in seconds
  genres: string[] | null // Add genres here
  primary_network?: string | null
}

export interface Season {
  id: string
  show_id: string
  season_number: number
  episode_count: number
}

export interface Episode {
  id: string
  show_id: string
  season_number: number
  episode_number: number
  air_date: string | null
  name: string | null
  still_path: string | null
}

// ── User Data ──
export interface UserShow {
  show_id: string
  is_following: boolean
  is_favorited: boolean
  is_watchlist: boolean
  /** Set when the user stopped watching; is_watchlist is false while this is set */
  stopped_at?: string | null
  episodes_seen: number
  last_watched_episode_data: {
    episode_id?: string
    season_number?: number
    episode_number?: number
    watched_at?: string
    updated_at?: string
  } | null
  created_at?: string
  favorited_at: string | null // Add favorited_at
}

export interface ShowWithUserData extends Show {
  episodes_seen: number
  is_following: boolean
  is_favorited: boolean
  is_watchlist: boolean
  stopped_at?: string | null
  last_watched_episode_data: UserShow['last_watched_episode_data']
  created_at: string | null
  next_air_episode: NextAirEpisode | null
}

export interface NextAirEpisode {
  season_number: number
  episode_number: number
  name: string | null
  air_date: string
}

export interface UserEpisode {
  id?: string
  show_id?: string
  season_number: number
  episode_number: number
  watched: boolean
  watched_at: string | null
}

// ── Movies ──
export interface Movie {
  id: string
  tmdb_id: number | null
  title: string
  release_date: string | null
  runtime: number | null
  poster_path: string | null
  genres: string[] | null
}

export type WatchMedium = 'theater' | 'ott' | 'home'

export interface UserMovie {
  movie_id: string
  watched: boolean
  watched_at: string | null
  watch_medium?: WatchMedium | null
  ott_platform?: string | null
  is_watchlist: boolean
  is_favorited: boolean
}

// ── Lists ──
export interface List {
  id: string
  name: string
  description: string | null
  item_ids: string[]
}

// ── TMDb API Responses ──
export interface TMDbFindResponse {
  tv_results: Array<{
    id: number
    name: string
    poster_path: string | null
    overview: string | null
    first_air_date: string | null
  }>
  movie_results: Array<{
    id: number
    title: string
    poster_path: string | null
    overview: string | null
    release_date: string | null
  }>
}

export interface TMDbSearchResponse {
  results: Array<{
    id: number
    title?: string
    name?: string
    poster_path: string | null
    release_date?: string
    first_air_date?: string
    overview: string | null
    media_type?: 'tv' | 'movie'
    genre_ids?: number[]
  }>
}

export interface TMDbExternalIds {
  tvdb_id?: number
  imdb_id?: string
}

export interface TMDbMovieDetails {
  id: number
  title: string
  poster_path: string | null
  backdrop_path: string | null
  overview: string | null
  release_date: string | null
  runtime: number | null
  genres?: Array<{ id: number; name: string }>
  production_companies?: Array<{
    id: number
    name: string
    logo_path: string | null
  }>
}

export interface TMDbSeasonDetails {
  id: number
  season_number: number
  name: string
  overview: string | null
  poster_path: string | null
  air_date: string | null
  episodes: Array<{
    id: number
    episode_number: number
    name: string
    overview: string | null
    air_date: string | null
    still_path: string | null
    vote_average: number
  }>
}

export interface TMDbShowDetails {
  id: number
  name: string
  poster_path: string | null
  backdrop_path: string | null
  overview: string | null
  status: string
  first_air_date: string | null
  last_air_date: string | null
  number_of_episodes: number
  number_of_seasons: number
  episode_run_time: number[] | null
  genres?: Array<{ id: number; name: string }>
  seasons: Array<{
    id: number
    season_number: number
    episode_count: number
    air_date: string | null
  }>
  networks?: Array<{
    id: number
    name: string
    logo_path: string | null
    origin_country: string
  }>
  next_episode_to_air?: {
    id: number
    name: string
    overview: string | null
    air_date: string | null
    episode_number: number
    season_number: number
    still_path: string | null
    vote_average: number
  } | null
  last_episode_to_air?: {
    id: number
    name: string
    overview: string | null
    air_date: string | null
    episode_number: number
    season_number: number
    still_path: string | null
    vote_average: number
  } | null
}

// ── App Settings ──
export type ViewMode = 'poster-grid' | 'thumbnail-list'

/** Available theme keys — add new themes here and in src/themes/index.ts */
export type ThemeKey =
  | 'cinematic-dark'
  | 'midnight-blue'
  | 'forest'
  | 'amber-glow'
  | 'neon-cyber'
  | 'luminescent'

/** Selectable home-screen app icon variants (configured in app.config.ts) */
export type AppIconKey =
  | 'kinetic-crimson'
  | 'kinetic-amber'
  | 'kinetic-cyber'
  | 'kinetic-light'
  | 'binge-timer'
  | 'binge-stack'
  | 'matinee-ticket'

/** Legacy theme type kept for backward compat; maps to ThemeKey now */
export type Theme = ThemeKey

export interface WallpaperSettings {
  uri: string
  blur: number // 0–100, expo-blur intensity (default 25)
  dim: number // 0–1, black overlay opacity (default 0.45)
  enabled: boolean
}

/** Device-local customization owned by one account (never shared between logins). */
export interface AccountCustomization {
  customAvatarUri: string | null
  wallpaper: WallpaperSettings | null
  displayName: string | null
}

export interface AppSettings {
  showsViewMode: ViewMode
  moviesViewMode: ViewMode
  theme: ThemeKey
  appIcon: AppIconKey
  notificationsEnabled: boolean
  hapticsEnabled: boolean
  displayName: string | null
  onboardingPending: boolean
  customAvatarUri: string | null
  wallpaper: WallpaperSettings | null
}

// Query key factories moved to src/lib/queries/keys.ts (single source of truth)

export interface EpisodeCardData {
  // Show info
  showId: string
  showName: string
  posterPath: string | null
  // Episode info
  seasonNumber: number
  episodeNumber: number
  episodeName: string | null
  airDate?: string | null // Added
  totalEpisodes: number | null
  // Remaining episodes (for watch-next / haven-watched badges)
  episodesRemaining: number | null
  // Watch status
  isWatched: boolean
  watchedAt?: string
  // Badges
  isPremiere?: boolean
  isFinale?: boolean
  // Upcoming-only fields
  airTime?: string | null
  network?: string | null
  networkId?: number | null
  // Tracking
  showStatus?: string | null
}

export type EpisodeSectionKind = 'watched-history' | 'watch-next' | 'haven-watched' | 'upcoming' | 'finished' | 'up-to-date' | 'not-started'

export interface EpisodeSection {
  kind: EpisodeSectionKind
  title: string
  episodes: EpisodeCardData[]
}

export type ShowsTabKind = 'watchlist' | 'upcoming'

export type ShowsListItem =
  | { type: 'section-header'; kind: EpisodeSectionKind; title: string }
  | { type: 'episode'; data: EpisodeCardData; sectionKind: EpisodeSectionKind }
  | { type: 'more'; kind: EpisodeSectionKind; remaining: number }
  | { type: 'skeleton'; kind: EpisodeSectionKind }

// ── Friends & Collaborative Features ──
export interface UserProfile {
  id: string
  username: string
  display_name: string | null
  share_activity: boolean
  created_at?: string
  /** Synced custom avatar (Supabase Storage `avatars` bucket), master 512px */
  avatar_url?: string | null
  /** 128px variant of avatar_url for lists/chat thumbnails */
  avatar_url_thumb?: string | null
  /** Auto avatar: lead-cast headshot (TMDb w185) of most recently watched title */
  auto_avatar_url?: string | null
  /** Source key for auto_avatar_url, '<tv|movie>:<tmdbId>' — sync cache guard */
  auto_avatar_source?: string | null
}

export type FriendshipStatus = 'pending' | 'accepted' | 'blocked'

export interface FriendshipItem {
  id: string
  requester_id: string
  addressee_id: string
  status: FriendshipStatus
  created_at: string
  friend: UserProfile
  direction: 'incoming' | 'outgoing' | 'accepted'
}

export interface FriendTasteOverlapItem {
  media_type: 'show' | 'movie'
  id: string
  tmdb_id: number | null
  title: string
  poster_path: string | null
}

export interface FriendTasteSummary {
  is_friend: boolean
  share_activity: boolean
  taste_match_pct?: number
  shared_genres?: string[]
  stats?: {
    total_shows: number
    total_movies: number
    total_episodes: number
    total_hours: number
  }
  shared_favorites?: FriendTasteOverlapItem[]
  common_watchlist?: FriendTasteOverlapItem[]
}

export interface TitleFriendActivity {
  friend_id: string
  username: string
  display_name: string | null
  is_favorited: boolean
  episodes_seen: number
  watched: boolean
}

export interface SharedList {
  id: string
  owner_id: string
  name: string
  description: string | null
  created_at: string
  member_count: number
  item_count: number
}

export interface SharedListMember {
  list_id: string
  user_id: string
  role: 'owner' | 'editor'
  profile: UserProfile
}

export interface SharedListItem {
  id: string
  list_id: string
  media_type: 'show' | 'movie'
  tmdb_id: number
  title: string
  poster_path: string | null
  added_by: string | null
  votes: string[]
  created_at: string
  added_by_profile?: UserProfile | null
}

export type ChatAttachmentMediaType = 'show' | 'movie' | 'episode'

export interface ChatMediaAttachment {
  media_type: ChatAttachmentMediaType
  tmdb_id: number
  season_number?: number | null
  episode_number?: number | null
  media_title: string | null
  media_poster_path: string | null
}

export interface ChatMessageView {
  id: string
  container_id: string
  sender_id: string
  sender_username: string | null
  sender_display_name: string | null
  sender_avatar_url?: string | null
  sender_avatar_url_thumb?: string | null
  sender_auto_avatar_url?: string | null
  body: string
  reply_to_id: string | null
  reply_sender_username?: string | null
  reply_body?: string | null
  reply_spoiler_locked?: boolean
  is_spoiler: boolean
  spoiler_season?: number | null
  spoiler_episode?: number | null
  spoiler_locked?: boolean
  media_type: ChatAttachmentMediaType | null
  tmdb_id: number | null
  season_number: number | null
  episode_number: number | null
  media_title: string | null
  media_poster_path: string | null
  sticker_slug?: string | null
  sticker_name?: string | null
  reactions: Record<string, string[]>
  edited_at: string | null
  created_at: string
  clientId?: string
  clientStatus?: 'sending' | 'failed'
}

export interface SharedListMessage {
  id: string
  list_id: string
  sender_id: string
  body: string
  reply_to_id?: string | null
  is_spoiler?: boolean
  media_type?: ChatAttachmentMediaType | null
  tmdb_id?: number | null
  season_number?: number | null
  episode_number?: number | null
  media_title?: string | null
  media_poster_path?: string | null
  reactions?: Record<string, string[]>
  edited_at?: string | null
  created_at: string
  sender_profile?: UserProfile | null
}

export interface ChatThreadSummary {
  id: string
  kind: 'dm' | 'club'
  title: string | null
  tmdb_id: number | null
  poster_path: string | null
  created_by: string | null
  last_message_at: string | null
  last_message_preview: string | null
  muted: boolean
  member_count: number
  unread_count: number
  partner: UserProfile | null
}

export interface ClubMemberProgress {
  user_id: string
  username: string
  display_name: string | null
  role: 'owner' | 'member'
  episodes_seen: number
  max_season: number | null
  max_episode: number | null
}

export interface FriendRecommendation {
  id: string
  sender_id: string
  recipient_id: string
  media_type: 'show' | 'movie'
  tmdb_id: number
  title: string
  poster_path: string | null
  note: string | null
  seen_at: string | null
  created_at: string
  sender?: UserProfile | null
}

export interface EpisodeFriendNote {
  note_id: string
  user_id: string
  username: string
  display_name: string | null
  spoiler_locked: boolean
  note: string | null
  created_at: string
}

export interface GroupOverlapItem {
  media_type: 'show' | 'movie'
  tmdb_id: number
  title: string
  poster_path: string | null
  genres: string[] | null
  runtime_minutes: number | null
  match_count: number
  matched_usernames: string[]
}

export interface FriendFeedEvent {
  event_type: string
  friend_id: string
  username: string
  display_name: string | null
  media_type: 'show' | 'movie'
  tmdb_id: number
  title: string
  poster_path: string | null
  event_at: string
}

export interface FriendLeaderboardEntry {
  user_id: string
  username: string
  display_name: string | null
  is_me: boolean
  hours: number
  episodes: number
  movies: number
}

export interface FriendWrappedCompare {
  allowed: boolean
  year?: number
  taste_match_pct?: number
  shared_genres?: string[]
  shared_shows?: Array<{
    id: string
    tmdb_id: number | null
    name: string
    poster_path: string | null
  }>
  me?: {
    hours: number
    episodes: number
    movies: number
    top_genre: string | null
    top_show: string | null
  }
  friend?: {
    username: string
    display_name: string | null
    hours: number
    episodes: number
    movies: number
    top_genre: string | null
    top_show: string | null
  }
}
