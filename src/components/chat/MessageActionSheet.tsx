import { memo } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@/contexts/ThemeContext'
import { OverlaySheet } from '@/components/ui/OverlaySheet'
import { CHAT_REACTION_EMOJIS } from './MessageBubble'
import { hapticLight } from '@/utils/haptics'
import type { ChatMessageView } from '@/types'

interface MessageActionSheetProps {
  message: ChatMessageView | null
  currentUserId: string | null
  canModerate?: boolean
  onClose: () => void
  onReact: (messageId: string, emoji: string) => void
  onReply: (message: ChatMessageView) => void
  onEdit: (message: ChatMessageView) => void
  onDelete: (message: ChatMessageView) => void
}

export const MessageActionSheet = memo(function MessageActionSheet({
  message,
  currentUserId,
  canModerate = false,
  onClose,
  onReact,
  onReply,
  onEdit,
  onDelete,
}: MessageActionSheetProps) {
  const { colors } = useTheme()
  if (!message) return null

  const isMine = !!currentUserId && message.sender_id === currentUserId
  const canEdit = isMine && !message.spoiler_locked && message.body.trim().length > 0
  const canDelete = isMine || canModerate

  return (
    <OverlaySheet visible={!!message} onClose={onClose} maxHeight="55%">
      <View style={styles.emojiBar}>
        {CHAT_REACTION_EMOJIS.map((emoji) => {
          const users = message.reactions?.[emoji] ?? []
          const reacted = !!currentUserId && users.includes(currentUserId)
          return (
            <Pressable
              key={emoji}
              onPress={() => {
                hapticLight()
                onReact(message.id, emoji)
                onClose()
              }}
              style={[
                styles.emojiBtn,
                {
                  backgroundColor: reacted
                    ? 'rgba(208, 188, 255, 0.22)'
                    : colors.surfaceContainerHighest,
                  borderColor: reacted ? colors.primary : 'transparent',
                },
              ]}
            >
              <Text style={styles.emoji}>{emoji}</Text>
            </Pressable>
          )
        })}
      </View>

      <View style={styles.actions}>
        <Pressable
          onPress={() => {
            hapticLight()
            onReply(message)
            onClose()
          }}
          style={styles.actionRow}
        >
          <Ionicons name="return-up-back-outline" size={20} color={colors.onSurface} />
          <Text style={[styles.actionLabel, { color: colors.onSurface }]}>Reply</Text>
        </Pressable>

        {canEdit && (
          <Pressable
            onPress={() => {
              hapticLight()
              onEdit(message)
              onClose()
            }}
            style={styles.actionRow}
          >
            <Ionicons name="pencil-outline" size={20} color={colors.onSurface} />
            <Text style={[styles.actionLabel, { color: colors.onSurface }]}>Edit</Text>
          </Pressable>
        )}

        {canDelete && (
          <Pressable
            onPress={() => {
              hapticLight()
              onDelete(message)
              onClose()
            }}
            style={styles.actionRow}
          >
            <Ionicons name="trash-outline" size={20} color={colors.error} />
            <Text style={[styles.actionLabel, { color: colors.error }]}>Delete</Text>
          </Pressable>
        )}
      </View>
    </OverlaySheet>
  )
})

const styles = StyleSheet.create({
  emojiBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 14,
  },
  emojiBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 20 },
  actions: { gap: 4 },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 6,
  },
  actionLabel: { fontFamily: 'Inter', fontSize: 15, fontWeight: '600' },
})
