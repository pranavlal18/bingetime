import { useCallback, useEffect, useRef, useState } from 'react'
import { Dimensions, Keyboard, LayoutChangeEvent, Platform } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAnimatedStyle, useSharedValue } from 'react-native-reanimated'
import { useGlobalKeyboard } from '@/contexts/KeyboardContext'

/**
 * Computes exact bottom padding needed to keep bottom sheets and pinned
 * composers above the soft keyboard on both iOS and Android.
 *
 * Returns both JS-state (`overlap`, `keyboardOpen`, `keyboardHeight`) and a
 * UI-thread Reanimated `animatedPaddingStyle` (`{ paddingBottom }`) driven directly
 * by `useAnimatedKeyboard` + React Native `Keyboard` fallback so inputs lift
 * immediately even before a React commit or when `keyboardDidShow` lags.
 */
export function useKeyboardOverlap(enabled = true, minPaddingBottom = 0) {
  const insets = useSafeAreaInsets()
  const { reanimatedHeight, reanimatedOpen, heightSV } = useGlobalKeyboard()
  const [rnKeyboardHeight, setRnKeyboardHeight] = useState(0)
  const [containerHeight, setContainerHeight] = useState(0)
  const restHeightRef = useRef(0)

  const enabledSV = useSharedValue(enabled ? 1 : 0)
  const minPaddingSV = useSharedValue(minPaddingBottom)
  const rnEffectiveSV = useSharedValue(0)
  const osShrankSV = useSharedValue(0)

  const isOpenNow = enabled && (reanimatedOpen || rnKeyboardHeight > 0)
  const isOpenRef = useRef(isOpenNow)
  isOpenRef.current = isOpenNow

  useEffect(() => {
    minPaddingSV.value = minPaddingBottom
  }, [minPaddingBottom, minPaddingSV])

  useEffect(() => {
    enabledSV.value = enabled ? 1 : 0
    if (!enabled) {
      rnEffectiveSV.value = 0
      osShrankSV.value = 0
      setRnKeyboardHeight(0)
      setContainerHeight(0)
      restHeightRef.current = 0
      return
    }

    // Keyboard.metrics() is native-only (absent in react-native-web, where
    // calling it throws) and keyboard events never fire there — on web the
    // overlap simply stays at minPaddingBottom.
    if (Platform.OS === 'web') {
      return
    }

    const currentMetrics = typeof Keyboard.metrics === 'function' ? Keyboard.metrics() : null
    const initialH = currentMetrics?.height ?? 0
    if (initialH > 0) {
      setRnKeyboardHeight(initialH)
    }

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'

    const showSub = Keyboard.addListener(showEvent, (e) => {
      const h = e.endCoordinates?.height ?? 0
      if (h > 0) {
        setRnKeyboardHeight(h)
      }
    })
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setRnKeyboardHeight(0)
    })

    return () => {
      showSub.remove()
      hideSub.remove()
    }
  }, [enabled, enabledSV, osShrankSV, rnEffectiveSV])

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height
    setContainerHeight(h)
    if (!isOpenRef.current && h > 0) {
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

  useEffect(() => {
    rnEffectiveSV.value = enabled ? rnEffectiveHeight : 0
    osShrankSV.value = osShrank
  }, [enabled, rnEffectiveHeight, osShrank, rnEffectiveSV, osShrankSV])

  const combinedHeight = Math.max(reanimatedHeight, rnEffectiveHeight)
  const overlap = enabled
    ? Math.max(minPaddingBottom, combinedHeight > 0 ? Math.max(0, combinedHeight - osShrank) : 0)
    : minPaddingBottom

  const animatedPaddingStyle = useAnimatedStyle(() => {
    if (enabledSV.value === 0) {
      return { paddingBottom: minPaddingSV.value }
    }
    const raw = Math.max(heightSV.value, rnEffectiveSV.value)
    const pad = Math.max(minPaddingSV.value, raw - osShrankSV.value)
    return { paddingBottom: pad }
  }, [heightSV, enabledSV, rnEffectiveSV, osShrankSV, minPaddingSV])

  return {
    keyboardOpen: isOpenNow,
    keyboardHeight: enabled ? combinedHeight : 0,
    overlap,
    animatedPaddingStyle,
    onLayout,
  }
}
