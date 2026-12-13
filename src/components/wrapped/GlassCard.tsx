import type { ReactNode } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { WRAPPED_COLORS, WRAPPED_RADII } from '@/theme/wrappedTokens'

interface GlassCardProps {
  children: ReactNode
  style?: StyleProp<ViewStyle>
  radius?: number
  borderColor?: string
  tintColors?: readonly [string, string]
  sheenColor?: string
  padding?: number
}

export function GlassCard({
  children,
  style,
  radius = WRAPPED_RADII.card,
  borderColor = WRAPPED_COLORS.cardBorder,
  tintColors,
  sheenColor = 'rgba(255, 255, 255, 0.08)',
  padding = 16,
}: GlassCardProps) {
  return (
    <View
      style={[
        styles.outer,
        {
          borderRadius: radius,
          borderColor,
          backgroundColor: WRAPPED_COLORS.cardBg,
        },
        style,
      ]}
    >
      {tintColors ? (
        <LinearGradient
          colors={tintColors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
          pointerEvents="none"
        />
      ) : null}
      <View
        style={[
          styles.innerSheen,
          {
            borderTopLeftRadius: radius,
            borderTopRightRadius: radius,
            backgroundColor: sheenColor,
          },
        ]}
        pointerEvents="none"
      />
      <View style={{ padding }}>{children}</View>
    </View>
  )
}

const styles = StyleSheet.create({
  outer: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  innerSheen: {
    position: 'absolute',
    top: 0,
    left: 12,
    right: 12,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
})
