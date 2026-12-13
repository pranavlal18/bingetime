import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Dimensions, Keyboard, Platform } from 'react-native'
import {
  KeyboardState,
  makeMutable,
  runOnJS,
  useAnimatedKeyboard,
  useAnimatedReaction,
  type SharedValue,
} from 'react-native-reanimated'

interface KeyboardContextValue {
  /** Native IME height in DP from Reanimated's WindowInsets listener, 0 when closed. */
  reanimatedHeight: number
  /** Whether Reanimated reports the keyboard as opening or open. */
  reanimatedOpen: boolean
  /** UI-thread shared value tracking the native IME height in DP. */
  heightSV: SharedValue<number>
}

const fallbackHeightSV = makeMutable(0)

const KeyboardContext = createContext<KeyboardContextValue>({
  reanimatedHeight: 0,
  reanimatedOpen: false,
  heightSV: fallbackHeightSV,
})

function NativeKeyboardObserver({
  onHeightSVReady,
  onUpdate,
}: {
  onHeightSVReady: (sv: SharedValue<number>) => void
  onUpdate: (height: number, open: boolean) => void
}) {
  const windowHeight = Dimensions.get('window').height
  const screenHeight = Dimensions.get('screen').height
  const isEdgeToEdgeAndroid = Platform.OS === 'android' && windowHeight >= screenHeight - 4

  const animatedKeyboard = useAnimatedKeyboard({
    isStatusBarTranslucentAndroid: isEdgeToEdgeAndroid,
    isNavigationBarTranslucentAndroid: isEdgeToEdgeAndroid,
  })
  const kbHeight = animatedKeyboard.height
  const kbState = animatedKeyboard.state

  useEffect(() => {
    onHeightSVReady(kbHeight)
  }, [kbHeight, onHeightSVReady])

  const lastCommittedHeightRef = useRef(0)
  const lastCommittedOpenRef = useRef(false)

  const syncFromWorklet = useCallback(
    (rawHeight: number, state: KeyboardState) => {
      const rounded = Math.max(0, Math.round(rawHeight))
      const isClosingOrClosed =
        state === KeyboardState.CLOSING || state === KeyboardState.CLOSED || rounded <= 0
      const nextHeight = isClosingOrClosed ? 0 : rounded
      const nextOpen = !isClosingOrClosed

      const heightChangedEnough =
        nextHeight === 0 ||
        state === KeyboardState.OPEN ||
        Math.abs(nextHeight - lastCommittedHeightRef.current) >= 8
      if (!heightChangedEnough && nextOpen === lastCommittedOpenRef.current) {
        return
      }
      if (
        nextHeight === lastCommittedHeightRef.current &&
        nextOpen === lastCommittedOpenRef.current
      ) {
        return
      }

      lastCommittedHeightRef.current = nextHeight
      lastCommittedOpenRef.current = nextOpen
      onUpdate(nextHeight, nextOpen)
    },
    [onUpdate]
  )

  useAnimatedReaction(
    () => {
      const h = kbHeight.value
      const s = kbState.value
      return { h, s }
    },
    (curr, prev) => {
      if (prev && curr.h === prev.h && curr.s === prev.s) return
      runOnJS(syncFromWorklet)(curr.h, curr.s)
    },
    [kbHeight, kbState, syncFromWorklet]
  )

  // Defensive reset if RN Keyboard fires hide and Reanimated misses a frame
  useEffect(() => {
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'
    const sub = Keyboard.addListener(hideEvent, () => {
      if (lastCommittedHeightRef.current !== 0 || lastCommittedOpenRef.current) {
        lastCommittedHeightRef.current = 0
        lastCommittedOpenRef.current = false
        onUpdate(0, false)
      }
    })
    return () => sub.remove()
  }, [onUpdate])

  return null
}

/**
 * Keeps a single root Reanimated `useAnimatedKeyboard` observer mounted for
 * the app's entire lifetime so Android WindowInsets callbacks never tear down
 * `decorFitsSystemWindows` during navigation transitions.
 */
export function KeyboardProvider({ children }: { children: ReactNode }) {
  const [heightSV, setHeightSV] = useState<SharedValue<number>>(fallbackHeightSV)
  const [state, setState] = useState({
    reanimatedHeight: 0,
    reanimatedOpen: false,
  })

  const handleUpdate = useCallback((reanimatedHeight: number, reanimatedOpen: boolean) => {
    setState((prev) =>
      prev.reanimatedHeight === reanimatedHeight && prev.reanimatedOpen === reanimatedOpen
        ? prev
        : { reanimatedHeight, reanimatedOpen }
    )
  }, [])

  return (
    <KeyboardContext.Provider value={{ ...state, heightSV }}>
      {Platform.OS !== 'web' ? (
        <NativeKeyboardObserver onHeightSVReady={setHeightSV} onUpdate={handleUpdate} />
      ) : null}
      {children}
    </KeyboardContext.Provider>
  )
}

export function useGlobalKeyboard(): KeyboardContextValue {
  return useContext(KeyboardContext)
}
