// ─── Avatar sync: custom PFP upload (Supabase Storage) + auto-avatar ───
// Custom pic: crop (AvatarCropModal) → budget-compressed master (512px,
// ≤~150KB) + thumb (128px) → Storage `avatars/<uid>/…` → URLs on
// user_profiles. Local file stays as instant/offline cache.
// Auto pic (no custom set): lead-cast headshot of the most recently
// watched title from TMDb, URL stored on user_profiles so friends/chat
// render it without per-user TMDb fetches. See useAutoAvatarSync caching.

import { useEffect, useRef } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import * as FileSystem from 'expo-file-system/legacy'
import * as ImageManipulator from 'expo-image-manipulator'
import { Platform } from 'react-native'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { useAppStore } from '@/stores/appStore'
import { deleteCustomizationFile } from '@/lib/customization'
import { fetchOrEnsureMyProfile, useMyProfile } from '@/lib/queries/friends'
import { useContinueWatching, useShows } from '@/lib/queries/shows'
import { useMovies } from '@/lib/queries/movies'
import { getImageUrl, getTitleCredits } from '@/lib/tmdb'
import { friendKeys } from '@/lib/queries/keys'
import type { UserProfile } from '@/types'

const IS_WEB = Platform.OS === 'web'
const DIR = `${FileSystem.documentDirectory ?? ''}customizations/`
const AVATAR_BUCKET = 'avatars'
const MASTER_BUDGET_BYTES = 150 * 1024

// ── Variant preparation (budget ladder) ──

interface EncodedVariant {
  uri: string
  size: number
}

async function encodeVariant(sourceUri: string, width: number, quality: number, destName: string): Promise<EncodedVariant> {
  if (IS_WEB) {
    const encoded = await ImageManipulator.manipulateAsync(
      sourceUri,
      [{ resize: { width } }],
      { compress: quality, format: ImageManipulator.SaveFormat.JPEG, base64: true }
    )
    if (!encoded.base64) throw new Error('Could not encode avatar variant')
    return { uri: `data:image/jpeg;base64,${encoded.base64}`, size: Math.floor((encoded.base64.length * 3) / 4) }
  }
  await FileSystem.makeDirectoryAsync(DIR, { intermediates: true })
  const result = await ImageManipulator.manipulateAsync(
    sourceUri,
    [{ resize: { width } }],
    { compress: quality, format: ImageManipulator.SaveFormat.JPEG }
  )
  const dest = `${DIR}${destName}`
  await deleteCustomizationFile(dest)
  await FileSystem.copyAsync({ from: result.uri, to: dest })
  const info = await FileSystem.getInfoAsync(dest)
  return { uri: dest, size: info.exists && !info.isDirectory ? info.size : 0 }
}

export interface AvatarVariants {
  masterUri: string
  thumbUri: string
}

/**
 * From an already-persisted local avatar file: budget-compress the master
 * (512px, stepping quality/width until ≤150KB — never hard-fails) and
 * derive the 128px thumbnail used in lists/chat.
 */
export async function prepareAvatarVariants(sourceUri: string): Promise<AvatarVariants> {
  const ts = Date.now()
  const ladder: Array<{ width: number; quality: number }> = [
    { width: 512, quality: 0.8 },
    { width: 512, quality: 0.6 },
    { width: 384, quality: 0.6 },
    { width: 256, quality: 0.55 },
  ]
  let master: EncodedVariant = await encodeVariant(sourceUri, ladder[0].width, ladder[0].quality, `avatar-${ts}.jpg`)
  for (const step of ladder.slice(1)) {
    if (master.size <= MASTER_BUDGET_BYTES) break
    master = await encodeVariant(sourceUri, step.width, step.quality, `avatar-${ts}.jpg`)
  }
  const thumb = await encodeVariant(master.uri, 128, 0.8, `avatar-${ts}-thumb.jpg`)
  return { masterUri: master.uri, thumbUri: thumb.uri }
}

// ── Storage upload / delete ──

function storagePathsFromUrls(urls: Array<string | null | undefined>): string[] {
  const paths: string[] = []
  for (const u of urls) {
    if (!u) continue
    const marker = `/${AVATAR_BUCKET}/`
    const idx = u.indexOf(marker)
    if (idx >= 0) paths.push(decodeURIComponent(u.slice(idx + marker.length).split('?')[0]))
  }
  return paths
}

async function uploadOne(userId: string, localUri: string, fileName: string): Promise<string> {
  const path = `${userId}/${fileName}`
  const blob = await (await fetch(localUri)).blob()
  const { error } = await supabase.storage.from(AVATAR_BUCKET).upload(path, blob, {
    contentType: 'image/jpeg',
    upsert: false,
  })
  if (error) throw new Error(error.message)
  return supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl
}

async function deleteAvatarObjects(urls: Array<string | null | undefined>): Promise<void> {
  const paths = storagePathsFromUrls(urls)
  if (paths.length === 0) return
  try {
    await supabase.storage.from(AVATAR_BUCKET).remove(paths)
  } catch {
    // best-effort cleanup — stale objects are harmless
  }
}

async function updateProfileAvatarFields(
  userId: string,
  patch: Partial<Pick<UserProfile, 'avatar_url' | 'avatar_url_thumb' | 'auto_avatar_url' | 'auto_avatar_source'>>
): Promise<UserProfile> {
  const { data, error } = await supabase
    .from('user_profiles')
    .update(patch)
    .eq('id', userId)
    .select('id, username, display_name, share_activity, created_at, avatar_url, avatar_url_thumb, auto_avatar_url, auto_avatar_source')
    .single()
  if (error) throw new Error(error.message)
  return data as UserProfile
}

// ── Mutations ──

export function useSaveMyAvatar() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const setCustomAvatarUri = useAppStore((s) => s.setCustomAvatarUri)

  return useMutation({
    mutationFn: async (localUri: string) => {
      if (!user?.id) throw new Error('Not signed in')
      const ts = Date.now()
      const variants = await prepareAvatarVariants(localUri)
      const [avatarUrl, thumbUrl] = [
        await uploadOne(user.id, variants.masterUri, `avatar-${ts}.jpg`),
        await uploadOne(user.id, variants.thumbUri, `thumb-${ts}.jpg`),
      ]
      const prev = qc.getQueryData<UserProfile>(friendKeys.myProfile(user.id))
      const row = await updateProfileAvatarFields(user.id, { avatar_url: avatarUrl, avatar_url_thumb: thumbUrl })
      // Best-effort cleanup of previous objects (after new ones exist).
      await deleteAvatarObjects([prev?.avatar_url, prev?.avatar_url_thumb])
      return { row, masterUri: variants.masterUri }
    },
    onSuccess: ({ row, masterUri }) => {
      if (!user?.id) return
      qc.setQueryData<UserProfile>(friendKeys.myProfile(user.id), (old) =>
        old ? { ...old, avatar_url: row.avatar_url, avatar_url_thumb: row.avatar_url_thumb } : old
      )
      // Local cache follows the budgeted master file.
      setCustomAvatarUri(masterUri)
    },
  })
}

export function useRemoveMyAvatar() {
  const { user } = useAuth()
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async () => {
      if (!user?.id) throw new Error('Not signed in')
      const prev = qc.getQueryData<UserProfile>(friendKeys.myProfile(user.id))
      const row = await updateProfileAvatarFields(user.id, { avatar_url: null, avatar_url_thumb: null })
      await deleteAvatarObjects([prev?.avatar_url, prev?.avatar_url_thumb])
      return row
    },
    onSuccess: (row) => {
      if (!user?.id) return
      qc.setQueryData<UserProfile>(friendKeys.myProfile(user.id), (old) =>
        old ? { ...old, avatar_url: row.avatar_url, avatar_url_thumb: row.avatar_url_thumb } : old
      )
    },
  })
}

// ── Auto-avatar sync (cast headshot of most recently watched title) ──

interface AutoAvatarSource {
  key: string
  tmdbId: number
  mediaType: 'tv' | 'movie'
}

const autoSyncInFlight = new Map<string, Promise<void>>()

/**
 * Coalesced sync: concurrent triggers for the same user+source collapse to
 * one execution. Writes only when the computed URL/source actually differ
 * from what's stored — binge-marking episodes of the same show (source
 * key unchanged) never reaches here, and a matching stored source on cold
 * start skips the TMDb fetch entirely.
 */
function syncAutoAvatarOnce(
  userId: string,
  source: AutoAvatarSource,
  qc: ReturnType<typeof useQueryClient>
): Promise<void> {
  const flightKey = `${userId}:${source.key}`
  const existing = autoSyncInFlight.get(flightKey)
  if (existing) return existing

  const run = (async () => {
    const profile = await fetchOrEnsureMyProfile(userId).catch(() => null)
    if (!profile || profile.avatar_url) return
    if (profile.auto_avatar_source === source.key && profile.auto_avatar_url) return

    const credits = await getTitleCredits(source.tmdbId, source.mediaType).catch(() => null)
    const lead = credits?.cast?.find((c) => c.profile_path)
    const url = lead ? getImageUrl(lead.profile_path, 'w185') : null
    if (!url) return
    if (profile.auto_avatar_url === url && profile.auto_avatar_source === source.key) return

    const row = await updateProfileAvatarFields(userId, {
      auto_avatar_url: url,
      auto_avatar_source: source.key,
    }).catch(() => null)
    if (row) {
      qc.setQueryData<UserProfile>(friendKeys.myProfile(userId), (old) =>
        old ? { ...old, auto_avatar_url: row.auto_avatar_url, auto_avatar_source: row.auto_avatar_source } : old
      )
    }
  })().finally(() => {
    autoSyncInFlight.delete(flightKey)
  })

  autoSyncInFlight.set(flightKey, run)
  return run
}

/**
 * Mount once (root layout, when signed in). Derives the auto-avatar source
 * exactly like the profile header (latest Continue Watching show vs latest
 * watched movie), then syncs it server-side — debounced 2.5s on source-key
 * changes only, so marking a whole season episode-by-episode costs at most
 * one credits fetch + one profile write total.
 *
 * Also backfills: if a device-local custom pic exists but the server has
 * none (pre-sync installs), uploads it once per session.
 */
export function useAutoAvatarSync() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const { data: myProfile } = useMyProfile()
  const { data: continueWatching } = useContinueWatching()
  const { data: shows } = useShows()
  const { data: movies } = useMovies()
  const customAvatarUri = useAppStore((s) => s.customAvatarUri)
  const hasCustom = !!myProfile?.avatar_url

  // Latest-title selection mirrors profile/index.tsx (source for auto pfp).
  const topShow = continueWatching?.[0]
  const showTimeStr = topShow?.last_watched_episode_data?.updated_at || topShow?.last_watched_episode_data?.watched_at
  const showTime = showTimeStr ? new Date(showTimeStr).getTime() : 0
  const topMovie = movies?.find((m) => m.watched && m.watched_at) || movies?.[0]
  const movieTime = topMovie?.watched_at ? new Date(topMovie.watched_at).getTime() : 0
  const isMovieMoreRecent = movieTime > 0 && movieTime > showTime
  const activeItem = isMovieMoreRecent ? topMovie : (topShow || topMovie)
  const sourceMediaType: 'tv' | 'movie' = isMovieMoreRecent || (!topShow && topMovie) ? 'movie' : 'tv'
  const sourceTmdbId = activeItem?.tmdb_id ?? null
  const sourceKey = sourceTmdbId ? `${sourceMediaType}:${sourceTmdbId}` : null

  const sourceRef = useRef<AutoAvatarSource | null>(null)
  sourceRef.current =
    sourceKey && sourceTmdbId
      ? { key: sourceKey, tmdbId: sourceTmdbId, mediaType: sourceMediaType }
      : null
  const showsLoaded = !!shows && !!movies

  useEffect(() => {
    if (!user?.id || !sourceKey || hasCustom || !showsLoaded) return
    const t = setTimeout(() => {
      const src = sourceRef.current
      if (src) void syncAutoAvatarOnce(user.id, src, qc)
    }, 2500)
    return () => clearTimeout(t)
  }, [user?.id, sourceKey, hasCustom, showsLoaded, qc])

  // One-time backfill of a pre-sync local custom pic.
  const backfillAttemptRef = useRef<string | null>(null)
  const saveAvatar = useSaveMyAvatar()
  const saveRef = useRef(saveAvatar)
  saveRef.current = saveAvatar
  useEffect(() => {
    if (!user?.id || !customAvatarUri || myProfile?.avatar_url) return
    if (backfillAttemptRef.current === customAvatarUri) return
    backfillAttemptRef.current = customAvatarUri
    void saveRef.current.mutateAsync(customAvatarUri).catch(() => {
      // Local pic keeps working; next launch retries the backfill.
      backfillAttemptRef.current = null
    })
  }, [user?.id, customAvatarUri, myProfile?.avatar_url])
}
