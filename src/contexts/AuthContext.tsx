// ─── Auth Context ───
// Provides Supabase auth state and methods to the entire app

import { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react'
import { Session, User, AuthError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { queryClient } from '@/lib/queryClient'
import { mmkvAsyncStorage } from '@/lib/mmkv'
import { useAppStore } from '@/stores/appStore'

interface AuthContextType {
  user: User | null
  session: Session | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<{ error: AuthError | null }>
  signUp: (email: string, password: string) => Promise<{ error: AuthError | null; data: { user: User | null } }>
  signOut: () => Promise<void>
  resetPassword: (email: string) => Promise<{ error: AuthError | null }>
}

const AuthContext = createContext<AuthContextType | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const activateAccount = useAppStore((s) => s.activateAccount)
  const latestUserRef = useRef<User | null>(null)

  // Swap the active account's local customization (avatar cache, wallpaper,
  // display name) whenever the signed-in identity changes — sign-out included.
  useEffect(() => {
    latestUserRef.current = user
    activateAccount(user?.id ?? null)
  }, [user, activateAccount])

  // Web hydrates the persisted store asynchronously: re-apply the current
  // account after hydration so a late restore cannot show another account's
  // customization. Native MMKV hydration is synchronous.
  useEffect(() => {
    if (useAppStore.persist.hasHydrated()) return
    return useAppStore.persist.onFinishHydration(() => {
      activateAccount(latestUserRef.current?.id ?? null)
    })
  }, [activateAccount])

  useEffect(() => {
    // Get initial session
    if (__DEV__) console.log('🔐 [AuthContext] Getting initial session...')
    supabase.auth.getSession().then(({ data: { session }, error }) => {
      if (__DEV__) console.log('🔐 [AuthContext] Initial session:', {
        user: session?.user?.email ?? null,
        session: !!session,
        error: error?.message ?? null,
      })
      setSession(session)
      setUser(session?.user ?? null)
      setLoading(false)
    }).catch(err => {
        console.error('🔐 [AuthContext] getSession failed:', err)
        setLoading(false)
    })

    // Listen for auth changes
    if (__DEV__) console.log('🔐 [AuthContext] Subscribing to auth state changes...')
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (__DEV__) console.log('🔐 [AuthContext] Auth state changed:', {
        event,
        user: session?.user?.email ?? null,
        session: !!session,
      })
      setSession(session)
      setUser(session?.user ?? null)
      setLoading(false)
    })

    return () => subscription.unsubscribe()
  }, [])

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    return { error }
  }

  const signUp = async (email: string, password: string) => {
    const { error, data } = await supabase.auth.signUp({ email, password })
    return { error, data: { user: data.user } }
  }

  const signOut = async () => {
    // Drop local session state FIRST so auth guards redirect to login
    // immediately — the server-side token revocation below is best-effort
    // (works offline) and must never block the sign-out experience.
    setSession(null)
    setUser(null)
    setLoading(false)

    queryClient.clear()
    // mmkvAsyncStorage covers MMKV (native) and AsyncStorage (web/Expo Go)
    void mmkvAsyncStorage.removeItem('REACT_QUERY_OFFLINE_CACHE')

    try {
      await supabase.auth.signOut()
    } catch {
      // Slow/offline network — the local session is already gone; the stale
      // refresh token expires server-side on its own schedule.
    }
  }

  const resetPassword = async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email)
    return { error }
  }

  return (
    <AuthContext.Provider value={{ user, session, loading, signIn, signUp, signOut, resetPassword }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}