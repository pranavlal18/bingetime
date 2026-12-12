import { memo, useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@/contexts/ThemeContext'
import { OverlaySheet } from '@/components/ui/OverlaySheet'
import { getImageUrl, searchMulti } from '@/lib/tmdb'
import { hapticLight } from '@/utils/haptics'
import type { ChatMediaAttachment } from '@/types'

interface AttachTitleSheetProps {
  visible: boolean
  onClose: () => void
  onSelect: (attachment: ChatMediaAttachment) => void
}

interface SearchHit {
  tmdbId: number
  mediaType: 'show' | 'movie'
  title: string
  year: string | null
  posterPath: string | null
}

export const AttachTitleSheet = memo(function AttachTitleSheet({
  visible,
  onClose,
  onSelect,
}: AttachTitleSheetProps) {
  const { colors } = useTheme()
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!visible) {
      setQuery('')
      setHits([])
      setLoading(false)
      return
    }
  }, [visible])

  useEffect(() => {
    const clean = query.trim()
    if (!visible || clean.length < 2) {
      setHits([])
      setLoading(false)
      return
    }

    let cancelled = false
    const timer = setTimeout(async () => {
      setLoading(true)
      try {
        const res = await searchMulti(clean)
        if (cancelled) return
        const mapped: SearchHit[] = (res.results ?? [])
          .filter((r: any) => r.media_type === 'tv' || r.media_type === 'movie')
          .slice(0, 14)
          .map((r: any) => ({
            tmdbId: r.id,
            mediaType: r.media_type === 'tv' ? 'show' : 'movie',
            title: r.media_type === 'tv' ? r.name || 'Untitled' : r.title || 'Untitled',
            year: (r.media_type === 'tv' ? r.first_air_date : r.release_date)?.slice(0, 4) ?? null,
            posterPath: r.poster_path ?? null,
          }))
        setHits(mapped)
      } catch {
        if (!cancelled) setHits([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    }, 320)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, visible])

  return (
    <OverlaySheet visible={visible} onClose={onClose} maxHeight="85%">
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.onSurface }]}>Attach Movie or Show</Text>
        <Pressable onPress={onClose} hitSlop={8}>
          <Ionicons name="close" size={22} color={colors.onSurfaceVariant} />
        </Pressable>
      </View>

      <View
        style={[
          styles.searchBox,
          { backgroundColor: colors.surfaceContainerHighest },
        ]}
      >
        <Ionicons name="search-outline" size={18} color={colors.outline} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search TMDb to share in chat..."
          placeholderTextColor={colors.outline}
          autoFocus
          style={[styles.searchInput, { color: colors.onSurface }]}
          returnKeyType="search"
        />
        {query.length > 0 && (
          <Pressable onPress={() => setQuery('')} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={colors.outline} />
          </Pressable>
        )}
      </View>

      <ScrollView
        style={styles.resultsList}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {loading ? (
          <ActivityIndicator color={colors.primary} style={{ marginVertical: 24 }} />
        ) : query.trim().length < 2 ? (
          <Text style={[styles.hint, { color: colors.onSurfaceVariant }]}>
            Type at least 2 characters to attach a clickable movie or series card.
          </Text>
        ) : hits.length === 0 ? (
          <Text style={[styles.hint, { color: colors.onSurfaceVariant }]}>
            No matches found for "{query.trim()}".
          </Text>
        ) : (
          hits.map((hit) => {
            const posterUri = getImageUrl(hit.posterPath, 'w185')
            return (
              <Pressable
                key={`${hit.mediaType}-${hit.tmdbId}`}
                onPress={() => {
                  hapticLight()
                  onSelect({
                    media_type: hit.mediaType,
                    tmdb_id: hit.tmdbId,
                    media_title: hit.title,
                    media_poster_path: hit.posterPath,
                  })
                  onClose()
                }}
                style={[styles.hitRow, { borderColor: 'rgba(255,255,255,0.06)' }]}
              >
                <View style={[styles.poster, { backgroundColor: colors.surfaceContainerHighest }]}>
                  {posterUri ? (
                    <Image source={{ uri: posterUri }} style={styles.posterImg} contentFit="cover" />
                  ) : (
                    <Ionicons name="film-outline" size={18} color={colors.outline} />
                  )}
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[styles.hitTitle, { color: colors.onSurface }]} numberOfLines={1}>
                    {hit.title}
                  </Text>
                  <Text style={[styles.hitMeta, { color: colors.onSurfaceVariant }]}>
                    {hit.mediaType === 'show' ? 'TV Show' : 'Movie'}
                    {hit.year ? ` · ${hit.year}` : ''}
                  </Text>
                </View>
                <Ionicons name="send-outline" size={18} color={colors.primary} />
              </Pressable>
            )
          })
        )}
      </ScrollView>
    </OverlaySheet>
  )
})

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: { fontFamily: 'Inter', fontSize: 18, fontWeight: '700' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 11,
    fontFamily: 'Inter',
    fontSize: 14,
  },
  resultsList: { maxHeight: 320 },
  hint: {
    fontFamily: 'Inter',
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 24,
  },
  hitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  poster: {
    width: 40,
    height: 60,
    borderRadius: 6,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  posterImg: { width: '100%', height: '100%' },
  hitTitle: { fontFamily: 'Inter', fontSize: 14, fontWeight: '700' },
  hitMeta: { fontFamily: 'Inter', fontSize: 12 },
})
