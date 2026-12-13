// ─── SimpleSlider — minimal settings-style slider (no new dependency) ───
// Track + fill + thumb, drag anywhere on the bar (PanResponder), 0–100.

import { memo, useCallback, useRef, useState } from 'react'
import { View, PanResponder, StyleSheet, type GestureResponderEvent } from 'react-native'
import { useTheme } from '@/contexts/ThemeContext'

interface Props {
  /** 0–100 */
  value: number
  onValueChange: (v: number) => void
  onSlidingComplete?: (v: number) => void
  accessibilityLabel?: string
}

export default memo(function SimpleSlider({ value, onValueChange, onSlidingComplete, accessibilityLabel }: Props) {
  const { colors } = useTheme()
  const trackRef = useRef<View>(null)
  const [dragging, setDragging] = useState(false)

  const valueFromEvent = useCallback((evt: GestureResponderEvent) => {
    trackRef.current?.measure((_x, _y, width, _h, pageX) => {
      if (width <= 0) return
      const rel = Math.min(1, Math.max(0, (evt.nativeEvent.pageX - pageX) / width))
      onValueChange(Math.round(rel * 100))
    })
  }, [onValueChange])

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        setDragging(true)
        valueFromEvent(evt)
      },
      onPanResponderMove: valueFromEvent,
      onPanResponderRelease: (evt) => {
        setDragging(false)
        // Final position from the release event
        trackRef.current?.measure((_x, _y, width, _h, pageX) => {
          if (width <= 0) return
          const rel = Math.min(1, Math.max(0, (evt.nativeEvent.pageX - pageX) / width))
          onSlidingComplete?.(Math.round(rel * 100))
        })
      },
      onPanResponderTerminationRequest: () => true,
      onPanResponderTerminate: () => setDragging(false),
    })
  ).current

  const pct = Math.min(100, Math.max(0, value))

  return (
    <View
      ref={trackRef}
      style={styles.track}
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
      {...panResponder.panHandlers}
    >
      <View style={[styles.base, { backgroundColor: colors.surfaceContainerHighest }]} />
      <View style={[styles.fill, { width: `${pct}%`, backgroundColor: colors.primary }]} />
      <View
        style={[
          styles.thumb,
          {
            left: `${pct}%`,
            backgroundColor: '#FFF',
            transform: [{ translateX: -10 }, { scale: dragging ? 1.15 : 1 }],
          },
        ]}
      />
    </View>
  )
})

const styles = StyleSheet.create({
  track: {
    height: 28, // generous hit area
    justifyContent: 'center',
  },
  base: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 4,
    borderRadius: 2,
  },
  fill: {
    height: 4,
    borderRadius: 2,
  },
  thumb: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
    elevation: 4,
  },
})
