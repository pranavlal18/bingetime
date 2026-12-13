// ─── WallpaperSetupModal — live preview + blur/dim sliders ───
// Full-screen wallpaper with a faux app UI sample behind the panel, so the
// user sees exactly how the photo sits under content before saving.
// Telegram/WhatsApp-style editor: pick blur + dim (and nothing else).

import { memo, useState } from 'react'
import { View, Text, Pressable, Modal, StyleSheet } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { BlurView } from 'expo-blur'
import { hapticLight } from '@/utils/haptics'
import SimpleSlider from './SimpleSlider'

interface Props {
  sourceUri: string
  initialBlur?: number
  initialDim?: number
  onSave: (blur: number, dim: number) => void
  onCancel: () => void
}

const FAKE_ROWS = ['Severance · S02 · E4', 'The Bear · S03 · E2', 'Andor · S01 · E1']

export default memo(function WallpaperSetupModal({ sourceUri, initialBlur = 25, initialDim = 0.45, onSave, onCancel }: Props) {
  const [blur, setBlur] = useState(initialBlur)
  const [dim, setDim] = useState(initialDim)

  return (
    <Modal visible animationType="slide" onRequestClose={onCancel}>
      <View style={StyleSheet.absoluteFill}>
        {/* Live wallpaper preview */}
        <Image source={{ uri: sourceUri }} style={StyleSheet.absoluteFill} contentFit="cover" />
        {blur > 0 && (
          <BlurView
            intensity={blur}
            tint="dark"
            blurMethod="dimezisBlurView"
            blurReductionFactor={2}
            style={StyleSheet.absoluteFill}
          />
        )}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: dim }]} />

        {/* Faux app UI sample — shows readability under the wallpaper */}
        <View style={styles.preview} pointerEvents="none">
          <Text style={styles.previewTitle}>Shows</Text>
          {FAKE_ROWS.map((row) => (
            <View key={row} style={styles.fauxCard}>
              <Text style={styles.fauxCardText}>{row}</Text>
            </View>
          ))}
        </View>

        {/* Editor panel */}
        <View style={styles.panel}>
          <View style={styles.panelHeader}>
            <Pressable onPress={onCancel} hitSlop={12} accessibilityRole="button" accessibilityLabel="Cancel">
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Text style={styles.panelTitle}>Background</Text>
            <Pressable
              onPress={() => {
                hapticLight()
                onSave(blur, dim)
              }}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Save background"
            >
              <Ionicons name="checkmark" size={26} color="#d0bcff" />
            </Pressable>
          </View>

          <View style={styles.sliderRow}>
            <View style={styles.sliderLabelRow}>
              <Ionicons name="color-filter-outline" size={16} color="rgba(234,230,240,0.75)" />
              <Text style={styles.sliderLabel}>Blur</Text>
              <Text style={styles.sliderValue}>{blur}</Text>
            </View>
            <SimpleSlider value={blur} onValueChange={setBlur} accessibilityLabel="Background blur" />
          </View>

          <View style={styles.sliderRow}>
            <View style={styles.sliderLabelRow}>
              <Ionicons name="moon-outline" size={16} color="rgba(234,230,240,0.75)" />
              <Text style={styles.sliderLabel}>Dim</Text>
              <Text style={styles.sliderValue}>{Math.round(dim * 100)}</Text>
            </View>
            <SimpleSlider
              value={Math.round(dim * 100)}
              onValueChange={(v) => setDim(v / 100)}
              accessibilityLabel="Background dim"
            />
          </View>
        </View>
      </View>
    </Modal>
  )
})

const styles = StyleSheet.create({
  preview: {
    flex: 1,
    paddingTop: 72,
    paddingHorizontal: 20,
    gap: 10,
  },
  previewTitle: {
    fontFamily: 'Inter',
    fontSize: 22,
    fontWeight: '700',
    color: '#FFFFFF',
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
    marginBottom: 4,
  },
  fauxCard: {
    backgroundColor: '#1d1a24',
    borderRadius: 10,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  fauxCardText: {
    fontFamily: 'Inter',
    fontSize: 13,
    color: '#EAE6F0',
  },
  panel: {
    backgroundColor: 'rgba(18,16,23,0.88)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 40,
    gap: 14,
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
  },
  panelTitle: {
    fontFamily: 'Inter',
    fontSize: 17,
    fontWeight: '600',
    color: '#EAE6F0',
  },
  cancelText: {
    fontFamily: 'Inter',
    fontSize: 16,
    fontWeight: '500',
    color: '#d0bcff',
  },
  sliderRow: {
    gap: 2,
  },
  sliderLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sliderLabel: {
    fontFamily: 'Inter',
    fontSize: 14,
    fontWeight: '500',
    color: '#EAE6F0',
  },
  sliderValue: {
    fontFamily: 'Inter',
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(234,230,240,0.6)',
    marginLeft: 'auto',
  },
})
