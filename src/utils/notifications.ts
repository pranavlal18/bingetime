import { Platform, Alert, Linking } from 'react-native'
import Constants, { ExecutionEnvironment } from 'expo-constants'

// Check if we're in Expo Go — which doesn't support expo-notifications on Android
const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient

export const NOTIFICATION_CHANNELS = {
  EPISODES: 'episode-reminders',
  CHAT_DMS: 'chat-dms',
  CHAT_CLUBS: 'chat-clubs',
  SOCIAL_ALERTS: 'social-alerts',
} as const

export const CHAT_CATEGORY_ID = 'chat_message'
export const CHAT_ACTION_REPLY = 'reply'
export const CHAT_ACTION_MARK_READ = 'mark_read'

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

let configurePromise: Promise<void> | null = null

// Configure notification behavior, Android channels, and interactive categories
async function configureNotifications(): Promise<void> {
  if (configurePromise) return configurePromise

  configurePromise = (async () => {
    const mod = await getNotificationsModule()
    if (!mod) return

    mod.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
        priority: mod.AndroidNotificationPriority?.HIGH ?? 'high',
      }),
    })

    // Create Android notification channels
    if (Platform.OS === 'android') {
      const highImportance = mod.AndroidImportance?.HIGH ?? 6

      await Promise.all([
        mod.setNotificationChannelAsync(NOTIFICATION_CHANNELS.EPISODES, {
          name: 'Episode Reminders',
          importance: highImportance,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: '#e94560',
        }),
        mod.setNotificationChannelAsync(NOTIFICATION_CHANNELS.CHAT_DMS, {
          name: 'Direct Messages',
          importance: highImportance,
          vibrationPattern: [0, 180, 120, 180],
          lightColor: '#d0bcff',
          showBadge: true,
          sound: 'default',
        }),
        mod.setNotificationChannelAsync(NOTIFICATION_CHANNELS.CHAT_CLUBS, {
          name: 'Show Clubs & Shared Lists',
          importance: highImportance,
          vibrationPattern: [0, 180, 120, 180],
          lightColor: '#d0bcff',
          showBadge: true,
          sound: 'default',
        }),
        mod.setNotificationChannelAsync(NOTIFICATION_CHANNELS.SOCIAL_ALERTS, {
          name: 'Friends & Recommendations',
          importance: highImportance,
          vibrationPattern: [0, 150, 100, 150],
          lightColor: '#d0bcff',
          showBadge: true,
          sound: 'default',
        }),
      ])
    }

    // Register WhatsApp-style inline Reply + Mark as read actions
    await mod
      .setNotificationCategoryAsync(CHAT_CATEGORY_ID, [
        {
          identifier: CHAT_ACTION_REPLY,
          buttonTitle: 'Reply',
          textInput: {
            submitButtonTitle: 'Send',
            placeholder: 'Reply…',
          },
          options: {
            opensAppToForeground: false,
          },
        },
        {
          identifier: CHAT_ACTION_MARK_READ,
          buttonTitle: 'Mark as read',
          options: {
            opensAppToForeground: false,
          },
        },
      ])
      .catch(() => {})
  })()

  return configurePromise
}

// Initialize configuration
void configureNotifications()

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

// Tracks recent stacked lines per conversation while unread in the tray
const pendingChatPreviews = new Map<string, string[]>()
const MAX_STACKED_LINES = 5

function conversationNotificationId(conversationKey: string): string {
  return `bingetime_conv_${conversationKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`
}

async function getReadyNotificationsModule() {
  await configureNotifications()
  const mod = await getNotificationsModule()
  if (!mod) return null

  const { status } = await mod.getPermissionsAsync()
  if (status !== 'granted') return null
  return mod
}

/**
 * Presents (or updates in-place) a WhatsApp-style stacked chat notification
 * with inline Reply + Mark as read actions.
 */
export async function presentChatNotification(input: {
  conversationKey: string
  title: string
  line: string
  channelId: typeof NOTIFICATION_CHANNELS.CHAT_DMS | typeof NOTIFICATION_CHANNELS.CHAT_CLUBS
  data: Record<string, unknown>
}) {
  const mod = await getReadyNotificationsModule()
  if (!mod) return

  const prev = pendingChatPreviews.get(input.conversationKey) ?? []
  const next = [...prev, input.line]
  pendingChatPreviews.set(input.conversationKey, next)

  const visibleLines = next.slice(-MAX_STACKED_LINES)
  const count = next.length

  await mod
    .scheduleNotificationAsync({
      identifier: conversationNotificationId(input.conversationKey),
      content: {
        title: input.title,
        subtitle: count > 1 ? `${count} new messages` : undefined,
        body: visibleLines.join('\n'),
        sound: 'default',
        priority: mod.AndroidNotificationPriority?.HIGH ?? 'high',
        categoryIdentifier: CHAT_CATEGORY_ID,
        threadIdentifier: input.conversationKey,
        interruptionLevel: 'active',
        data: input.data,
      },
      trigger: {
        channelId: input.channelId,
      },
    })
    .catch(() => {})
}

/**
 * Presents an immediate OS notification for social events (friend requests,
 * accepted requests, recommendations) when the app is backgrounded.
 */
export async function presentSocialNotification(input: {
  identifier?: string
  title: string
  body: string
  data: Record<string, unknown>
}) {
  const mod = await getReadyNotificationsModule()
  if (!mod) return

  await mod
    .scheduleNotificationAsync({
      identifier: input.identifier,
      content: {
        title: input.title,
        body: input.body,
        sound: 'default',
        priority: mod.AndroidNotificationPriority?.HIGH ?? 'high',
        interruptionLevel: 'active',
        data: input.data,
      },
      trigger: {
        channelId: NOTIFICATION_CHANNELS.SOCIAL_ALERTS,
      },
    })
    .catch(() => {})
}

/**
 * Clears stacked preview state and dismisses any presented OS notification
 * for the given conversation key (e.g. `thread:<id>` or `list:<id>`).
 */
export async function clearConversationNotifications(conversationKey: string) {
  pendingChatPreviews.delete(conversationKey)

  const mod = await getNotificationsModule()
  if (!mod) return

  await mod
    .dismissNotificationAsync(conversationNotificationId(conversationKey))
    .catch(() => {})
}

export function clearAllChatPreviewState() {
  pendingChatPreviews.clear()
}
