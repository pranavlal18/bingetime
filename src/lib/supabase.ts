import { createClient } from '@supabase/supabase-js'
import Constants from 'expo-constants'
import { mmkvAsyncStorage } from './mmkv'

// Supabase credentials — set these in your .env or use expo-constants
// For local dev, you can hardcode them temporarily (never commit)
const supabaseUrl = Constants.expoConfig?.extra?.supabaseUrl ?? process.env.EXPO_PUBLIC_SUPABASE_URL ?? ''
const supabaseAnonKey = Constants.expoConfig?.extra?.supabaseAnonKey ?? process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? ''

const SUPABASE_FETCH_TIMEOUT_MS = 15000

async function supabaseFetchWithTimeout(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const controller = new AbortController()
  const upstreamSignal = init?.signal

  if (upstreamSignal?.aborted) {
    controller.abort()
  }

  const onUpstreamAbort = () => controller.abort()
  upstreamSignal?.addEventListener('abort', onUpstreamAbort)

  const timer = setTimeout(() => {
    controller.abort()
  }, SUPABASE_FETCH_TIMEOUT_MS)

  try {
    return await fetch(input, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
    upstreamSignal?.removeEventListener('abort', onUpstreamAbort)
  }
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    // MMKV-backed (sync reads on cold start); mmkvAsyncStorage falls back to
    // AsyncStorage on web/Expo Go.
    storage: mmkvAsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
  global: {
    fetch: supabaseFetchWithTimeout,
  },
})
