// ─── Wrapped Jan-1 notification scheduler ───
// During December/January launches, (re)schedules the Jan 1, 9:00 AM local
// "Wrapped is here" notification for the year that wraps on that Jan 1 —
// but only when the signed-in user already has watch history that year and
// notifications are enabled + permitted. Users with no history get nothing.

import { useEffect } from 'react'
import { Platform } from 'react-native'
import { useAuth } from '@/contexts/AuthContext'
import { useAppStore } from '@/stores/appStore'
import { useWrappedStats } from '@/lib/queries/wrapped'
import {
  cancelWrappedReminder,
  getPermissionStatus,
  scheduleWrappedReminder,
} from '@/utils/notifications'

export function useWrappedNotificationScheduler() {
  const { user } = useAuth()
  const notificationsEnabled = useAppStore((s) => s.notificationsEnabled)

  const now = new Date()
  const month = now.getMonth()
  const activeWindow = month === 11 || month === 0 // December or January
  // Dec 2026 -> wraps 2026 on Jan 1 2027; Jan 2027 -> wraps 2027 on Jan 1 2028.
  // In both cases the stats year to check is the current calendar year.
  const effectiveYear = now.getFullYear()

  const { data: stats } = useWrappedStats(effectiveYear, activeWindow)

  useEffect(() => {
    if (Platform.OS === 'web' || !user || !activeWindow) return

    let cancelled = false

    ;(async () => {
      if (!notificationsEnabled) {
        await cancelWrappedReminder(effectiveYear)
        return
      }
      if (!stats) return // still loading; effect re-runs when data arrives

      const perm = await getPermissionStatus()
      if (cancelled || perm.status !== 'granted') return

      if (stats.totals.total_seconds <= 0) {
        // New/no-history user: make sure nothing is scheduled.
        await cancelWrappedReminder(effectiveYear)
        return
      }

      await scheduleWrappedReminder(
        effectiveYear,
        'Tap to relive your year in binge.',
      )
    })()

    return () => {
      cancelled = true
    }
  }, [user, activeWindow, effectiveYear, notificationsEnabled, stats])
}
