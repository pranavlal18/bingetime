import { memo, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useQueryClient } from '@tanstack/react-query'
import { useTheme } from '@/contexts/ThemeContext'
import { getImageUrl } from '@/lib/tmdb'
import { prefetchTitleDetails } from '@/lib/queries/prefetch'
import { hapticLight } from '@/utils/haptics'
import type { ChatMessageView } from '@/types'

export const CHAT_REACTION_EMOJIS = ['🔥', '❤️', '😂', '😱', '🍿', '👍'] as const

export function formatChatTime(iso: string): string {
  const date = new Date(iso)
  const diffMin = Math.floor((Date.now() - date.getTime()) / 60000)
  if (diffMin < 1) return 'Just now'
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export function flattenMessagePages(pages: ChatMessageView[][] | undefined): ChatMessageView[] {
  if (!pages || pages.length === 0) return []
  const seen = new Set<string>()
  const merged: ChatMessageView[] = []
  // Pages are fetched newest-first; reverse page order so oldest sits at top
  for (const page of [...pages].reverse()) {
    for (const msg of page) {
      if (seen.has(msg.id)) continue
      seen.add(msg.id)
      merged.push(msg)
    }
  }
  return merged
}

interface MessageBubbleProps {
  message: ChatMessageView
  currentUserId: string | null
  repliedMessage?: ChatMessageView | null
  onLongPress: (message: ChatMessageView) => void
  onToggleReaction: (messageId: string, emoji: string) => void
}

export const MessageBubble = memo(function MessageBubble({
  message,
  currentUserId,
  repliedMessage,
  onLongPress,
  onToggleReaction,
}: MessageBubbleProps) {
  const { colors } = useTheme()
  const queryClient = useQueryClient()
  const [revealedSpoiler, setRevealedSpoiler] = useState(false)

  const isMine = !!currentUserId && message.sender_id === currentUserId
  const senderLabel = isMine
    ? 'You'
    : message.sender_username
      ? `@${message.sender_username}`
      : message.sender_display_name || 'Friend'

  const replySender =
    message.reply_sender_username ??
    repliedMessage?.sender_username ??
    repliedMessage?.sender_display_name ??
    null
  const replyText =
    message.reply_body ??
    (repliedMessage
      ? repliedMessage.spoiler_locked || repliedMessage.is_spoiler
        ? '🔒 Spoiler message'
        : repliedMessage.body || repliedMessage.media_title || 'Media'
      : null)

  const epTag =
    message.spoiler_season != null && message.spoiler_episode != null
      ? `S${String(message.spoiler_season).padStart(2, '0')}E${String(message.spoiler_episode).padStart(2, '0')}`
      : null

  const isEpisodeLocked = Boolean(message.spoiler_locked)
  const isMaskedSpoiler = Boolean(message.is_spoiler) && !isEpisodeLocked && !isMine && !revealedSpoiler

  const posterUri = getImageUrl(message.media_poster_path, 'w185')
  const reactionEntries = Object.entries(message.reactions ?? {}).filter(
    ([, users]) => Array.isArray(users) && users.length > 0
  )

  return (
    <View style={[styles.wrap, isMine ? styles.wrapMine : styles.wrapOther]}>
      <Pressable
        onLongPress={() => {
          hapticLight()
          onLongPress(message)
        }}
        delayLongPress={260}
        style={[
          styles.bubble,
          isMine ? styles.bubbleMine : styles.bubbleOther,
          {
            backgroundColor: isMine ? colors.surfaceContainerHighest : colors.surfaceContainer,
            borderColor: isMine ? colors.primary : 'rgba(255,255,255,0.06)',
          },
        ]}
      >
        <View style={styles.topRow}>
          <Text
            style={[
              styles.author,
              { color: isMine ? colors.primary : colors.onSurfaceVariant },
            ]}
          >
            {senderLabel}
          </Text>
          <View style={styles.metaRight}>
            {epTag && (
              <View style={[styles.epTag, { backgroundColor: 'rgba(208, 188, 255, 0.14)' }]}>
                <Text style={[styles.epTagText, { color: colors.primary }]}>{epTag}</Text>
              </View>
            )}
            <Text style={[styles.time, { color: colors.outline }]}>
              {formatChatTime(message.created_at)}
              {message.edited_at ? ' · edited' : ''}
            </Text>
            <Pressable
              onPress={() => {
                hapticLight()
                onLongPress(message)
              }}
              hitSlop={8}
            >
              <Ionicons name="ellipsis-horizontal" size={14} color={colors.outline} />
            </Pressable>
          </View>
        </View>

        {/* Quoted Reply */}
        {message.reply_to_id && replyText ? (
          <View
            style={[
              styles.replyQuote,
              {
                borderLeftColor: colors.primary,
                backgroundColor: 'rgba(255,255,255,0.04)',
              },
            ]}
          >
            {replySender && (
              <Text style={[styles.replyAuthor, { color: colors.primary }]} numberOfLines={1}>
                @{replySender}
              </Text>
            )}
            <Text style={[styles.replyText, { color: colors.onSurfaceVariant }]} numberOfLines={2}>
              {replyText}
            </Text>
          </View>
        ) : null}

        {/* Content: Server Episode Lock / Client Spoiler / Normal */}
        {isEpisodeLocked ? (
          <View style={[styles.lockedBox, { backgroundColor: 'rgba(255,255,255,0.04)' }]}>
            <Ionicons name="lock-closed-outline" size={15} color={colors.primary} />
            <Text style={[styles.lockedText, { color: colors.onSurfaceVariant }]}>
              Spoiler locked until you watch {epTag ?? 'this episode'}
            </Text>
          </View>
        ) : isMaskedSpoiler ? (
          <Pressable
            onPress={() => {
              hapticLight()
              setRevealedSpoiler(true)
            }}
            style={[styles.lockedBox, { backgroundColor: 'rgba(255,255,255,0.05)' }]}
          >
            <Ionicons name="eye-off-outline" size={15} color={colors.primary} />
            <Text style={[styles.lockedText, { color: colors.primary }]}>
              Spoiler — tap to reveal
            </Text>
          </Pressable>
        ) : (
          <>
            {message.tmdb_id && message.media_title ? (
              <Pressable
                onPress={() => {
                  hapticLight()
                  if (!message.tmdb_id) return
                  const isShow = message.media_type === 'show' || message.media_type === 'episode'
                  prefetchTitleDetails(isShow ? 'tv' : 'movie', message.tmdb_id, queryClient)
                  router.push({
                    pathname: isShow ? '/show/[id]' : '/movie/[id]',
                    params: {
                      id: String(message.tmdb_id),
                      title: message.media_title ?? '',
                      poster: message.media_poster_path ?? '',
                    },
                  } as any)
                }}
                style={[
                  styles.mediaCard,
                  {
                    backgroundColor: colors.surfaceContainerLow,
                    borderColor: 'rgba(255,255,255,0.08)',
                  },
                ]}
              >
                <View style={[styles.mediaPoster, { backgroundColor: colors.surfaceContainerHighest }]}>
                  {posterUri ? (
                    <Image source={{ uri: posterUri }} style={styles.mediaPosterImg} contentFit="cover" />
                  ) : (
                    <Ionicons name="film-outline" size={16} color={colors.outline} />
                  )}
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[styles.mediaTitle, { color: colors.onSurface }]} numberOfLines={2}>
                    {message.media_title}
                  </Text>
                  <Text style={[styles.mediaKind, { color: colors.primary }]}>
                    {message.media_type === 'show'
                      ? 'TV Show · Open'
                      : message.media_type === 'episode'
                        ? `Episode · Open`
                        : 'Movie · Open'}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.outlineVariant} />
              </Pressable>
            ) : null}

            {message.body.trim().length > 0 && (
              <Text style={[styles.body, { color: colors.onSurface }]}>
                {message.is_spoiler && (isMine || revealedSpoiler) ? '👁 ' : ''}
                {message.body}
              </Text>
            )}
          </>
        )}
      </Pressable>

      {/* Emoji Reactions Row */}
      {reactionEntries.length > 0 && (
        <View style={[styles.reactionsRow, isMine ? styles.reactionsMine : styles.reactionsOther]}>
          {reactionEntries.map(([emoji, users]) => {
            const reacted = !!currentUserId && users.includes(currentUserId)
            return (
              <Pressable
                key={emoji}
                onPress={() => {
                  hapticLight()
                  onToggleReaction(message.id, emoji)
                }}
                style={[
                  styles.reactionPill,
                  {
                    backgroundColor: reacted
                      ? 'rgba(208, 188, 255, 0.2)'
                      : colors.surfaceContainer,
                    borderColor: reacted ? colors.primary : 'rgba(255,255,255,0.08)',
                  },
                ]}
              >
                <Text style={styles.reactionEmoji}>{emoji}</Text>
                <Text
                  style={[
                    styles.reactionCount,
                    { color: reacted ? colors.primary : colors.onSurfaceVariant },
                  ]}
                >
                  {users.length}
                </Text>
              </Pressable>
            )
          })}
        </View>
      )}
    </View>
  )
})

const styles = StyleSheet.create({
  wrap: { maxWidth: '88%', gap: 4 },
  wrapMine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  wrapOther: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  bubble: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 6,
    minWidth: 140,
  },
  bubbleMine: { borderBottomRightRadius: 4 },
  bubbleOther: { borderBottomLeftRadius: 4 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  author: { fontFamily: 'Inter', fontSize: 11, fontWeight: '700' },
  metaRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  epTag: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6 },
  epTagText: { fontFamily: 'Inter', fontSize: 10, fontWeight: '700' },
  time: { fontFamily: 'Inter', fontSize: 10 },
  replyQuote: {
    borderLeftWidth: 2,
    paddingLeft: 8,
    paddingVertical: 4,
    borderRadius: 4,
    gap: 1,
  },
  replyAuthor: { fontFamily: 'Inter', fontSize: 11, fontWeight: '700' },
  replyText: { fontFamily: 'Inter', fontSize: 12 },
  lockedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
  },
  lockedText: { fontFamily: 'Inter', fontSize: 12, fontWeight: '600' },
  mediaCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  mediaPoster: {
    width: 38,
    height: 56,
    borderRadius: 6,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaPosterImg: { width: '100%', height: '100%' },
  mediaTitle: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700' },
  mediaKind: { fontFamily: 'Inter', fontSize: 11, fontWeight: '600' },
  body: { fontFamily: 'Inter', fontSize: 14, lineHeight: 19 },
  reactionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  reactionsMine: { justifyContent: 'flex-end' },
  reactionsOther: { justifyContent: 'flex-start' },
  reactionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  reactionEmoji: { fontSize: 12 },
  reactionCount: { fontFamily: 'Inter', fontSize: 11, fontWeight: '700' },
})
