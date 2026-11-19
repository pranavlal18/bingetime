// ─── AppWallpaper — pinned photos behind the whole app (Telegram-style) ───
// Rendered once in the root layout, absolute-fill, behind the Stack.
// The image never moves on scroll; content scrolls over it. Only main-app
// routes show it (auth/onboarding self-paint opaque and are untouched).

import { memo, useState } from 'react'
import { View, StyleSheet } from 'react-native'
import { Image } from 'expo-image'
import { BlurView } from 'expo-blur'
import { useAppStore } from '@/stores/appStore'

export default memo(function AppWallpaper() {
  const wallpaper = useAppStore((s) => s.wallpaper)
  const [loadFailed, setLoadFailed] = useState(false)

  if (!wallpaper?.enabled || loadFailed) return null

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Image
        source={{ uri: wallpaper.uri }}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        cachePolicy="disk"
        onError={() => setLoadFailed(true)}
      />
      {wallpaper.blur > 0 && (
        <BlurView intensity={wallpaper.blur} tint="dark" style={StyleSheet.absoluteFill} />
      )}
      <View
        style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: wallpaper.dim }]}
      />
    </View>
  )
})
