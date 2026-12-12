import { memo, useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import Toast from 'react-native-toast-message'
import { useTheme } from '@/contexts/ThemeContext'
import { OverlaySheet } from '@/components/ui/OverlaySheet'
import { useFriendships } from '@/lib/queries/friends'
import { useCreateShowClub } from '@/lib/queries/chats'
import { hapticLight, hapticSuccess } from '@/utils/haptics'

interface StartShowClubModalProps {
  visible: boolean
  onClose: () => void
  tmdbId: number
  title: string
  posterPath: string | null
}

export const StartShowClubModal = memo(function StartShowClubModal({
  visible,
  onClose,
  tmdbId,
  title,
  posterPath,
}: StartShowClubModalProps) {
  const { colors } = useTheme()
  const { data: friendships, isLoading } = useFriendships()
  const createClub = useCreateShowClub()

  const [clubName, setClubName] = useState(`${title} Club`)
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  useEffect(() => {
    if (visible) {
      setClubName(`${title} Club`.slice(0, 60))
    }
  }, [visible, title])

  const accepted = (friendships ?? []).filter((f) => f.direction === 'accepted')

  const toggleFriend = (uid: string) => {
    hapticLight()
    setSelectedIds((prev) => (prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]))
  }

  const handleClose = () => {
    Keyboard.dismiss()
    onClose()
  }

  const handleCreate = async () => {
    try {
      const threadId = await createClub.mutateAsync({
        tmdbId,
        title,
        posterPath,
        clubName: clubName.trim() || `${title} Club`,
        memberIds: selectedIds,
      })
      hapticSuccess()
      setSelectedIds([])
      handleClose()
      router.push(`/chats/${threadId}` as any)
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: 'Could not start Show Club',
        text2: err instanceof Error ? err.message : 'Try again.',
      })
    }
  }

  return (
    <OverlaySheet visible={visible} onClose={handleClose} maxHeight="88%">
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.onSurface }]} numberOfLines={1}>
            Start Spoiler-Safe Show Club
          </Text>
          <Text style={[styles.subtitle, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
            Episode-gated group chat for {title}
          </Text>
        </View>
        <Pressable onPress={handleClose} hitSlop={8}>
          <Ionicons name="close" size={22} color={colors.onSurfaceVariant} />
        </Pressable>
      </View>

      <TextInput
        value={clubName}
        onChangeText={setClubName}
        placeholder="Club name (e.g. Severance Club)"
        placeholderTextColor={colors.outline}
        maxLength={60}
        style={[
          styles.input,
          { backgroundColor: colors.surfaceContainerHighest, color: colors.onSurface },
        ]}
      />

      <Text style={[styles.sectionLabel, { color: colors.onSurfaceVariant }]}>
        Invite friends (optional)
      </Text>

      <ScrollView
        style={styles.list}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {isLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginVertical: 20 }} />
        ) : accepted.length === 0 ? (
          <Text style={[styles.empty, { color: colors.onSurfaceVariant }]}>
            Add friends first from Profile → Friends to invite them to a Show Club.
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
                    backgroundColor: picked ? 'rgba(208, 188, 255, 0.12)' : 'transparent',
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
        onPress={handleCreate}
        disabled={createClub.isPending}
        style={[styles.createBtn, { backgroundColor: colors.primary }]}
      >
        {createClub.isPending ? (
          <ActivityIndicator size="small" color={colors.onPrimary} />
        ) : (
          <Text style={[styles.createText, { color: colors.onPrimary }]}>
            {selectedIds.length > 0
              ? `Create Club (${selectedIds.length + 1} members)`
              : 'Create Show Club'}
          </Text>
        )}
      </Pressable>
    </OverlaySheet>
  )
})

const styles = StyleSheet.create({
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
    marginBottom: 12,
  },
  sectionLabel: { fontFamily: 'Inter', fontSize: 12, fontWeight: '600', marginBottom: 8 },
  list: { maxHeight: 240, marginBottom: 14 },
  empty: { fontFamily: 'Inter', fontSize: 13, textAlign: 'center', paddingVertical: 20 },
  friendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700' },
  friendName: { fontFamily: 'Inter', fontSize: 14, fontWeight: '600' },
  friendHandle: { fontFamily: 'Inter', fontSize: 12 },
  createBtn: {
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: 'center',
  },
  createText: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700' },
})
