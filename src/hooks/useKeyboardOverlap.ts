import { useCallback, useEffect, useRef, useState } from 'react'
import { Keyboard, LayoutChangeEvent, Platform } from 'react-native'

/**
 * Computes exact bottom padding needed to keep bottom sheets and pinned
 * composers above the soft keyboard on both iOS and Android (including Android 15+
 * edge-to-edge where `SOFT_INPUT_ADJUST_RESIZE` and `KeyboardAvoidingView`
 * `screenY` math can leave `paddingBottom` at 0).
 *
 * Subtracts any layout shrinkage already performed by the OS so it never
 * double-pads on older Android versions.
 */
export function useKeyboardOverlap(enabled = true) {
  const [keyboardHeight, setKeyboardHeight] = useState(0)
  const [containerHeight, setContainerHeight] = useState(0)
  const restHeightRef = useRef(0)

  useEffect(() => {
    if (!enabled) {
      setKeyboardHeight(0)
      setContainerHeight(0)
      restHeightRef.current = 0
      return
    }

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'

    const showSub = Keyboard.addListener(showEvent, (e) => {
      const h = e.endCoordinates?.height ?? 0
      if (h > 0) setKeyboardHeight(h)
    })
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0)
    })

    return () => {
      showSub.remove()
      hideSub.remove()
    }
  }, [enabled])

  const onLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const h = e.nativeEvent.layout.height
      setContainerHeight(h)
      if (keyboardHeight === 0 && h > restHeightRef.current) {
        restHeightRef.current = h
      }
    },
    [keyboardHeight]
  )

  const osShrank =
    restHeightRef.current > 0 && containerHeight > 0
      ? Math.max(0, restHeightRef.current - containerHeight)
      : 0

  const overlap = enabled && keyboardHeight > 0 ? Math.max(0, keyboardHeight - osShrank) : 0

  return {
    keyboardOpen: enabled && keyboardHeight > 0,
    keyboardHeight: enabled ? keyboardHeight : 0,
    overlap,
    onLayout,
  }
}
