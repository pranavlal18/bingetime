// ─── AvatarCropModal — WhatsApp-style circular crop editor ───
// Full-screen modal: pinch to zoom (1–4×), drag to position, circular mask.
// On confirm, crops the visible circle to a square JPEG (512px), persists it
// via customization.persistImage and hands the file URI to onDone.

import { memo, useEffect, useState } from 'react'
import {
  View,
  Text,
  Pressable,
  Modal,
  StyleSheet,
  Dimensions,
  Image as RNImage,
  ActivityIndicator,
} from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import * as ImageManipulator from 'expo-image-manipulator'
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler'
import Animated, {
  useSharedValue,
  useAnimatedStyle,
} from 'react-native-reanimated'
import { persistImage } from '@/lib/customization'
import { hapticLight } from '@/utils/haptics'

const { width: SCREEN_W } = Dimensions.get('window')
const CROP_W = Math.min(SCREEN_W - 64, 320)
const MIN_SCALE = 1
const MAX_SCALE = 4

interface Props {
  sourceUri: string
  onDone: (finalFileUri: string) => void
  onCancel: () => void
}

export default memo(function AvatarCropModal({ sourceUri, onDone, onCancel }: Props) {
  const [imgDims, setImgDims] = useState<{ w: number; h: number } | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const scale = useSharedValue(1)
  const tx = useSharedValue(0)
  const ty = useSharedValue(0)
  const pinchStart = useSharedValue(1)
  const panStart = useSharedValue({ x: 0, y: 0 })

  // Read source dimensions
  useEffect(() => {
    RNImage.getSize(
      sourceUri,
      (w, h) => setImgDims({ w, h }),
      () => setError('Could not read that image. Try another one.')
    )
  }, [sourceUri])

  // 'cover' base scale: at scale 1 the image exactly fills the circle
  const baseK = imgDims ? Math.max(CROP_W / imgDims.w, CROP_W / imgDims.h) : 1
  const renderedW = imgDims ? imgDims.w * baseK : CROP_W
  const renderedH = imgDims ? imgDims.h * baseK : CROP_W

  // NOTE: worklets below must not call JS helpers — they inline the clamp math;
  // only numbers + shared values capture safely.

  const pinch = Gesture.Pinch()
    .onBegin(() => {
      pinchStart.value = scale.value
    })
    .onUpdate((e) => {
      'worklet'
      const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, pinchStart.value * e.scale))
      scale.value = next
      // Re-clamp pan to the new bounds
      const halfW = (renderedW * next - CROP_W) / 2
      const halfH = (renderedH * next - CROP_W) / 2
      tx.value = Math.min(halfW, Math.max(-halfW, tx.value))
      ty.value = Math.min(halfH, Math.max(-halfH, ty.value))
    })

  const pan = Gesture.Pan()
    .onBegin(() => {
      panStart.value = { x: tx.value, y: ty.value }
    })
    .onUpdate((e) => {
      'worklet'
      const halfW = (renderedW * scale.value - CROP_W) / 2
      const halfH = (renderedH * scale.value - CROP_W) / 2
      tx.value = Math.min(halfW, Math.max(-halfW, panStart.value.x + e.translationX))
      ty.value = Math.min(halfH, Math.max(-halfH, panStart.value.y + e.translationY))
    })

  const composed = Gesture.Simultaneous(pinch, pan)

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tx.value },
      { translateY: ty.value },
      { scale: scale.value },
    ],
  }))

  const handleConfirm = async () => {
    if (!imgDims || saving) return
    setSaving(true)
    try {
      const s = scale.value
      const effectiveK = baseK * s
      const side = CROP_W / effectiveK
      const originX = Math.min(
        imgDims.w - side,
        Math.max(0, imgDims.w / 2 - side / 2 - tx.value / effectiveK)
      )
      const originY = Math.min(
        imgDims.h - side,
        Math.max(0, imgDims.h / 2 - side / 2 - ty.value / effectiveK)
      )
      const cropped = await ImageManipulator.manipulateAsync(
        sourceUri,
        [{ crop: { originX, originY, width: side, height: side } }, { resize: { width: 512 } }],
        { compress: 0.9, format: ImageManipulator.SaveFormat.JPEG }
      )
      const saved = await persistImage(cropped.uri, 'avatar', 512)
      hapticLight()
      onDone(saved)
    } catch (err) {
      setError('Something went wrong while saving. Try again.')
      setSaving(false)
    }
  }

  return (
    <Modal visible animationType="fade" onRequestClose={saving ? undefined : onCancel} transparent>
      {/* RN Modal contents live outside the root GestureHandlerRootView on Android —
          gesture-handler docs require a nested root or pinch/pan never fire */}
      <GestureHandlerRootView style={styles.gestureRoot}>
        <View style={styles.backdrop}>
        {/* Header */}
        <View style={styles.header}>
          <Pressable onPress={saving ? undefined : onCancel} hitSlop={12} accessibilityRole="button" accessibilityLabel="Cancel">
            <Text style={styles.headerAction}>Cancel</Text>
          </Pressable>
          <Text style={styles.headerTitle}>Move and zoom</Text>
          <Pressable onPress={handleConfirm} hitSlop={12} accessibilityRole="button" accessibilityLabel="Save photo" disabled={saving || !imgDims}>
            {saving ? (
              <ActivityIndicator color="#d0bcff" />
            ) : (
              <Ionicons name="checkmark" size={26} color="#d0bcff" />
            )}
          </Pressable>
        </View>

        {/* Crop surface */}
        <View style={styles.center}>
          {error ? (
            <Text style={styles.errorText}>{error}</Text>
          ) : !imgDims ? (
            <ActivityIndicator size="large" color="#d0bcff" />
          ) : (
            <GestureDetector gesture={composed}>
              <View style={styles.cropWindow} collapsable={false}>
                <Animated.View
                  style={[
                    {
                      position: 'absolute',
                      width: renderedW,
                      height: renderedH,
                      left: (CROP_W - renderedW) / 2,
                      top: (CROP_W - renderedH) / 2,
                    },
                    animatedStyle,
                  ]}
                >
                  <Image
                    source={{ uri: sourceUri }}
                    style={{ width: '100%', height: '100%' }}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                  />
                </Animated.View>
                {/* Ring border on top */}
                <View style={styles.ring} pointerEvents="none" />
              </View>
            </GestureDetector>
          )}
        </View>

        <Text style={styles.hint}>Drag and pinch to fit your face in the circle</Text>
        </View>
      </GestureHandlerRootView>
    </Modal>
  )
})

const CIRCLE_BORDER = 3

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
  },
  gestureRoot: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 56,
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  headerTitle: {
    fontFamily: 'Inter',
    fontSize: 17,
    fontWeight: '600',
    color: '#eae6f0',
  },
  headerAction: {
    fontFamily: 'Inter',
    fontSize: 16,
    color: '#d0bcff',
    fontWeight: '500',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cropWindow: {
    width: CROP_W,
    height: CROP_W,
    borderRadius: CROP_W / 2,
    overflow: 'hidden',
    backgroundColor: '#000',
  },
  ring: {
    ...StyleSheet.absoluteFill,
    borderRadius: CROP_W / 2,
    borderWidth: CIRCLE_BORDER,
    borderColor: 'rgba(255,255,255,0.85)',
  },
  hint: {
    fontFamily: 'Inter',
    fontSize: 13,
    color: 'rgba(234,230,240,0.6)',
    textAlign: 'center',
    paddingBottom: 48,
  },
  errorText: {
    fontFamily: 'Inter',
    fontSize: 15,
    color: '#f2b8b5',
    textAlign: 'center',
    paddingHorizontal: 40,
  },
})
