import { useCallback, useEffect, useRef, useState } from 'react'
import { Dimensions, Keyboard, LayoutChangeEvent, Platform } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

/**
 * Computes exact bottom padding needed to keep bottom sheets and pinned
 * composers above the soft keyboard on both iOS and Android.
 *
 * On Android 15+ edge-to-edge (`decorFitsSystemWindows = false`), the OS does
 * not shrink the root view (`osShrank === 0`) AND React Native's `ReactRootView`
 * emits `keyboardDidShow.endCoordinates.height` as `imeInsets.bottom - barInsets.bottom`,
 * which omits `insets.bottom` even though our full-screen views extend behind
 * the navigation bar. Adding `insets.bottom` when edge-to-edge is active and the
 * OS did not resize the container keeps inputs and sheets flush above the keyboard.
 */
export function useKeyboardOverlap(enabled = true) {
  const insets = useSafeAreaInsets()
  const [keyboardHeight, setKeyboardHeight] = useState(0)
  const [containerHeight, setContainerHeight] = useState(0)
  const restHeightRef = useRef(0)
  const keyboardHeightRef = useRef(0)

  useEffect(() => {
    if (!enabled) {
      keyboardHeightRef.current = 0
      setKeyboardHeight(0)
      setContainerHeight(0)
      restHeightRef.current = 0
      return
    }

    const currentMetrics = Keyboard.metrics()
    const initialH = currentMetrics?.height ?? 0
    if (initialH > 0) {
      keyboardHeightRef.current = initialH
      setKeyboardHeight(initialH)
    }

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'

    const showSub = Keyboard.addListener(showEvent, (e) => {
      const h = e.endCoordinates?.height ?? 0
      if (h > 0) {
        keyboardHeightRef.current = h
        setKeyboardHeight(h)
      }
    })
    const hideSub = Keyboard.addListener(hideEvent, () => {
      keyboardHeightRef.current = 0
      setKeyboardHeight(0)
    })

    return () => {
      showSub.remove()
      hideSub.remove()
    }
  }, [enabled])

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height
    setContainerHeight(h)
    if (keyboardHeightRef.current === 0 && h > restHeightRef.current) {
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

  // When edge-to-edge is active and the OS did not shrink the container,
  // ReactRootView subtracted barInsets.bottom from imeInsets.bottom.
  const effectiveKeyboardHeight =
    keyboardHeight > 0 && isEdgeToEdgeAndroid && osShrank < 8
      ? keyboardHeight + insets.bottom
      : keyboardHeight

  const overlap =
    enabled && effectiveKeyboardHeight > 0
      ? Math.max(0, effectiveKeyboardHeight - osShrank)
      : 0

  return {
    keyboardOpen: enabled && keyboardHeight > 0,
    keyboardHeight: enabled ? effectiveKeyboardHeight : 0,
    overlap,
    onLayout,
  }
}
