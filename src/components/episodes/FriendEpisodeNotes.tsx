import { memo, useEffect, useState } from 'react'
import { View, Text, TextInput, Pressable, ActivityIndicator, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import Toast from 'react-native-toast-message'
import { useTheme } from '@/contexts/ThemeContext'
import {
  useDeleteEpisodeNote,
  useEpisodeNotes,
  useSaveEpisodeNote,
} from '@/lib/queries/friends'
import { hapticLight, hapticSuccess } from '@/utils/haptics'

interface FriendEpisodeNotesProps {
  tmdbId: number | null
  seasonNumber: number
  episodeNumber: number
  callerWatched: boolean
  onFocusInput?: () => void
}

export const FriendEpisodeNotes = memo(function FriendEpisodeNotes({
  tmdbId,
  seasonNumber,
  episodeNumber,
  callerWatched,
  onFocusInput,
}: FriendEpisodeNotesProps) {
  const { colors } = useTheme()
  const { data, isLoading } = useEpisodeNotes(tmdbId, seasonNumber, episodeNumber)
  const saveNote = useSaveEpisodeNote()
  const deleteNote = useDeleteEpisodeNote()

  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState(false)

  useEffect(() => {
    setDraft(data?.myNote?.note ?? '')
    setEditing(false)
  }, [data?.myNote?.note, tmdbId, seasonNumber, episodeNumber])

  if (!tmdbId) return null

  const handleSave = async () => {
    const clean = draft.trim()
    if (!clean) return
    try {
      await saveNote.mutateAsync({
        tmdbId,
        seasonNumber,
        episodeNumber,
        note: clean,
      })
      hapticSuccess()
      setEditing(false)
      Toast.show({ type: 'success', text1: 'Episode reaction saved' })
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: 'Could not save note',
        text2: err instanceof Error ? err.message : 'Try again.',
      })
    }
  }

  const handleDelete = async () => {
    try {
      await deleteNote.mutateAsync({ tmdbId, seasonNumber, episodeNumber })
      hapticLight()
      setDraft('')
      setEditing(false)
    } catch {
      // ignore
    }
  }

  const friendNotes = data?.friendNotes ?? []

  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <Ionicons name="chatbubble-ellipses-outline" size={16} color={colors.primary} />
        <Text style={[styles.title, { color: colors.onSurface }]}>Friend Reactions</Text>
      </View>

      {/* Own Note Editor */}
      {callerWatched && (
        <View
          style={[
            styles.myCard,
            {
              backgroundColor: colors.surfaceContainerHighest,
              borderColor: 'rgba(255,255,255,0.06)',
            },
          ]}
        >
          {editing || !data?.myNote ? (
            <View style={{ gap: 8 }}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                onFocus={onFocusInput}
                placeholder="Leave a 1-line reaction for friends (spoiler-safe)..."
                placeholderTextColor={colors.outline}
                maxLength={280}
                multiline
                style={[styles.input, { color: colors.onSurface }]}
              />
              <View style={styles.myActions}>
                {data?.myNote && (
                  <Pressable onPress={() => setEditing(false)}>
                    <Text style={{ color: colors.onSurfaceVariant, fontSize: 12, fontWeight: '600' }}>
                      Cancel
                    </Text>
                  </Pressable>
                )}
                <Pressable
                  onPress={handleSave}
                  disabled={!draft.trim() || saveNote.isPending}
                  style={[
                    styles.saveBtn,
                    {
                      backgroundColor: draft.trim() ? colors.primary : colors.surfaceContainer,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: draft.trim() ? colors.onPrimary : colors.onSurfaceVariant,
                      fontSize: 12,
                      fontWeight: '700',
                    }}
                  >
                    {saveNote.isPending ? 'Saving...' : 'Post'}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.savedNoteRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.noteAuthor, { color: colors.primary }]}>Your reaction</Text>
                <Text style={[styles.noteBody, { color: colors.onSurface }]}>
                  {data.myNote.note}
                </Text>
              </View>
              <Pressable onPress={() => setEditing(true)} hitSlop={8}>
                <Ionicons name="pencil-outline" size={16} color={colors.onSurfaceVariant} />
              </Pressable>
              <Pressable onPress={handleDelete} hitSlop={8}>
                <Ionicons name="trash-outline" size={16} color={colors.outline} />
              </Pressable>
            </View>
          )}
        </View>
      )}

      {/* Friends' Spoiler-Gated Notes */}
      {isLoading ? (
        <ActivityIndicator size="small" color={colors.primary} style={{ alignSelf: 'flex-start' }} />
      ) : friendNotes.length === 0 ? (
        <Text style={[styles.empty, { color: colors.onSurfaceVariant }]}>
          {callerWatched
            ? 'No friend reactions on this episode yet.'
            : 'Watch this episode to post a reaction or unlock any friend notes.'}
        </Text>
      ) : (
        <View style={{ gap: 8 }}>
          {friendNotes.map((fn) => (
            <View
              key={fn.note_id}
              style={[
                styles.friendNoteCard,
                {
                  backgroundColor: colors.surfaceContainerHighest,
                  borderColor: fn.spoiler_locked ? 'rgba(255,184,105,0.25)' : 'rgba(255,255,255,0.06)',
                },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={[styles.noteAuthor, { color: colors.primary }]}>
                  @{fn.username}
                </Text>
                {fn.spoiler_locked && (
                  <View style={styles.lockPill}>
                    <Ionicons name="lock-closed" size={11} color={colors.tertiary} />
                    <Text style={[styles.lockText, { color: colors.tertiary }]}>Spoiler Shield</Text>
                  </View>
                )}
              </View>
              {fn.spoiler_locked ? (
                <Text style={[styles.lockedHint, { color: colors.onSurfaceVariant }]}>
                  Mark this episode watched to reveal @{fn.username}'s reaction.
                </Text>
              ) : (
                <Text style={[styles.noteBody, { color: colors.onSurface }]}>{fn.note}</Text>
              )}
            </View>
          ))}
        </View>
      )}
    </View>
  )
})

const styles = StyleSheet.create({
  section: { marginTop: 8, marginBottom: 12, gap: 10 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700' },
  myCard: { borderRadius: 12, borderWidth: 1, padding: 12 },
  input: { fontFamily: 'Inter', fontSize: 13, minHeight: 36, padding: 0 },
  myActions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 12 },
  saveBtn: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999 },
  savedNoteRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  friendNoteCard: { borderRadius: 12, borderWidth: 1, padding: 12, gap: 4 },
  noteAuthor: { fontFamily: 'Inter', fontSize: 12, fontWeight: '700' },
  noteBody: { fontFamily: 'Inter', fontSize: 13, lineHeight: 18 },
  lockPill: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  lockText: { fontFamily: 'Inter', fontSize: 11, fontWeight: '700' },
  lockedHint: { fontFamily: 'Inter', fontSize: 12, fontStyle: 'italic' },
  empty: { fontFamily: 'Inter', fontSize: 12, lineHeight: 17 },
})
