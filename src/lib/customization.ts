// ─── Customization file persistence (device-local) ───
// Copies user-picked images into the app's document directory so gallery
// cache URIs (which can vanish) never leave us pointing at a dead file.
// Everything here is local to the device — nothing syncs to Supabase.

import * as FileSystem from 'expo-file-system/legacy'
import * as ImageManipulator from 'expo-image-manipulator'
import { Platform } from 'react-native'

const DIR = `${FileSystem.documentDirectory ?? ''}customizations/`

async function ensureDir(): Promise<void> {
  await FileSystem.makeDirectoryAsync(DIR, { intermediates: true })
}

/**
 * Copies (and downscales) an image into the app's customizations directory.
 * @param sourceUri  picker/manipulator file URI of the source image
 * @param kind       avatar (512px) or wallpaper (≤1440px wide)
 * @param maxWidth   target width in px
 * @returns absolute file URI of the persisted copy
 */
export async function persistImage(
  sourceUri: string,
  kind: 'avatar' | 'wallpaper',
  maxWidth: number
): Promise<string> {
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
  try {
    const info = await FileSystem.getInfoAsync(uri)
    if (info.exists && !info.isDirectory) {
      await FileSystem.deleteAsync(uri, { idempotent: true })
    }
  } catch {
    // never let a filesystem hiccup break the UI
  }
}

/** True when the persisted file exists on disk (guards against rot / reinstall). */
export async function customizationFileExists(uri: string | null | undefined): Promise<boolean> {
  if (!uri) return false
  if (Platform.OS === 'web') return false
  try {
    const info = await FileSystem.getInfoAsync(uri)
    return info.exists && !info.isDirectory
  } catch {
    return false
  }
}
