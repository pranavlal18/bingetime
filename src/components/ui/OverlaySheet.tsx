import { useCallback, useEffect, type ReactNode } from 'react'
import {
  BackHandler,
  Keyboard,
  Pressable,
  StyleSheet,
  View,
  type DimensionValue,
} from 'react-native'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Portal } from '@/contexts/PortalContext'
import { useTheme } from '@/contexts/ThemeContext'
import { useKeyboardOverlap } from '@/hooks/useKeyboardOverlap'

interface OverlaySheetProps {
  visible: boolean
  onClose: () => void
  children: ReactNode
  maxHeight?: DimensionValue
  backgroundColor?: string
  showHandle?: boolean
  noPadding?: boolean
}

/**
 * Root-portaled bottom sheet rendered inside MainActivity (avoiding Android
 * Dialog `<Modal>` window bugs so keyboard overlap lifts cleanly at 120fps).
 */
export function OverlaySheet({
  visible,
  onClose,
  children,
  maxHeight = '88%',
  backgroundColor,
  showHandle = true,
  noPadding = false,
}: OverlaySheetProps) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { keyboardOpen, animatedPaddingStyle, onLayout } = useKeyboardOverlap(visible)

  const handleClose = useCallback(() => {
    Keyboard.dismiss()
    onClose()
  }, [onClose])

  useEffect(() => {
    if (!visible) return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleClose()
      return true
    })
    return () => sub.remove()
  }, [visible, handleClose])

  if (!visible) return null

  return (
    <Portal>
      <Pressable
        style={[
          styles.backdrop,
          {
            paddingTop: Math.max(insets.top + 16, 40),
          },
        ]}
        onPress={handleClose}
        onLayout={onLayout}
      >
        <Animated.View
          pointerEvents="box-none"
          style={[styles.sheetSlot, animatedPaddingStyle]}
        >
          <Pressable
            style={[
              styles.sheet,
              {
                backgroundColor: backgroundColor ?? colors.surfaceContainer,
                maxHeight: keyboardOpen ? '100%' : maxHeight,
                padding: noPadding ? 0 : 20,
                paddingBottom: noPadding ? 0 : keyboardOpen ? 12 : Math.max(insets.bottom, 20),
              },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            {showHandle && <View style={styles.handle} />}
            {children}
          </Pressable>
        </Animated.View>
      </Pressable>
    </Portal>
  )
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 200,
    elevation: 24,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  sheetSlot: {
    flex: 1,
    width: '100%',
    justifyContent: 'flex-end',
  },
  sheet: {
    width: '100%',
    flexShrink: 1,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignSelf: 'center',
    marginBottom: 10,
  },
})
