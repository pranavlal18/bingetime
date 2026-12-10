import { useId } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg'

interface AmbientGlowProps {
  color: string
  size?: number
  opacity?: number
  style?: StyleProp<ViewStyle>
}

export function AmbientGlow({
  color,
  size = 320,
  opacity = 0.28,
  style,
}: AmbientGlowProps) {
  const gradId = useId().replace(/:/g, '_')

  return (
    <View
      pointerEvents="none"
      style={[
        styles.wrap,
        { width: size, height: size },
        style,
      ]}
    >
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id={gradId} cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={color} stopOpacity={opacity} />
            <Stop offset="45%" stopColor={color} stopOpacity={opacity * 0.45} />
            <Stop offset="100%" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill={`url(#${gradId})`} />
      </Svg>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
  },
})
