import { memo, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@/contexts/ThemeContext'
import { OverlaySheet } from '@/components/ui/OverlaySheet'
import { AttachTitleSheet } from './AttachTitleSheet'
import { StickerPickerSheet } from './StickerPickerSheet'
import type { ChatStickerRef } from '@/lib/stickers'
import { getImageUrl } from '@/lib/tmdb'
import { hapticLight } from '@/utils/haptics'
import type { ChatMediaAttachment, ChatMessageView } from '@/types'

interface ChatComposerProps {
  placeholder: string
  keyboardOpen: boolean
  isPending: boolean
  typingLabel?: string | null
  replyingTo: ChatMessageView | null
  editingMessage: ChatMessageView | null
  showEpisodeLockOption?: boolean
  onCancelReplyOrEdit: () => void
  onTyping?: () => void
  onFocusInput?: () => void
  onSend: (payload: {
    body: string
    replyToId: string | null
    isSpoiler: boolean
    spoilerSeason: number | null
    spoilerEpisode: number | null
    attachment: ChatMediaAttachment | null
    sticker: ChatStickerRef | null
  }) => Promise<void>
  onSaveEdit: (messageId: string, newBody: string) => Promise<void>
}

export const ChatComposer = memo(function ChatComposer({
  placeholder,
  keyboardOpen,
  isPending,
  typingLabel,
  replyingTo,
  editingMessage,
  showEpisodeLockOption = false,
  onCancelReplyOrEdit,
  onTyping,
  onFocusInput,
  onSend,
  onSaveEdit,
}: ChatComposerProps) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const inputRef = useRef<TextInput>(null)

  const [draft, setDraft] = useState('')
  const [isSpoiler, setIsSpoiler] = useState(false)
  const [attachment, setAttachment] = useState<ChatMediaAttachment | null>(null)
  const [showAttach, setShowAttach] = useState(false)
  const [showStickers, setShowStickers] = useState(false)
  const [showEpPicker, setShowEpPicker] = useState(false)
  const [epSeasonInput, setEpSeasonInput] = useState('1')
  const [epNumberInput, setEpNumberInput] = useState('')
  const [spoilerSeason, setSpoilerSeason] = useState<number | null>(null)
  const [spoilerEpisode, setSpoilerEpisode] = useState<number | null>(null)

  useEffect(() => {
    if (editingMessage) {
      setDraft(editingMessage.body)
      setAttachment(null)
      setIsSpoiler(false)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [editingMessage])

  useEffect(() => {
    if (replyingTo) {
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [replyingTo])

  // For new messages, allow rapid sending without waiting on network round-trips;
  // only lock submit during an edit save so edited text isn't lost on error.
  const canSubmit = editingMessage
    ? draft.trim().length > 0 && !isPending
    : draft.trim().length > 0 || !!attachment

  const handleSubmit = async () => {
    if (!canSubmit) return
    if (editingMessage) {
      await onSaveEdit(editingMessage.id, draft.trim())
      setDraft('')
      return
    }
    const payload = {
      body: draft,
      replyToId: replyingTo?.id ?? null,
      isSpoiler,
      spoilerSeason,
      spoilerEpisode,
      attachment,
      sticker: null,
    }
    // Clear composer synchronously so optimistic messaging feels instant
    setDraft('')
    setIsSpoiler(false)
    setAttachment(null)
    setSpoilerSeason(null)
    setSpoilerEpisode(null)
    void onSend(payload)
  }

  const posterUri = attachment ? getImageUrl(attachment.media_poster_path, 'w185') : null

  return (
    <View
      style={[
        styles.wrapper,
        {
          backgroundColor: colors.surfaceContainer,
          borderTopColor: 'rgba(255,255,255,0.08)',
          paddingBottom: keyboardOpen ? 10 : Math.max(insets.bottom, 12),
        },
      ]}
    >
      {/* Typing indicator */}
      {typingLabel ? (
        <Text style={[styles.typingText, { color: colors.primary }]}>{typingLabel}</Text>
      ) : null}

      {/* Reply / Edit Banner */}
      {(replyingTo || editingMessage) && (
        <View
          style={[
            styles.contextBanner,
            { backgroundColor: colors.surfaceContainerHighest, borderLeftColor: colors.primary },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.contextTitle, { color: colors.primary }]}>
              {editingMessage
                ? 'Editing message'
                : `Replying to ${replyingTo?.sender_username ? `@${replyingTo.sender_username}` : 'message'}`}
            </Text>
            <Text style={[styles.contextSub, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
              {editingMessage
                ? editingMessage.body
                : replyingTo?.spoiler_locked || replyingTo?.is_spoiler
                  ? '🔒 Spoiler message'
                  : replyingTo?.body || replyingTo?.media_title || ''}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              if (editingMessage) setDraft('')
              onCancelReplyOrEdit()
            }}
            hitSlop={8}
          >
            <Ionicons name="close" size={18} color={colors.onSurfaceVariant} />
          </Pressable>
        </View>
      )}

      {/* Attached Title Chip */}
      {attachment && (
        <View style={[styles.attachPreview, { backgroundColor: colors.surfaceContainerHighest }]}>
          {posterUri ? (
            <Image source={{ uri: posterUri }} style={styles.attachPoster} contentFit="cover" />
          ) : (
            <Ionicons name="film-outline" size={16} color={colors.primary} />
          )}
          <View style={{ flex: 1 }}>
            <Text style={[styles.attachTitle, { color: colors.onSurface }]} numberOfLines={1}>
              {attachment.media_title}
            </Text>
            <Text style={[styles.attachKind, { color: colors.onSurfaceVariant }]}>
              {attachment.media_type === 'show' ? 'TV Show' : 'Movie'} attached
            </Text>
          </View>
          <Pressable onPress={() => setAttachment(null)} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={colors.outline} />
          </Pressable>
        </View>
      )}

      {/* Active Episode Lock Tag (Show Clubs) */}
      {spoilerSeason !== null && spoilerEpisode !== null && (
        <View style={styles.epLockBadgeRow}>
          <Pressable
            onPress={() => {
              setSpoilerSeason(null)
              setSpoilerEpisode(null)
            }}
            style={[styles.epLockPill, { backgroundColor: 'rgba(208, 188, 255, 0.16)' }]}
          >
            <Ionicons name="lock-closed" size={12} color={colors.primary} />
            <Text style={[styles.epLockText, { color: colors.primary }]}>
              Spoiler gated to S{String(spoilerSeason).padStart(2, '0')}E
              {String(spoilerEpisode).padStart(2, '0')} ✕
            </Text>
          </Pressable>
        </View>
      )}

      {/* Input Row */}
      <View style={styles.inputRow}>
        {!editingMessage && (
          <>
            <Pressable
              onPress={() => {
                hapticLight()
                setShowAttach(true)
              }}
              accessibilityLabel="Attach movie or show"
              style={[styles.iconBtn, { backgroundColor: colors.surfaceContainerHighest }]}
            >
              <Ionicons name="add" size={20} color={colors.primary} />
            </Pressable>

            <Pressable
              onPress={() => {
                hapticLight()
                if (showEpisodeLockOption) {
                  setShowEpPicker(true)
                } else {
                  setIsSpoiler((v) => !v)
                }
              }}
              accessibilityLabel="Spoiler option"
              style={[
                styles.iconBtn,
                {
                  backgroundColor:
                    isSpoiler || spoilerEpisode !== null
                      ? colors.primary
                      : colors.surfaceContainerHighest,
                },
              ]}
            >
              <Ionicons
                name={showEpisodeLockOption ? 'lock-closed-outline' : 'eye-off-outline'}
                size={17}
                color={
                  isSpoiler || spoilerEpisode !== null
                    ? colors.onPrimary
                    : colors.onSurfaceVariant
                }
              />
            </Pressable>

            <Pressable
              onPress={() => {
                hapticLight()
                setShowStickers(true)
              }}
              accessibilityLabel="Send a sticker"
              style={[styles.iconBtn, { backgroundColor: colors.surfaceContainerHighest }]}
            >
              <Ionicons name="happy-outline" size={20} color={colors.onSurfaceVariant} />
            </Pressable>
          </>
        )}

        <TextInput
          ref={inputRef}
          value={draft}
          onChangeText={(txt) => {
            setDraft(txt)
            if (txt.trim().length > 0) onTyping?.()
          }}
          placeholder={placeholder}
          placeholderTextColor={colors.outline}
          maxLength={500}
          multiline
          onFocus={onFocusInput}
          style={[
            styles.input,
            {
              backgroundColor: colors.surfaceContainerHighest,
              color: colors.onSurface,
            },
          ]}
        />

        <Pressable
          onPress={handleSubmit}
          disabled={!canSubmit}
          accessibilityLabel={editingMessage ? 'Save edit' : 'Send message'}
          style={[
            styles.sendBtn,
            {
              backgroundColor: canSubmit ? colors.primary : colors.surfaceContainerHighest,
            },
          ]}
        >
          {editingMessage && isPending ? (
            <ActivityIndicator size="small" color={colors.onPrimary} />
          ) : (
            <Ionicons
              name={editingMessage ? 'checkmark' : 'send'}
              size={16}
              color={canSubmit ? colors.onPrimary : colors.onSurfaceVariant}
            />
          )}
        </Pressable>
      </View>

      <AttachTitleSheet
        visible={showAttach}
        onClose={() => setShowAttach(false)}
        onSelect={setAttachment}
      />

      <StickerPickerSheet
        visible={showStickers}
        onClose={() => setShowStickers(false)}
        onSelect={(sticker) => {
          // WhatsApp-style: tap sends immediately as its own message.
          // Typed draft / title attachment are left untouched.
          void onSend({
            body: '',
            replyToId: replyingTo?.id ?? null,
            isSpoiler: false,
            spoilerSeason: null,
            spoilerEpisode: null,
            attachment: null,
            sticker: { slug: sticker.slug, name: sticker.name },
          })
        }}
      />

      {/* Club Spoiler Gate Picker Sheet */}
      <OverlaySheet
        visible={showEpPicker}
        onClose={() => setShowEpPicker(false)}
        maxHeight="70%"
      >
        <Text style={[styles.sheetTitle, { color: colors.onSurface }]}>Spoiler Gate</Text>
        <Text style={[styles.sheetSub, { color: colors.onSurfaceVariant }]}>
          Hide this message behind a tap-to-reveal blur, or lock it until club members mark an episode watched.
        </Text>

        <Pressable
          onPress={() => {
            setIsSpoiler((v) => !v)
            setSpoilerSeason(null)
            setSpoilerEpisode(null)
            setShowEpPicker(false)
          }}
          style={[
            styles.spoilerModeRow,
            {
              backgroundColor: isSpoiler ? 'rgba(208, 188, 255, 0.14)' : colors.surfaceContainerHighest,
              borderColor: isSpoiler ? colors.primary : 'transparent',
            },
          ]}
        >
          <Ionicons name="eye-off-outline" size={18} color={colors.primary} />
          <Text style={{ flex: 1, color: colors.onSurface, fontWeight: '600', fontSize: 14 }}>
            {isSpoiler ? 'Tap-to-reveal spoiler enabled' : 'Tap-to-reveal spoiler'}
          </Text>
        </Pressable>

        <Text style={[styles.epPickerLabel, { color: colors.onSurfaceVariant }]}>
          Or lock until episode watched:
        </Text>
        <View style={styles.epInputRow}>
          <TextInput
            value={epSeasonInput}
            onChangeText={setEpSeasonInput}
            keyboardType="number-pad"
            placeholder="Season"
            placeholderTextColor={colors.outline}
            maxLength={2}
            style={[
              styles.epInput,
              { backgroundColor: colors.surfaceContainerHighest, color: colors.onSurface },
            ]}
          />
          <TextInput
            value={epNumberInput}
            onChangeText={setEpNumberInput}
            keyboardType="number-pad"
            placeholder="Episode #"
            placeholderTextColor={colors.outline}
            maxLength={3}
            style={[
              styles.epInput,
              { backgroundColor: colors.surfaceContainerHighest, color: colors.onSurface },
            ]}
          />
          <Pressable
            onPress={() => {
              const s = parseInt(epSeasonInput, 10)
              const ep = parseInt(epNumberInput, 10)
              if (Number.isFinite(s) && s > 0 && Number.isFinite(ep) && ep > 0) {
                setSpoilerSeason(s)
                setSpoilerEpisode(ep)
                setIsSpoiler(false)
                setShowEpPicker(false)
              }
            }}
            style={[styles.epApplyBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={{ color: colors.onPrimary, fontWeight: '700', fontSize: 13 }}>Lock</Text>
          </Pressable>
        </View>
      </OverlaySheet>
    </View>
  )
})

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: 14,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  typingText: { fontFamily: 'Inter_600SemiBold', fontSize: 11, paddingHorizontal: 4 },
  contextBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderLeftWidth: 3,
  },
  contextTitle: { fontFamily: 'Inter_700Bold', fontSize: 11 },
  contextSub: { fontFamily: 'Inter_400Regular', fontSize: 12 },
  attachPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: 10,
  },
  attachPoster: { width: 28, height: 42, borderRadius: 4 },
  attachTitle: { fontFamily: 'Inter_700Bold', fontSize: 13 },
  attachKind: { fontFamily: 'Inter_400Regular', fontSize: 11 },
  epLockBadgeRow: { flexDirection: 'row' },
  epLockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  epLockText: { fontFamily: 'Inter_700Bold', fontSize: 11 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    minHeight: 38,
    maxHeight: 96,
    borderRadius: 19,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetTitle: { fontFamily: 'Inter_700Bold', fontSize: 18, marginBottom: 4 },
  sheetSub: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, marginBottom: 14 },
  spoilerModeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 13,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 14,
  },
  epPickerLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 12, marginBottom: 8 },
  epInputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  epInput: {
    flex: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
  },
  epApplyBtn: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 12,
  },
})
