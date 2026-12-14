// ─── ShowActionsSheet — stop / resume from the ⋯ button or a long-press ───

import { memo } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@/contexts/ThemeContext'
import { OverlaySheet } from '@/components/ui/OverlaySheet'
import { useStopShow, useResumeShow } from '@/lib/queries/shows'
import { formatStoppedDate } from '@/utils'
import { hapticLight } from '@/utils/haptics'
import type { ShowWithUserData } from '@/lib/queries/shows'

interface ShowActionsSheetProps {
  show: ShowWithUserData | null
  onClose: () => void
}

export const ShowActionsSheet = memo(function ShowActionsSheet({
  show,
  onClose,
}: ShowActionsSheetProps) {
  const { colors } = useTheme()
  const stopShow = useStopShow()
  const resumeShow = useResumeShow()

  if (!show) return null

  const isStopped = !!show.stopped_at
  const pending = stopShow.isPending || resumeShow.isPending

  const handlePress = () => {
    hapticLight()
    if (isStopped) resumeShow.mutate(show.id)
    else stopShow.mutate(show.id)
    onClose()
  }

  return (
    <OverlaySheet visible onClose={onClose} maxHeight="55%">
      <Text style={[styles.title, { color: colors.onSurface }]} numberOfLines={1}>
        {show.name}
      </Text>

      <Pressable
        onPress={handlePress}
        disabled={pending}
        style={[styles.row, { opacity: pending ? 0.5 : 1 }]}
        accessibilityRole="button"
        accessibilityLabel={isStopped ? 'Resume watching' : 'Stop watching'}
      >
        <Ionicons
          name={isStopped ? 'play-circle-outline' : 'remove-circle-outline'}
          size={24}
          color={isStopped ? colors.primary : colors.statusStopped}
        />
        <View style={styles.rowText}>
          <Text style={[styles.label, { color: colors.onSurface }]}>
            {isStopped ? 'Resume watching' : 'Stop watching'}
          </Text>
          <Text style={[styles.subtitle, { color: colors.onSurfaceVariant }]}>
            {isStopped
              ? show.stopped_at
                ? `Stopped ${formatStoppedDate(show.stopped_at)}`
                : 'Stopped'
              : 'Removes it from your watch list. Progress is kept.'}
          </Text>
        </View>
      </Pressable>
    </OverlaySheet>
  )
})

const styles = StyleSheet.create({
  title: {
    fontFamily: 'Inter',
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 12,
    paddingHorizontal: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 6,
    borderRadius: 12,
  },
  rowText: { flex: 1, gap: 2 },
  label: { fontFamily: 'Inter', fontSize: 15, fontWeight: '600' },
  subtitle: { fontFamily: 'Inter', fontSize: 12 },
})
