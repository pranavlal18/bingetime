import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Animated as RNAnimated, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useQueryClient } from '@tanstack/react-query'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import { useTheme } from '@/contexts/ThemeContext'
import { getImageUrl } from '@/lib/tmdb'
import { getChatSticker } from '@/lib/stickers'
import { prefetchTitleDetails } from '@/lib/queries/prefetch'
import { hapticLight } from '@/utils/haptics'
import { UserAvatar } from '@/components/UserAvatar'
import type { ChatMessageView } from '@/types'

export const CHAT_REACTION_EMOJIS = ['🔥', '❤️', '😂', '😱', '🍿', '👍'] as const
export const QUICK_REACTION_EMOJI = '❤️'
const SWIPE_REPLY_THRESHOLD = 48
const GROUP_WINDOW_MS = 3 * 60 * 1000

export function formatChatTime(iso: string): string {
  const date = new Date(iso)
  const diffMin = Math.floor((Date.now() - date.getTime()) / 60000)
  if (diffMin < 1) return 'Just now'
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export function formatChatDayLabel(iso: string): string {
  const date = new Date(iso)
  const today = new Date()
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  const diffDays = Math.round((startOfToday - startOfDate) / 86400000)
  if (diffDays === 0) return 'Today'
  if (diffDays === 1) return 'Yesterday'
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== today.getFullYear() ? 'numeric' : undefined,
  })
}

export type ChatListItem =
  | { type: 'date'; id: string; label: string }
  | {
      type: 'message'
      id: string
      message: ChatMessageView
      showAuthorHeader: boolean
      isFirstInGroup: boolean
      isLastInGroup: boolean
    }

/**
 * Inserts day separators and computes sender-burst grouping flags so consecutive
 * messages from the same sender within 3 minutes stack cleanly.
 */
export function buildChatListItems(messages: ChatMessageView[]): ChatListItem[] {
  if (messages.length === 0) return []
  const items: ChatListItem[] = []
  let lastDayKey = ''

  for (let i = 0; i < messages.length; i++) {
    const curr = messages[i]
    const prev = i > 0 ? messages[i - 1] : null
    const next = i < messages.length - 1 ? messages[i + 1] : null

    const d = new Date(curr.created_at)
    const dayKey = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
    if (dayKey !== lastDayKey) {
      lastDayKey = dayKey
      items.push({
        type: 'date',
        id: `date-${dayKey}`,
        label: formatChatDayLabel(curr.created_at),
      })
    }

    const prevTime = prev ? new Date(prev.created_at).getTime() : 0
    const currTime = d.getTime()
    const nextTime = next ? new Date(next.created_at).getTime() : 0
    const prevDay = prev ? new Date(prev.created_at) : null
    const nextDay = next ? new Date(next.created_at) : null

    const sameAsPrev =
      !!prev &&
      prev.sender_id === curr.sender_id &&
      prevDay !== null &&
      prevDay.getDate() === d.getDate() &&
      prevDay.getMonth() === d.getMonth() &&
      prevDay.getFullYear() === d.getFullYear() &&
      currTime - prevTime <= GROUP_WINDOW_MS

    const sameAsNext =
      !!next &&
      next.sender_id === curr.sender_id &&
      nextDay !== null &&
      nextDay.getDate() === d.getDate() &&
      nextDay.getMonth() === d.getMonth() &&
      nextDay.getFullYear() === d.getFullYear() &&
      nextTime - currTime <= GROUP_WINDOW_MS

    items.push({
      type: 'message',
      id: curr.clientId ?? curr.id,
      message: curr,
      showAuthorHeader: !sameAsPrev,
      isFirstInGroup: !sameAsPrev,
      isLastInGroup: !sameAsNext,
    })
  }

  return items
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
  showAuthorHeader?: boolean
  isFirstInGroup?: boolean
  isLastInGroup?: boolean
  highlighted?: boolean
  onLongPress: (message: ChatMessageView) => void
  onToggleReaction: (messageId: string, emoji: string) => void
  onSwipeReply?: (message: ChatMessageView) => void
  onPressReplyQuote?: (messageId: string) => void
  onRetryFailed?: (message: ChatMessageView) => void
  onDismissFailed?: (message: ChatMessageView) => void
}

export const MessageBubble = memo(function MessageBubble({
  message,
  currentUserId,
  repliedMessage,
  showAuthorHeader = true,
  isFirstInGroup = true,
  isLastInGroup = true,
  highlighted = false,
  onLongPress,
  onToggleReaction,
  onSwipeReply,
  onPressReplyQuote,
  onRetryFailed,
  onDismissFailed,
}: MessageBubbleProps) {
  const { colors } = useTheme()
  const queryClient = useQueryClient()
  const [revealedSpoiler, setRevealedSpoiler] = useState(false)

  const isMine = !!currentUserId && message.sender_id === currentUserId
  const isSending = message.clientStatus === 'sending'
  const isFailed = message.clientStatus === 'failed'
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
        : repliedMessage.body || repliedMessage.media_title || repliedMessage.sticker_name || 'Media'
      : null)

  const epTag =
    message.spoiler_season != null && message.spoiler_episode != null
      ? `S${String(message.spoiler_season).padStart(2, '0')}E${String(message.spoiler_episode).padStart(2, '0')}`
      : null

  const isEpisodeLocked = Boolean(message.spoiler_locked)
  const isMaskedSpoiler = Boolean(message.is_spoiler) && !isEpisodeLocked && !isMine && !revealedSpoiler

  const posterUri = getImageUrl(message.media_poster_path, 'w185')
  const sticker = getChatSticker(message.sticker_slug)
  const isStickerOnly = !!sticker && !message.tmdb_id && !message.body.trim() && !isFailed
  const reactionEntries = Object.entries(message.reactions ?? {}).filter(
    ([, users]) => Array.isArray(users) && users.length > 0
  )

  // Swipe-to-reply uses RN PanResponder — NOT GestureDetector. An RNGH
  // GestureDetector (Pan alone, or Simultaneous+Native) wrapped around this
  // subtree swallowed EVERY descendant touch on-device: spoiler tap,
  // ⋯ menu tap, message long-press, and reaction pills were all dead.
  // PanResponder shares the responder system with Pressable, so inner
  // pressables behave exactly as in the pre-gesture implementation.
  const swipeX = useRef(new RNAnimated.Value(0)).current
  const hasTriggeredSwipeRef = useRef(false)
  const highlightOpacity = useSharedValue(0)

  useEffect(() => {
    if (!highlighted) return
    highlightOpacity.value = 0
    highlightOpacity.value = withSequence(
      withTiming(1, { duration: 140, easing: Easing.out(Easing.quad) }),
      withDelay(550, withTiming(0, { duration: 380, easing: Easing.out(Easing.cubic) })),
    )
  }, [highlighted, highlightOpacity])

  const fireSwipeReply = useCallback(() => {
    onSwipeReply?.(message)
  }, [onSwipeReply, message])

  const fireQuickReaction = useCallback(() => {
    hapticLight()
    onToggleReaction(message.id, QUICK_REACTION_EMOJI)
  }, [onToggleReaction, message.id])

  // Double-tap quick reaction is detected in JS on the outer bubble press.
  // (Previously an RNGH Gesture.Tap(numberOfTaps: 2) wrapped the whole
  // bubble via Gesture.Race — its recognizer intercepts every touch while
  // waiting for a second tap, which cancelled ALL inner Pressable handlers:
  // spoiler reveal, ⋯ menu, media card, and reply quote were all dead.)
  const lastBubbleTapRef = useRef(0)
  const lastLongPressAtRef = useRef(0)
  const handleBubblePress = useCallback(() => {
    if (isEpisodeLocked || isFailed || isSending) return
    const now = Date.now()
    // Release after a long-press (menu open) must not count as a tap.
    if (now - lastLongPressAtRef.current < 400) return
    if (now - lastBubbleTapRef.current < 280) {
      lastBubbleTapRef.current = 0
      fireQuickReaction()
    } else {
      lastBubbleTapRef.current = now
    }
  }, [isEpisodeLocked, isFailed, isSending, fireQuickReaction])

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        // Never claim touches at start — child Pressables (spoiler, ⋯,
        // media, quote, reactions) get first shot, exactly as before.
        onStartShouldSetPanResponder: () => false,
        // Capture only a clear horizontal swipe in the correct direction
        // (left for own messages, right for others'). Vertical scrolls and
        // stationary taps are never captured.
        onMoveShouldSetPanResponderCapture: (_e, gs) => {
          if (!onSwipeReply || isFailed || isSending) return false
          const directional = isMine ? gs.dx < -12 : gs.dx > 12
          const dominant = Math.abs(gs.dx) > Math.abs(gs.dy) * 1.5
          return directional && dominant
        },
        onPanResponderMove: (_e, gs) => {
          const raw = isMine
            ? Math.max(-72, Math.min(0, gs.dx))
            : Math.min(72, Math.max(0, gs.dx))
          const abs = Math.abs(raw)
          const damped =
            abs > SWIPE_REPLY_THRESHOLD
              ? (SWIPE_REPLY_THRESHOLD + (abs - SWIPE_REPLY_THRESHOLD) * 0.35) * (raw < 0 ? -1 : 1)
              : raw
          swipeX.setValue(damped)
          if (abs >= SWIPE_REPLY_THRESHOLD && !hasTriggeredSwipeRef.current) {
            hasTriggeredSwipeRef.current = true
            hapticLight()
          } else if (abs < SWIPE_REPLY_THRESHOLD && hasTriggeredSwipeRef.current) {
            hasTriggeredSwipeRef.current = false
          }
        },
        onPanResponderRelease: (_e, gs) => {
          if (Math.abs(gs.dx) >= SWIPE_REPLY_THRESHOLD || hasTriggeredSwipeRef.current) {
            fireSwipeReply()
          }
          hasTriggeredSwipeRef.current = false
          RNAnimated.spring(swipeX, { toValue: 0, damping: 20, stiffness: 280, useNativeDriver: false }).start()
        },
        onPanResponderTerminate: () => {
          hasTriggeredSwipeRef.current = false
          RNAnimated.spring(swipeX, { toValue: 0, damping: 20, stiffness: 280, useNativeDriver: false }).start()
        },
      }),
    [onSwipeReply, isFailed, isSending, isMine, swipeX, fireSwipeReply]
  )

  // Reply-cue fade/scale from the same swipe value (symmetric input ranges
  // give abs() behavior in a single RN interpolation per property).
  const replyCueOpacity = swipeX.interpolate({
    inputRange: [-SWIPE_REPLY_THRESHOLD, -10, 10, SWIPE_REPLY_THRESHOLD],
    outputRange: [1, 0, 0, 1],
    extrapolate: 'clamp',
  })
  const replyCueScale = swipeX.interpolate({
    inputRange: [-SWIPE_REPLY_THRESHOLD, -10, 10, SWIPE_REPLY_THRESHOLD],
    outputRange: [1.05, 0.65, 0.65, 1.05],
    extrapolate: 'clamp',
  })

  const highlightOverlayStyle = useAnimatedStyle(() => ({
    opacity: highlightOpacity.value * 0.22,
  }))

  const showTopRow = showAuthorHeader || Boolean(epTag)
  const bubbleRadiusStyle = isMine
    ? {
        borderTopRightRadius: isFirstInGroup ? 16 : 6,
        borderBottomRightRadius: isLastInGroup ? 4 : 6,
      }
    : {
        borderTopLeftRadius: isFirstInGroup ? 16 : 6,
        borderBottomLeftRadius: isLastInGroup ? 4 : 6,
      }

  return (
    <View
      {...panResponder.panHandlers}
      style={[
        styles.rowOuter,
        {
          marginTop: isFirstInGroup ? 8 : 2,
          marginBottom: isLastInGroup ? 2 : 0,
        },
      ]}
    >
      {onSwipeReply && (
        <RNAnimated.View
          pointerEvents="none"
          style={[
            styles.swipeCue,
            isMine ? styles.swipeCueRight : styles.swipeCueLeft,
            { backgroundColor: colors.surfaceContainerHighest },
            { opacity: replyCueOpacity, transform: [{ scale: replyCueScale }] },
          ]}
        >
          <Ionicons name="return-up-back" size={16} color={colors.primary} />
        </RNAnimated.View>
      )}

      <RNAnimated.View
        style={[
          styles.wrap,
          isMine ? styles.wrapMine : styles.wrapOther,
          isSending && { opacity: 0.78 },
          { transform: [{ translateX: swipeX }] },
        ]}
      >
          <Pressable
            onPress={handleBubblePress}
            onLongPress={() => {
              if (isSending) return
              lastLongPressAtRef.current = Date.now()
              hapticLight()
              onLongPress(message)
            }}
            delayLongPress={260}
            style={[
              styles.bubble,
              bubbleRadiusStyle,
              {
                backgroundColor: isMine ? colors.surfaceContainerHighest : colors.surfaceContainer,
                borderColor: isFailed
                  ? colors.error
                  : isMine
                    ? 'rgba(208, 188, 255, 0.38)'
                    : 'rgba(255,255,255,0.06)',
              },
              // Sticker-only messages render as a bare die-cut image, no bubble chrome.
              isStickerOnly && {
                backgroundColor: 'transparent',
                borderColor: 'transparent',
                paddingHorizontal: 0,
                paddingVertical: 0,
                minWidth: 0,
              },
            ]}
          >
            <Animated.View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                styles.highlightOverlay,
                { backgroundColor: colors.primary },
                highlightOverlayStyle,
              ]}
            />

            {showTopRow && (
              <View style={styles.topRow}>
                {showAuthorHeader && !isMine && (message.sender_avatar_url_thumb || message.sender_avatar_url || message.sender_auto_avatar_url) && (
                  <UserAvatar
                    size={20}
                    customUrl={message.sender_avatar_url_thumb ?? message.sender_avatar_url}
                    autoUrl={message.sender_auto_avatar_url}
                    name={senderLabel}
                  />
                )}
                {showAuthorHeader ? (
                  <Text
                    style={[
                      styles.author,
                      { color: isMine ? colors.primary : colors.onSurfaceVariant },
                    ]}
                  >
                    {senderLabel}
                  </Text>
                ) : (
                  <View />
                )}
                <View style={styles.metaRight}>
                  {epTag && (
                    <View style={[styles.epTag, { backgroundColor: 'rgba(208, 188, 255, 0.14)' }]}>
                      <Text style={[styles.epTagText, { color: colors.primary }]}>{epTag}</Text>
                    </View>
                  )}
                  {(showAuthorHeader || isLastInGroup) && (
                    <Text style={[styles.time, { color: colors.outline }]}>
                      {isSending ? 'Sending...' : formatChatTime(message.created_at)}
                      {!isSending && message.edited_at ? ' · edited' : ''}
                    </Text>
                  )}
                  {!isSending && !isFailed && (
                    <Pressable
                      onPress={() => {
                        hapticLight()
                        onLongPress(message)
                      }}
                      hitSlop={8}
                    >
                      <Ionicons name="ellipsis-horizontal" size={14} color={colors.outline} />
                    </Pressable>
                  )}
                </View>
              </View>
            )}

            {/* Quoted Reply (tappable to jump to quoted message) */}
            {message.reply_to_id && replyText ? (
              <Pressable
                onPress={() => {
                  if (!message.reply_to_id || !onPressReplyQuote) return
                  hapticLight()
                  onPressReplyQuote(message.reply_to_id)
                }}
                disabled={!onPressReplyQuote}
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
              </Pressable>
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
                {sticker && !message.tmdb_id ? (
                  <Image
                    source={sticker.source}
                    style={styles.stickerImg}
                    contentFit="contain"
                    accessibilityLabel={sticker.name}
                  />
                ) : null}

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

                {!showTopRow && (isLastInGroup || isSending || message.edited_at) && (
                  <Text style={[styles.inlineMetaTime, { color: colors.outline }]}>
                    {isSending ? 'Sending...' : formatChatTime(message.created_at)}
                    {!isSending && message.edited_at ? ' · edited' : ''}
                  </Text>
                )}
              </>
            )}
          </Pressable>

          {/* Optimistic Failure Retry Controls */}
          {isFailed && (
            <View style={styles.failedRow}>
              <Pressable
                onPress={() => onRetryFailed?.(message)}
                style={[styles.failedPill, { backgroundColor: 'rgba(239, 68, 68, 0.16)' }]}
              >
                <Ionicons name="refresh" size={12} color={colors.error} />
                <Text style={[styles.failedText, { color: colors.error }]}>Failed · Tap to retry</Text>
              </Pressable>
              {onDismissFailed && (
                <Pressable onPress={() => onDismissFailed(message)} hitSlop={8}>
                  <Ionicons name="close-circle" size={16} color={colors.outline} />
                </Pressable>
              )}
            </View>
          )}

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
      </RNAnimated.View>
    </View>
  )
})

const styles = StyleSheet.create({
  rowOuter: {
    width: '100%',
    position: 'relative',
    justifyContent: 'center',
  },
  swipeCue: {
    position: 'absolute',
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swipeCueLeft: { left: 4 },
  swipeCueRight: { right: 4 },
  wrap: { maxWidth: '88%', gap: 4 },
  wrapMine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  wrapOther: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  bubble: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 6,
    minWidth: 120,
    overflow: 'hidden',
  },
  highlightOverlay: {
    borderRadius: 15,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  author: { fontFamily: 'Inter_700Bold', fontSize: 11 },
  metaRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  epTag: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6 },
  epTagText: { fontFamily: 'Inter_700Bold', fontSize: 10 },
  time: { fontFamily: 'Inter_400Regular', fontSize: 10 },
  inlineMetaTime: {
    fontFamily: 'Inter_400Regular',
    fontSize: 10,
    alignSelf: 'flex-end',
    marginTop: -2,
  },
  replyQuote: {
    borderLeftWidth: 2,
    paddingLeft: 8,
    paddingVertical: 4,
    borderRadius: 4,
    gap: 1,
  },
  replyAuthor: { fontFamily: 'Inter_700Bold', fontSize: 11 },
  replyText: { fontFamily: 'Inter_400Regular', fontSize: 12 },
  lockedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
  },
  lockedText: { fontFamily: 'Inter_600SemiBold', fontSize: 12 },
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
  stickerImg: { width: 168, height: 168 },
  mediaTitle: { fontFamily: 'Inter_700Bold', fontSize: 13 },
  mediaKind: { fontFamily: 'Inter_600SemiBold', fontSize: 11 },
  body: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 19 },
  failedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  failedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  failedText: { fontFamily: 'Inter_600SemiBold', fontSize: 11 },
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
  reactionCount: { fontFamily: 'Inter_700Bold', fontSize: 11 },
})
