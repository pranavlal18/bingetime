// ─── UserAvatar — one avatar rendering everywhere ───
// Precedence: custom uploaded pic → auto cast headshot → initials.
// Callers pass the thumb URL for lists/chat and the master for profile pages.

import { memo, useEffect, useState } from 'react'
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { Image } from 'expo-image'
import { useTheme } from '@/contexts/ThemeContext'

interface UserAvatarProps {
  size?: number
  customUrl?: string | null
  autoUrl?: string | null
  name?: string | null
  email?: string | null
  style?: StyleProp<ViewStyle>
}

function initialsFor(name?: string | null, email?: string | null): string {
  let source = (name || email || '').trim().replace(/^@/, '')
  if (source.includes('@')) source = source.split('@')[0]
  if (!source) return '?'
  const parts = source.split(/[\s._-]+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[1][0]).toUpperCase()
}

export const UserAvatar = memo(function UserAvatar({
  size = 40,
  customUrl,
  autoUrl,
  name,
  email,
  style,
}: UserAvatarProps) {
  const { colors } = useTheme()
  const url = customUrl || autoUrl || null
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  useEffect(() => {
    setFailedUrl(null)
  }, [url])

  const showImage = !!url && failedUrl !== url

  return (
    <View
      style={[
        styles.base,
        { backgroundColor: colors.surfaceContainerHighest, width: size, height: size },
        style,
      ]}
    >
      {showImage ? (
        <Image
          source={{ uri: url }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          recyclingKey={url}
          transition={150}
          onError={() => setFailedUrl(url)}
          accessibilityLabel={name || email || 'Profile picture'}
        />
      ) : (
        <Text style={[styles.initials, { color: colors.onSurfaceVariant, fontSize: Math.max(10, size * 0.36) }]}>
          {initialsFor(name, email)}
        </Text>
      )}
    </View>
  )
})

const styles = StyleSheet.create({
  base: {
    borderRadius: 9999,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    fontFamily: 'Inter_700Bold',
    textAlign: 'center',
  },
})
