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
import {
  useAddSharedListItem,
  useCreateSharedList,
  useSharedLists,
} from '@/lib/queries/sharedLists'
import { hapticLight, hapticSuccess } from '@/utils/haptics'

interface AddToSharedListModalProps {
  visible: boolean
  onClose: () => void
  mediaType: 'show' | 'movie'
  tmdbId: number
  title: string
  posterPath: string | null
}

export const AddToSharedListModal = memo(function AddToSharedListModal({
  visible,
  onClose,
  mediaType,
  tmdbId,
  title,
  posterPath,
}: AddToSharedListModalProps) {
  const { colors } = useTheme()
  const { data: lists, isLoading } = useSharedLists()
  const addItem = useAddSharedListItem()
  const createList = useCreateSharedList()

  const [newListName, setNewListName] = useState('')

  const handleAdd = async (listId: string, listName: string) => {
    hapticLight()
    try {
      await addItem.mutateAsync({
        listId,
        mediaType,
        tmdbId,
        title,
        posterPath,
      })
      hapticSuccess()
      Toast.show({
        type: 'success',
        text1: `Added to "${listName}"`,
      })
      onClose()
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: 'Could not add',
        text2: err instanceof Error ? err.message : 'Try again.',
      })
    }
  }

  const handleQuickCreate = async () => {
    const clean = newListName.trim()
    if (!clean) return
    try {
      const listId = await createList.mutateAsync({ name: clean })
      await addItem.mutateAsync({
        listId,
        mediaType,
        tmdbId,
        title,
        posterPath,
      })
      hapticSuccess()
      setNewListName('')
      Toast.show({
        type: 'success',
        text1: `Created "${clean}" & added`,
      })
      onClose()
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: 'Could not create list',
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
                Add to Shared List
              </Text>
              <Text style={[styles.subtitle, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
                {title}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={colors.onSurfaceVariant} />
            </Pressable>
          </View>

          <View style={styles.createRow}>
            <TextInput
              value={newListName}
              onChangeText={setNewListName}
              placeholder="New list (e.g. Friday Movie Night)"
              placeholderTextColor={colors.outline}
              maxLength={60}
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceContainerHighest,
                  color: colors.onSurface,
                },
              ]}
              onSubmitEditing={handleQuickCreate}
              returnKeyType="done"
            />
            <Pressable
              onPress={handleQuickCreate}
              disabled={!newListName.trim() || createList.isPending}
              style={[
                styles.createBtn,
                {
                  backgroundColor: newListName.trim()
                    ? colors.primary
                    : colors.surfaceContainerHighest,
                },
              ]}
            >
              <Ionicons
                name="add"
                size={20}
                color={newListName.trim() ? colors.onPrimary : colors.onSurfaceVariant}
              />
            </Pressable>
          </View>

          <ScrollView
            style={styles.list}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {isLoading ? (
              <ActivityIndicator color={colors.primary} style={{ marginVertical: 20 }} />
            ) : (lists ?? []).length === 0 ? (
              <Text style={[styles.empty, { color: colors.onSurfaceVariant }]}>
                No shared lists yet. Create one above!
              </Text>
            ) : (
              (lists ?? []).map((list) => (
                <Pressable
                  key={list.id}
                  onPress={() => handleAdd(list.id, list.name)}
                  disabled={addItem.isPending}
                  style={[styles.listRow, { borderColor: 'rgba(255,255,255,0.06)' }]}
                >
                  <View style={[styles.listIcon, { backgroundColor: colors.surfaceContainerHighest }]}>
                    <Ionicons name="list-outline" size={18} color={colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.listName, { color: colors.onSurface }]}>{list.name}</Text>
                    <Text style={[styles.listMeta, { color: colors.onSurfaceVariant }]}>
                      {list.member_count} member{list.member_count !== 1 ? 's' : ''} · {list.item_count} title
                      {list.item_count !== 1 ? 's' : ''}
                    </Text>
                  </View>
                  <Ionicons name="add-circle-outline" size={22} color={colors.primary} />
                </Pressable>
              ))
            )}
          </ScrollView>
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
  createRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  input: {
    flex: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontFamily: 'Inter',
    fontSize: 14,
  },
  createBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { maxHeight: 280 },
  empty: {
    fontFamily: 'Inter',
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: 20,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
  },
  listIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listName: { fontFamily: 'Inter', fontSize: 15, fontWeight: '600' },
  listMeta: { fontFamily: 'Inter', fontSize: 12, marginTop: 1 },
})
