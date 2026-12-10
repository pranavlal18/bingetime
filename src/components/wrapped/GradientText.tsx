import type { ReactNode } from 'react'
import { Platform, Text, type StyleProp, type TextProps, type TextStyle } from 'react-native'
import MaskedView from '@react-native-masked-view/masked-view'
import { LinearGradient } from 'expo-linear-gradient'
import { WRAPPED_COLORS } from '@/theme/wrappedTokens'
import { useIsShareCapture } from './ShareCaptureContext'

interface GradientTextProps {
  children: ReactNode
  colors?: readonly [string, string, ...string[]]
  start?: { x: number; y: number }
  end?: { x: number; y: number }
  style?: StyleProp<TextStyle>
  numberOfLines?: TextProps['numberOfLines']
  adjustsFontSizeToFit?: boolean
  minimumFontScale?: number
}

export function GradientText({
  children,
  colors = [WRAPPED_COLORS.amberStart, WRAPPED_COLORS.amberMid],
  start = { x: 0, y: 0 },
  end = { x: 1, y: 1 },
  style,
  numberOfLines,
  adjustsFontSizeToFit,
  minimumFontScale,
}: GradientTextProps) {
  const isShare = useIsShareCapture()
  if (Platform.OS === 'web' || isShare) {
    return (
      <Text
        style={[style, { color: colors[0] }]}
        numberOfLines={numberOfLines}
        adjustsFontSizeToFit={adjustsFontSizeToFit}
        minimumFontScale={minimumFontScale}
      >
        {children}
      </Text>
    )
  }

  return (
    <MaskedView
      maskElement={
        <Text
          style={[style, { color: '#000000', backgroundColor: 'transparent' }]}
          numberOfLines={numberOfLines}
          adjustsFontSizeToFit={adjustsFontSizeToFit}
          minimumFontScale={minimumFontScale}
        >
          {children}
        </Text>
      }
    >
      <LinearGradient colors={colors} start={start} end={end}>
        <Text
          style={[style, { opacity: 0 }]}
          numberOfLines={numberOfLines}
          adjustsFontSizeToFit={adjustsFontSizeToFit}
          minimumFontScale={minimumFontScale}
        >
          {children}
        </Text>
      </LinearGradient>
    </MaskedView>
  )
}
