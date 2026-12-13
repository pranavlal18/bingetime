// ─── Customization image persistence (device-local) ───
// Native: copies user-picked images into the app's document directory so
// gallery cache URIs (which can vanish) never leave us pointing at a dead file.
// Web: there is no writable filesystem (expo-file-system's web shim is empty),
// so we downscale and return a base64 data URI instead — it lives in the
// Zustand persist store (AsyncStorage → localStorage) and survives reloads.
// Everything here is local to the device — nothing syncs to Supabase.

import * as FileSystem from 'expo-file-system/legacy'
import * as ImageManipulator from 'expo-image-manipulator'
import { Platform } from 'react-native'

const IS_WEB = Platform.OS === 'web'
const DIR = `${FileSystem.documentDirectory ?? ''}customizations/`

async function ensureDir(): Promise<void> {
  await FileSystem.makeDirectoryAsync(DIR, { intermediates: true })
}

/**
 * Copies (and downscales) an image into the app's customizations directory.
 * @param sourceUri  picker/manipulator file URI (or data URI) of the source
 * @param kind       avatar (512px) or wallpaper (≤1440px wide; 1080 on web)
 * @param maxWidth   target width in px
 * @returns native: absolute file URI · web: base64 data URI
 */
export async function persistImage(
  sourceUri: string,
  kind: 'avatar' | 'wallpaper',
  maxWidth: number
): Promise<string> {
  if (IS_WEB) {
    // localStorage holds ~5MB per origin; keep the encoded wallpaper lean
    // (1080px @ q0.8 ≈ 150–250KB raw → base64 fits comfortably).
    const target = kind === 'wallpaper' ? Math.min(maxWidth, 1080) : maxWidth
    const encoded = await ImageManipulator.manipulateAsync(
      sourceUri,
      [{ resize: { width: target } }],
      { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG, base64: true }
    )
    if (!encoded.base64) throw new Error('Could not encode image for storage')
    return `data:image/jpeg;base64,${encoded.base64}`
  }

  await ensureDir()
  const result = await ImageManipulator.manipulateAsync(
    sourceUri,
    [{ resize: { width: maxWidth } }],
    { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG }
  )
  const dest = `${DIR}${kind}-${Date.now()}.jpg`
  await FileSystem.copyAsync({ from: result.uri, to: dest })
  return dest
}

/** Best-effort delete. Never throws — a missing file is fine. */
export async function deleteCustomizationFile(uri: string | null | undefined): Promise<void> {
  if (!uri) return
  // Web images are inline data URIs: removing the store reference is the delete
  if (IS_WEB || uri.startsWith('data:')) return
  try {
    const info = await FileSystem.getInfoAsync(uri)
    if (info.exists && !info.isDirectory) {
      await FileSystem.deleteAsync(uri, { idempotent: true })
    }
  } catch {
    // never let a filesystem hiccup break the UI
  }
}

/** True when the persisted image still resolves (guards against rot / reinstall). */
export async function customizationFileExists(uri: string | null | undefined): Promise<boolean> {
  if (!uri) return false
  if (uri.startsWith('data:')) return true
  if (IS_WEB) return false
  try {
    const info = await FileSystem.getInfoAsync(uri)
    return info.exists && !info.isDirectory
  } catch {
    return false
  }
}
