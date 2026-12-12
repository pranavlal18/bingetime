import { useCallback, useEffect, useRef, useState } from 'react'
import { Dimensions, Keyboard, LayoutChangeEvent, Platform } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useGlobalKeyboard } from '@/contexts/KeyboardContext'

/**
 * Computes exact bottom padding needed to keep bottom sheets and pinned
 * composers above the soft keyboard on both iOS and Android.
 *
 * Combines two independent native signals:
 * 1. Reanimated's `useAnimatedKeyboard` (via `KeyboardProvider`) which listens
 *    directly to `WindowInsetsAnimationCompat` + `OnApplyWindowInsetsListener`
 *    on the Android DecorView (reliable even on Android 15+ edge-to-edge or
 *    when `ReactRootView.keyboardDidShow` misses updates).
 * 2. React Native's `Keyboard` events + `Keyboard.metrics()` with edge-to-edge
 *    `insets.bottom` compensation (`ReactRootView` emits `ime - barInsets`).
 *
 * Subtracts any layout shrinkage (`osShrank`) already performed by the OS so it
 * never double-pads.
 */
export function useKeyboardOverlap(enabled = true) {
  const insets = useSafeAreaInsets()
  const { reanimatedHeight, reanimatedOpen } = useGlobalKeyboard()
  const [rnKeyboardHeight, setRnKeyboardHeight] = useState(0)
  const [containerHeight, setContainerHeight] = useState(0)
  const restHeightRef = useRef(0)
  const isOpenRef = useRef(false)

  useEffect(() => {
    if (!enabled) {
      isOpenRef.current = false
      setRnKeyboardHeight(0)
      setContainerHeight(0)
      restHeightRef.current = 0
      return
    }

    const currentMetrics = Keyboard.metrics()
    const initialH = currentMetrics?.height ?? 0
    if (initialH > 0) {
      isOpenRef.current = true
      setRnKeyboardHeight(initialH)
    }

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'

    const showSub = Keyboard.addListener(showEvent, (e) => {
      const h = e.endCoordinates?.height ?? 0
      if (h > 0) {
        isOpenRef.current = true
        setRnKeyboardHeight(h)
      }
    })
    const hideSub = Keyboard.addListener(hideEvent, () => {
      isOpenRef.current = false
      setRnKeyboardHeight(0)
    })

    return () => {
      showSub.remove()
      hideSub.remove()
    }
  }, [enabled])

  useEffect(() => {
    isOpenRef.current = enabled && (reanimatedOpen || rnKeyboardHeight > 0)
  }, [enabled, reanimatedOpen, rnKeyboardHeight])

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height
    setContainerHeight(h)
    if (!isOpenRef.current && h > restHeightRef.current) {
      restHeightRef.current = h
    }
  }, [])

  const osShrank =
    restHeightRef.current > 0 && containerHeight > 0
      ? Math.max(0, restHeightRef.current - containerHeight)
      : 0

  const windowHeight = Dimensions.get('window').height
  const screenHeight = Dimensions.get('screen').height
  const isEdgeToEdgeAndroid =
    Platform.OS === 'android' &&
    insets.bottom > 0 &&
    windowHeight >= screenHeight - 4

  // RN's keyboardDidShow subtracts barInsets.bottom from imeInsets.bottom;
  // add insets.bottom back when edge-to-edge is active and OS didn't shrink.
  const rnEffectiveHeight =
    rnKeyboardHeight > 0 && isEdgeToEdgeAndroid && osShrank < 8
      ? rnKeyboardHeight + insets.bottom
      : rnKeyboardHeight

  // Reanimated's Keyboard.kt already accounts for navigationBar translucency
  // when configured with isEdgeToEdgeAndroid.
  const combinedHeight = Math.max(reanimatedHeight, rnEffectiveHeight)

  const overlap =
    enabled && combinedHeight > 0 ? Math.max(0, combinedHeight - osShrank) : 0

  const keyboardOpen = enabled && (reanimatedOpen || rnKeyboardHeight > 0)

  return {
    keyboardOpen,
    keyboardHeight: enabled ? combinedHeight : 0,
    overlap,
    onLayout,
  }
}
