// ─── AppWallpaper — pinned photos behind the whole app (Telegram-style) ───
// Rendered once in the root layout, absolute-fill, behind the Stack.
// The image never moves on scroll; content scrolls over it. Only main-app
// routes show it (auth/onboarding self-paint opaque and are untouched).
//
// If the persisted file is missing/corrupt (rot, reinstall), one failure
// clears the store's wallpaper — every root then returns to its opaque
// theme color instead of rendering transparency over nothing.

import { memo } from 'react'
import { View, StyleSheet } from 'react-native'
import { Image } from 'expo-image'
import { BlurView } from 'expo-blur'
import { useAppStore } from '@/stores/appStore'
import { deleteCustomizationFile } from '@/lib/customization'

export default memo(function AppWallpaper() {
  const wallpaper = useAppStore((s) => s.wallpaper)
  const removeWallpaper = useAppStore((s) => s.removeWallpaper)

  if (!wallpaper?.enabled) return null

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Image
        source={{ uri: wallpaper.uri }}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        cachePolicy="disk"
        onError={() => {
          // One strike: drop the stale record AND the rotary file, so every
          // root falls back to its opaque theme color.
          void deleteCustomizationFile(wallpaper.uri)
          removeWallpaper()
        }}
      />
      {wallpaper.blur > 0 && (
        // blurMethod is REQUIRED on Android: expo-blur defaults to 'none',
        // which renders a translucent dim view with no actual blur. The
        // dimezisBlurView method performs real backdrop blur on all
        // Android versions (the Sdk31Plus variant falls back to dim <31).
        <BlurView
          intensity={wallpaper.blur}
          tint="dark"
          blurMethod="dimezisBlurView"
          blurReductionFactor={2}
          style={StyleSheet.absoluteFill}
        />
      )}
      <View
        style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: wallpaper.dim }]}
      />
    </View>
  )
})
