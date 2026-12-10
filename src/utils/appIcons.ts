import { Platform, type ImageSourcePropType } from 'react-native'
import type { AppIconKey } from '@/types'

export interface AppIconOption {
  key: AppIconKey
  name: string
  subtitle: string
  /** Native icon alias name registered in app.config.ts, or null for the default app icon. */
  nativeName: string | null
  preview: ImageSourcePropType
}

export const APP_ICON_OPTIONS: readonly AppIconOption[] = [
  {
    key: 'kinetic-light',
    name: 'Swiss Cream',
    subtitle: 'Default · Kinetic B',
    nativeName: null,
    preview: require('../../assets/icons/kinetic-light.png'),
  },
  {
    key: 'kinetic-crimson',
    name: 'Cinema B',
    subtitle: 'Film Reel · Parchment',
    nativeName: 'CinemaB',
    preview: require('../../assets/icons/kinetic-crimson.png'),
  },
  {
    key: 'kinetic-amber',
    name: 'Amber Gold',
    subtitle: 'Satin · Kinetic B',
    nativeName: 'KineticAmber',
    preview: require('../../assets/icons/kinetic-amber.png'),
  },
  {
    key: 'kinetic-cyber',
    name: 'CRT Glow',
    subtitle: 'VHS · Kinetic B',
    nativeName: 'KineticCyber',
    preview: require('../../assets/icons/kinetic-cyber.png'),
  },
  {
    key: 'binge-timer',
    name: 'Binge Timer',
    subtitle: 'Midnight Violet',
    nativeName: 'BingeTimer',
    preview: require('../../assets/icons/binge-timer.png'),
  },
  {
    key: 'binge-stack',
    name: 'Binge Stack',
    subtitle: 'Emerald Queue',
    nativeName: 'BingeStack',
    preview: require('../../assets/icons/binge-stack.png'),
  },
  {
    key: 'matinee-ticket',
    name: 'Matinee Ticket',
    subtitle: 'Coral Stub',
    nativeName: 'MatineeTicket',
    preview: require('../../assets/icons/matinee-ticket.png'),
  },
] as const

type AlternateIconsModule = {
  supportsAlternateIcons: boolean
  setAlternateAppIcon: (name: string | null) => Promise<string | null>
  getAppIconName: () => string | null
}

function getNativeModule(): AlternateIconsModule | null {
  if (Platform.OS === 'web') return null
  try {
    // Lazy require avoids crashing in Expo Go or older native builds before prebuild
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-alternate-app-icons') as AlternateIconsModule
    return mod?.supportsAlternateIcons ? mod : null
  } catch {
    return null
  }
}

export function isAlternateAppIconSupported(): boolean {
  return getNativeModule() !== null
}

export function getActiveNativeAppIconKey(): AppIconKey | null {
  const mod = getNativeModule()
  if (!mod) return null
  try {
    const active = mod.getAppIconName()
    const match = APP_ICON_OPTIONS.find((opt) => opt.nativeName === active)
    return match?.key ?? 'kinetic-light'
  } catch {
    return null
  }
}

export async function applyAppIcon(key: AppIconKey): Promise<{ appliedNatively: boolean; error?: string }> {
  const option = APP_ICON_OPTIONS.find((opt) => opt.key === key)
  if (!option) return { appliedNatively: false, error: 'Unknown app icon.' }

  const mod = getNativeModule()
  if (!mod) {
    return { appliedNatively: false }
  }

  try {
    await mod.setAlternateAppIcon(option.nativeName)
    return { appliedNatively: true }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to switch app icon.'
    return { appliedNatively: false, error: message }
  }
}
