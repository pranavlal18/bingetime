import { memo, useState } from 'react'
import {
  Modal,
  View,
  Text,
  Pressable,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  ActivityIndicator,
  StyleSheet,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import Toast from 'react-native-toast-message'
import { useTheme } from '@/contexts/ThemeContext'
import { useFriendships, useSendRecommendation } from '@/lib/queries/friends'
import { hapticLight, hapticSuccess } from '@/utils/haptics'

interface RecommendModalProps {
  visible: boolean
  onClose: () => void
  mediaType: 'show' | 'movie'
  tmdbId: number
  title: string
  posterPath: string | null
}

export const RecommendModal = memo(function RecommendModal({
  visible,
  onClose,
  mediaType,
  tmdbId,
  title,
  posterPath,
}: RecommendModalProps) {
  const { colors } = useTheme()
  const { data: friendships, isLoading } = useFriendships()
  const sendMutation = useSendRecommendation()

  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [note, setNote] = useState('')

  const accepted = (friendships ?? []).filter((f) => f.direction === 'accepted')

  const toggleFriend = (id: string) => {
    hapticLight()
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const handleSend = async () => {
    if (selectedIds.length === 0) return
    try {
      await sendMutation.mutateAsync({
        recipientIds: selectedIds,
        mediaType,
        tmdbId,
        title,
        posterPath,
        note,
      })
      hapticSuccess()
      Toast.show({
        type: 'success',
        text1: 'Recommendation sent',
        text2: `Shared "${title}" with ${selectedIds.length} friend${selectedIds.length > 1 ? 's' : ''}.`,
      })
      setSelectedIds([])
      setNote('')
      onClose()
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: 'Could not send',
        text2: err instanceof Error ? err.message : 'Try again.',
      })
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <KeyboardAvoidingView
          behavior="padding"
          style={styles.keyboardAvoid}
        >
          <Pressable
            style={[styles.sheet, { backgroundColor: colors.surfaceContainer }]}
            onPress={(e) => e.stopPropagation()}
          >
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.onSurface }]} numberOfLines={1}>
                Recommend "{title}"
              </Text>
              <Text style={[styles.subtitle, { color: colors.onSurfaceVariant }]}>
                Pick friends to send this {mediaType} to
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={colors.onSurfaceVariant} />
            </Pressable>
          </View>

          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Add a quick note (optional, e.g. 'Watch past ep 2!')"
            placeholderTextColor={colors.outline}
            maxLength={200}
            style={[
              styles.input,
              {
                backgroundColor: colors.surfaceContainerHighest,
                color: colors.onSurface,
              },
            ]}
          />

          <ScrollView
            style={styles.list}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {isLoading ? (
              <ActivityIndicator color={colors.primary} style={{ marginVertical: 24 }} />
            ) : accepted.length === 0 ? (
              <Text style={[styles.empty, { color: colors.onSurfaceVariant }]}>
                Add friends first from Profile → Friends to send recommendations.
              </Text>
            ) : (
              accepted.map((item) => {
                const picked = selectedIds.includes(item.friend.id)
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => toggleFriend(item.friend.id)}
                    style={[
                      styles.friendRow,
                      {
                        backgroundColor: picked
                          ? 'rgba(208, 188, 255, 0.12)'
                          : 'transparent',
                        borderColor: picked ? colors.primary : 'rgba(255,255,255,0.06)',
                      },
                    ]}
                  >
                    <View style={[styles.avatar, { backgroundColor: colors.surfaceContainerHighest }]}>
                      <Text style={[styles.avatarText, { color: colors.primary }]}>
                        {(item.friend.display_name || item.friend.username)[0]?.toUpperCase()}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.friendName, { color: colors.onSurface }]}>
                        {item.friend.display_name || item.friend.username}
                      </Text>
                      <Text style={[styles.friendHandle, { color: colors.onSurfaceVariant }]}>
                        @{item.friend.username}
                      </Text>
                    </View>
                    <Ionicons
                      name={picked ? 'checkmark-circle' : 'ellipse-outline'}
                      size={22}
                      color={picked ? colors.primary : colors.outlineVariant}
                    />
                  </Pressable>
                )
              })
            )}
          </ScrollView>

          <Pressable
            onPress={handleSend}
            disabled={selectedIds.length === 0 || sendMutation.isPending}
            style={[
              styles.sendBtn,
              {
                backgroundColor:
                  selectedIds.length > 0 ? colors.primary : colors.surfaceContainerHighest,
              },
            ]}
          >
            {sendMutation.isPending ? (
              <ActivityIndicator size="small" color={colors.onPrimary} />
            ) : (
              <Text
                style={[
                  styles.sendText,
                  {
                    color:
                      selectedIds.length > 0 ? colors.onPrimary : colors.onSurfaceVariant,
                  },
                ]}
              >
                {selectedIds.length > 0
                  ? `Send to ${selectedIds.length} friend${selectedIds.length > 1 ? 's' : ''}`
                  : 'Select friends'}
              </Text>
            )}
          </Pressable>
        </Pressable>
        </KeyboardAvoidingView>
      </Pressable>
    </Modal>
  )
})

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  keyboardAvoid: {
    width: '100%',
    maxHeight: '88%',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '100%',
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignSelf: 'center',
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  title: { fontFamily: 'Inter', fontSize: 18, fontWeight: '700' },
  subtitle: { fontFamily: 'Inter', fontSize: 13, marginTop: 2 },
  input: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontFamily: 'Inter',
    fontSize: 14,
    marginBottom: 14,
  },
  list: { maxHeight: 260, marginBottom: 14 },
  empty: {
    fontFamily: 'Inter',
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: 24,
  },
  friendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700' },
  friendName: { fontFamily: 'Inter', fontSize: 15, fontWeight: '600' },
  friendHandle: { fontFamily: 'Inter', fontSize: 12 },
  sendBtn: {
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendText: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700' },
})
