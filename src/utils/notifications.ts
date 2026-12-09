import { Platform, Alert, Linking } from 'react-native'
import Constants, { ExecutionEnvironment } from 'expo-constants'

// Check if we're in Expo Go — which doesn't support expo-notifications on Android
const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient

// Lazy-load expo-notifications only when needed
let Notifications: any = null
async function getNotificationsModule() {
  if (Platform.OS === 'web') return null
  if (isExpoGo && Platform.OS === 'android') return null
  if (!Notifications) {
    const module = await import('expo-notifications')
    Notifications = module.default || module
  }
  return Notifications
}

// Configure notification behavior + Android channel
async function configureNotifications() {
  const mod = await getNotificationsModule()
  if (!mod) return

  mod.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  })

  // Create Android notification channel
  if (Platform.OS === 'android') {
    await mod.setNotificationChannelAsync('episode-reminders', {
      name: 'Episode Reminders',
      importance: 4, // AndroidImportance.HIGH
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#e94560',
    })
  }
}

// Initialize configuration
configureNotifications()

/**
 * Requests notification permissions from the system.
 * Returns true if granted, false otherwise.
 */
export async function requestNotificationPermissions(): Promise<boolean> {
  const mod = await getNotificationsModule()

  if (!mod) {
    Alert.alert(
      'Notifications Unavailable',
      'Local notifications require a development build. They are not available in Expo Go on Android. Please create a development build to test this feature.',
      [{ text: 'OK' }]
    )
    return false
  }

  const { status: existingStatus } = await mod.getPermissionsAsync()
  let finalStatus = existingStatus

  if (finalStatus !== 'granted') {
    const { status } = await mod.requestPermissionsAsync()
    finalStatus = status
  }

  if (finalStatus !== 'granted') {
    Alert.alert(
      'Notifications Disabled',
      'To receive episode reminders, please enable notifications in your device settings.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Open Settings', onPress: () => Linking.openSettings() },
      ]
    )
    return false
  }

  return true
}

/**
 * Schedules a local notification for an episode.
 */
export async function scheduleLocalReminder(
  episodeName: string,
  showName: string,
  showId: string,
  seasonNumber: number,
  episodeNumber: number,
  airDate: Date
) {
  const mod = await getNotificationsModule()
  if (!mod) return

  // Only schedule if air date is in the future
  if (airDate <= new Date()) return

  const formattedEp = `S${String(seasonNumber).padStart(2, '0')}E${String(episodeNumber).padStart(2, '0')}`

  await mod.scheduleNotificationAsync({
    content: {
      title: `${showName} ${formattedEp} — Airs Now`,
      body: episodeName,
      data: { showName, episodeName, showId, seasonNumber, episodeNumber },
    },
    trigger: {
      type: 'date',
      date: airDate,
      channelId: 'episode-reminders',
    },
  })
}

/**
 * Cancels all scheduled local notifications.
 */
export async function cancelAllReminders() {
  const mod = await getNotificationsModule()
  if (!mod) return

  await mod.cancelAllScheduledNotificationsAsync()
}

/**
 * Schedules a local notification for a movie's release day.
 * Fires at 9:00 AM device-local on the release date.
 */
export async function scheduleMovieReleaseReminder(
  movieTitle: string,
  movieId: string,
  releaseDate: string
) {
  const mod = await getNotificationsModule()
  if (!mod) return

  const airDate = new Date(releaseDate)
  // Invalid date or already in the past
  if (isNaN(airDate.getTime())) return

  airDate.setHours(9, 0, 0, 0) // 9:00 AM device-local on release day

  // Only schedule if that moment is still in the future
  if (airDate <= new Date()) return

  await mod.scheduleNotificationAsync({
    content: {
      title: `${movieTitle} — Releases Today`,
      body: 'In theaters today. Time for a movie night?',
      data: { movieId, movieTitle, type: 'movie' },
    },
    trigger: {
      type: 'date',
      date: airDate,
      channelId: 'episode-reminders',
    },
  })
}

/**
 * Returns all currently scheduled notifications.
 * Returns empty array if the module is unavailable (Expo Go on Android).
 */
export async function getAllScheduledNotifications() {
  const mod = await getNotificationsModule()
  if (!mod) return []
  return await mod.getAllScheduledNotificationsAsync()
}

export async function getPermissionStatus() {
  const mod = await getNotificationsModule()
  if (!mod) return { status: 'undetermined' as const }

  return await mod.getPermissionsAsync()
}

/**
 * Schedules the Jan 1, 9:00 AM local "Wrapped is here" notification for the
 * given Wrapped year. Stable identifier makes re-scheduling idempotent:
 * any existing reminder for that year is cancelled first.
 */
export async function scheduleWrappedReminder(wrappedYear: number, body: string) {
  const mod = await getNotificationsModule()
  if (!mod) return

  const identifier = `bingetime-wrapped-${wrappedYear}`
  await mod.cancelScheduledNotificationAsync(identifier).catch(() => {})

  const fireDate = new Date(wrappedYear + 1, 0, 1, 9, 0, 0)
  if (fireDate <= new Date()) return

  await mod.scheduleNotificationAsync({
    identifier,
    content: {
      title: `Your ${wrappedYear} Wrapped is here`,
      body,
      data: { screen: 'wrapped', wrappedYear },
    },
    trigger: {
      type: 'date',
      date: fireDate,
      channelId: 'episode-reminders',
    },
  })
}

export async function cancelWrappedReminder(wrappedYear: number) {
  const mod = await getNotificationsModule()
  if (!mod) return

  await mod
    .cancelScheduledNotificationAsync(`bingetime-wrapped-${wrappedYear}`)
    .catch(() => {})
}
