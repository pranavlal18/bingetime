import { memo } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@/contexts/ThemeContext'
import { OverlaySheet } from '@/components/ui/OverlaySheet'
import { CHAT_STICKERS, type ChatSticker } from '@/lib/stickers'
import { hapticLight } from '@/utils/haptics'

interface StickerPickerSheetProps {
  visible: boolean
  onClose: () => void
  onSelect: (sticker: ChatSticker) => void
}

export const StickerPickerSheet = memo(function StickerPickerSheet({
  visible,
  onClose,
  onSelect,
}: StickerPickerSheetProps) {
  const { colors } = useTheme()

  return (
    <OverlaySheet visible={visible} onClose={onClose} maxHeight="72%">
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.onSurface }]}>Stickers</Text>
        <Pressable onPress={onClose} hitSlop={8}>
          <Ionicons name="close" size={22} color={colors.onSurfaceVariant} />
        </Pressable>
      </View>

      <ScrollView style={styles.gridScroll} showsVerticalScrollIndicator={false}>
        <View style={styles.grid}>
          {CHAT_STICKERS.map((sticker) => (
            <Pressable
              key={sticker.slug}
              accessibilityLabel={`Send sticker ${sticker.name}`}
              onPress={() => {
                hapticLight()
                onSelect(sticker)
                onClose()
              }}
              style={styles.cell}
            >
              <Image
                source={sticker.source}
                style={styles.thumb}
                contentFit="contain"
                accessibilityLabel={sticker.name}
              />
            </Pressable>
          ))}
        </View>
        <Text style={[styles.credit, { color: colors.outline }]}>
          Sticker artwork made with Google Gemini
        </Text>
      </ScrollView>
    </OverlaySheet>
  )
})

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  title: { fontFamily: 'Inter_700Bold', fontSize: 18 },
  gridScroll: { maxHeight: 380 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '33.333%', aspectRatio: 1, padding: 6 },
  thumb: { width: '100%', height: '100%' },
  credit: { fontFamily: 'Inter_400Regular', fontSize: 10, textAlign: 'center', paddingVertical: 8 },
})
