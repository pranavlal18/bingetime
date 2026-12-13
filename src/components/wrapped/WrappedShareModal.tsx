// ─── WrappedShareModal — story card preview + native Share & Save to Photos ───

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { LinearGradient } from 'expo-linear-gradient'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { captureRef } from 'react-native-view-shot'
import * as Sharing from 'expo-sharing'

// expo-media-library has no web implementation: a static import throws
// "Cannot find native module 'ExpoMediaLibraryNext'" on web at load time and
// crashes the whole Wrapped screen. Load it lazily on native only — the web
// share/save handlers below already fall back to downloading the PNG.
type MediaLibraryModule = typeof import('expo-media-library')
let mediaLibrary: MediaLibraryModule | null = null
if (Platform.OS !== 'web') {
  try {
    mediaLibrary = require('expo-media-library') as MediaLibraryModule
  } catch {
    mediaLibrary = null
  }
}
import type { WrappedStats } from '@/lib/queries/wrapped'
import type { PersonaResult, SlideKind } from '@/lib/wrapped/logic'
import { hapticLight, hapticSuccess } from '@/utils/haptics'
import { WRAPPED_COLORS, WRAPPED_FONTS, WRAPPED_RADII } from '@/theme/wrappedTokens'
import { SHARE_CARD_HEIGHT, SHARE_CARD_WIDTH, WrappedShareCard } from './WrappedShareCard'

interface WrappedShareModalProps {
  visible: boolean
  stats: WrappedStats
  prevStats?: WrappedStats
  persona: PersonaResult
  currentSlide: SlideKind
  onClose: () => void
}

interface StatusMessage {
  kind: 'success' | 'error' | 'info'
  text: string
}

export function WrappedShareModal({
  visible,
  stats,
  prevStats,
  persona,
  currentSlide,
  onClose,
}: WrappedShareModalProps) {
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const captureCardRef = useRef<View>(null)
  const [mode, setMode] = useState<'slide' | 'summary'>(
    currentSlide === 'finale' ? 'summary' : 'slide',
  )
  const [busy, setBusy] = useState<'share' | 'save' | null>(null)
  const [status, setStatus] = useState<StatusMessage | null>(null)

  useEffect(() => {
    if (visible) {
      setMode(currentSlide === 'finale' ? 'summary' : 'slide')
      setStatus(null)
    }
  }, [visible, currentSlide])

  useEffect(() => {
    if (!status) return
    const t = setTimeout(() => setStatus(null), 3200)
    return () => clearTimeout(t)
  }, [status])

  const selectedKind: SlideKind = mode === 'summary' ? 'finale' : currentSlide

  // Scale the 360x640 preview card cleanly above the action bar on any device
  const availW = Math.max(200, width - 56)
  const availH = Math.max(300, height - insets.top - insets.bottom - 245)
  const previewScale = Math.min(1, availW / SHARE_CARD_WIDTH, availH / SHARE_CARD_HEIGHT)

  const captureStoryUri = useCallback(async (): Promise<string> => {
    if (!captureCardRef.current) throw new Error('Share card is not ready yet.')
    // Wait two frames + short paint buffer so images/SVG textures settle
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 120))),
    )
    return captureRef(captureCardRef, {
      format: 'png',
      quality: 1,
      result: 'tmpfile',
      width: 1080,
      height: 1920,
    })
  }, [])

  const handleShare = useCallback(async () => {
    if (busy) return
    hapticLight()
    setStatus(null)
    setBusy('share')
    try {
      const uri = await captureStoryUri()
      if (Platform.OS === 'web') {
        if (typeof document !== 'undefined') {
          const link = document.createElement('a')
          link.href = uri
          link.download = `bingetime-${stats.year}-wrapped.png`
          link.click()
        }
        hapticSuccess()
        setStatus({ kind: 'success', text: 'Story image downloaded' })
        return
      }
      const available = await Sharing.isAvailableAsync()
      if (!available) {
        setStatus({ kind: 'error', text: 'Sharing is not available on this device' })
        return
      }
      await Sharing.shareAsync(uri, {
        mimeType: 'image/png',
        UTI: 'public.png',
        dialogTitle: `Share your ${stats.year} BingeTime Wrapped`,
      })
      hapticSuccess()
    } catch (err: any) {
      setStatus({
        kind: 'error',
        text: err?.message ? `Share failed: ${err.message}` : 'Could not share story',
      })
    } finally {
      setBusy(null)
    }
  }, [busy, captureStoryUri, stats.year])

  const handleSave = useCallback(async () => {
    if (busy) return
    hapticLight()
    setStatus(null)
    setBusy('save')
    try {
      if (Platform.OS === 'web') {
        const uri = await captureStoryUri()
        if (typeof document !== 'undefined') {
          const link = document.createElement('a')
          link.href = uri
          link.download = `bingetime-${stats.year}-wrapped.png`
          link.click()
        }
        hapticSuccess()
        setStatus({ kind: 'success', text: 'Story image downloaded' })
        return
      }
      const ml = mediaLibrary
      if (!ml) {
        setStatus({ kind: 'error', text: 'Saving to Photos is not available on this device' })
        return
      }
      const perm = await ml.requestPermissionsAsync(true, ['photo'])
      if (!perm.granted) {
        setStatus({
          kind: 'info',
          text: 'Allow photo access in Settings to save your card',
        })
        return
      }
      const uri = await captureStoryUri()
      await ml.Asset.create(uri)
      hapticSuccess()
      setStatus({ kind: 'success', text: 'Saved to Photos' })
    } catch (err: any) {
      setStatus({
        kind: 'error',
        text: err?.message ? `Save failed: ${err.message}` : 'Could not save image',
      })
    } finally {
      setBusy(null)
    }
  }, [busy, captureStoryUri, stats.year])

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      {/* Unscaled 1:1 capture target tucked behind the opaque modal surface */}
      <View style={styles.captureHost} pointerEvents="none">
        <WrappedShareCard
          ref={captureCardRef}
          stats={stats}
          prevStats={prevStats}
          persona={persona}
          kind={selectedKind}
        />
      </View>

      <View
        style={[
          styles.backdrop,
          { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 14 },
        ]}
      >
        <View style={styles.topBar}>
          <Text style={styles.modalTitle}>SHARE STORY</Text>
          <Pressable
            onPress={() => {
              hapticLight()
              onClose()
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Close share modal"
            style={styles.closeBtn}
          >
            <Ionicons name="close" size={20} color={WRAPPED_COLORS.textSecondary} />
          </Pressable>
        </View>

        {currentSlide !== 'finale' ? (
          <View style={styles.modeRow}>
            <Pressable
              onPress={() => {
                hapticLight()
                setMode('slide')
              }}
              style={[styles.modePill, mode === 'slide' ? styles.modePillActive : null]}
            >
              <Text style={[styles.modeText, mode === 'slide' ? styles.modeTextActive : null]}>
                This Slide
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                hapticLight()
                setMode('summary')
              }}
              style={[styles.modePill, mode === 'summary' ? styles.modePillActive : null]}
            >
              <Text style={[styles.modeText, mode === 'summary' ? styles.modeTextActive : null]}>
                Full Summary
              </Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.previewStage}>
          <View
            style={{
              width: SHARE_CARD_WIDTH * previewScale,
              height: SHARE_CARD_HEIGHT * previewScale,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View style={{ transform: [{ scale: previewScale }] }}>
              <WrappedShareCard
                stats={stats}
                prevStats={prevStats}
                persona={persona}
                kind={selectedKind}
              />
            </View>
          </View>
        </View>

        {status ? (
          <View
            style={[
              styles.statusPill,
              status.kind === 'error'
                ? styles.statusError
                : status.kind === 'info'
                  ? styles.statusInfo
                  : styles.statusSuccess,
            ]}
          >
            <Ionicons
              name={
                status.kind === 'error'
                  ? 'alert-circle-outline'
                  : status.kind === 'info'
                    ? 'information-circle-outline'
                    : 'checkmark-circle-outline'
              }
              size={15}
              color={WRAPPED_COLORS.textPrimary}
            />
            <Text style={styles.statusText} numberOfLines={2}>
              {status.text}
            </Text>
          </View>
        ) : null}

        <View style={styles.actions}>
          <Pressable
            onPress={handleSave}
            disabled={!!busy}
            accessibilityRole="button"
            accessibilityLabel="Save story image"
            style={({ pressed }) => [styles.saveBtn, { opacity: pressed || busy ? 0.78 : 1 }]}
          >
            {busy === 'save' ? (
              <ActivityIndicator size="small" color={WRAPPED_COLORS.textPrimary} />
            ) : (
              <Ionicons name="download-outline" size={18} color={WRAPPED_COLORS.textPrimary} />
            )}
            <Text style={styles.saveText}>Save</Text>
          </Pressable>

          <Pressable
            onPress={handleShare}
            disabled={!!busy}
            accessibilityRole="button"
            accessibilityLabel="Share story"
            style={({ pressed }) => [styles.sharePressable, { opacity: pressed || busy ? 0.85 : 1 }]}
          >
            <LinearGradient
              colors={[WRAPPED_COLORS.purpleMid, WRAPPED_COLORS.purpleDeep]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.shareGradient}
            >
              {busy === 'share' ? (
                <ActivityIndicator size="small" color={WRAPPED_COLORS.textPrimary} />
              ) : (
                <Ionicons name="share-social-outline" size={18} color={WRAPPED_COLORS.textPrimary} />
              )}
              <Text style={styles.shareText}>Share to Stories</Text>
            </LinearGradient>
          </Pressable>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  captureHost: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: -1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 6, 10, 0.98)',
    paddingHorizontal: 20,
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 22,
    letterSpacing: 0.6,
    color: WRAPPED_COLORS.textPrimary,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeRow: {
    flexDirection: 'row',
    alignSelf: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderRadius: WRAPPED_RADII.pill,
    padding: 3,
    gap: 4,
    marginTop: 6,
  },
  modePill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: WRAPPED_RADII.pill,
  },
  modePillActive: {
    backgroundColor: 'rgba(168, 85, 247, 0.28)',
  },
  modeText: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 12,
    color: WRAPPED_COLORS.textSecondary,
  },
  modeTextActive: {
    color: WRAPPED_COLORS.textPrimary,
  },
  previewStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 10,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: WRAPPED_RADII.pill,
    marginBottom: 10,
  },
  statusSuccess: {
    backgroundColor: 'rgba(16, 185, 129, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.45)',
  },
  statusInfo: {
    backgroundColor: 'rgba(245, 158, 11, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.45)',
  },
  statusError: {
    backgroundColor: 'rgba(239, 68, 68, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.45)',
  },
  statusText: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 12,
    color: WRAPPED_COLORS.textPrimary,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  saveBtn: {
    height: 50,
    paddingHorizontal: 20,
    borderRadius: WRAPPED_RADII.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  saveText: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 14,
    color: WRAPPED_COLORS.textPrimary,
  },
  sharePressable: {
    flex: 1,
    borderRadius: WRAPPED_RADII.pill,
    overflow: 'hidden',
  },
  shareGradient: {
    height: 50,
    borderRadius: WRAPPED_RADII.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  shareText: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 15,
    color: WRAPPED_COLORS.textPrimary,
  },
})
