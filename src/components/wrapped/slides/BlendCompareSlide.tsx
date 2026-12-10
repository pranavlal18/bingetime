import { View, Text, StyleSheet } from 'react-native'
import { Image } from 'expo-image'
import { GlassCard } from '../GlassCard'
import { GradientText } from '../GradientText'
import { getImageUrl } from '@/lib/tmdb'
import { WRAPPED_COLORS } from '@/theme/wrappedTokens'
import type { FriendWrappedCompare } from '@/types'

interface BlendCompareSlideProps {
  data: FriendWrappedCompare
}

export function BlendCompareSlide({ data }: BlendCompareSlideProps) {
  const me = data.me
  const fr = data.friend
  if (!me || !fr) return null

  return (
    <View style={styles.wrap}>
      <Text style={styles.kicker}>BINGETIME BLEND · {data.year}</Text>
      <GradientText style={styles.headline}>
        {data.taste_match_pct ?? 0}% Taste Match
      </GradientText>
      <Text style={styles.sub}>
        You & @{fr.username} across {data.year}
      </Text>

      <View style={styles.compareRow}>
        <GlassCard style={styles.halfCard}>
          <Text style={styles.who}>You</Text>
          <Text style={styles.bigNum}>{me.hours}h</Text>
          <Text style={styles.meta}>{me.episodes} eps · {me.movies} films</Text>
          {me.top_genre ? <Text style={styles.tag}>Top: {me.top_genre}</Text> : null}
        </GlassCard>

        <GlassCard style={styles.halfCard}>
          <Text style={styles.who}>@{fr.username}</Text>
          <Text style={styles.bigNum}>{fr.hours}h</Text>
          <Text style={styles.meta}>{fr.episodes} eps · {fr.movies} films</Text>
          {fr.top_genre ? <Text style={styles.tag}>Top: {fr.top_genre}</Text> : null}
        </GlassCard>
      </View>

      {data.shared_genres && data.shared_genres.length > 0 && (
        <GlassCard style={styles.card}>
          <Text style={styles.cardTitle}>Shared Genres</Text>
          <Text style={styles.genresLine}>{data.shared_genres.join('  ·  ')}</Text>
        </GlassCard>
      )}

      {data.shared_shows && data.shared_shows.length > 0 && (
        <GlassCard style={styles.card}>
          <Text style={styles.cardTitle}>Both Watched This Year</Text>
          <View style={styles.postersRow}>
            {data.shared_shows.slice(0, 4).map((s) => {
              const uri = getImageUrl(s.poster_path, 'w185')
              return (
                <View key={s.id} style={styles.posterCol}>
                  {uri ? (
                    <Image source={{ uri }} style={styles.poster} contentFit="cover" />
                  ) : null}
                  <Text style={styles.posterName} numberOfLines={1}>
                    {s.name}
                  </Text>
                </View>
              )
            })}
          </View>
        </GlassCard>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  kicker: {
    fontFamily: 'Inter',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: WRAPPED_COLORS.amberStart,
  },
  headline: {
    fontFamily: 'BarlowCondensed-ExtraBold',
    fontSize: 40,
    lineHeight: 44,
  },
  sub: {
    fontFamily: 'Inter',
    fontSize: 14,
    color: 'rgba(255,255,255,0.72)',
    marginBottom: 4,
  },
  compareRow: { flexDirection: 'row', gap: 12 },
  halfCard: { flex: 1, gap: 4 },
  who: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: WRAPPED_COLORS.amberStart },
  bigNum: { fontFamily: 'BarlowCondensed-Bold', fontSize: 34, color: '#FFFFFF' },
  meta: { fontFamily: 'Inter', fontSize: 12, color: 'rgba(255,255,255,0.75)' },
  tag: { fontFamily: 'Inter', fontSize: 12, fontWeight: '600', color: '#D0BCFF', marginTop: 4 },
  card: { gap: 8 },
  cardTitle: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  genresLine: { fontFamily: 'Inter', fontSize: 14, color: 'rgba(255,255,255,0.85)' },
  postersRow: { flexDirection: 'row', gap: 10 },
  posterCol: { flex: 1, gap: 4 },
  poster: { width: '100%', aspectRatio: 2 / 3, borderRadius: 8 },
  posterName: { fontFamily: 'Inter', fontSize: 11, color: 'rgba(255,255,255,0.8)' },
})
