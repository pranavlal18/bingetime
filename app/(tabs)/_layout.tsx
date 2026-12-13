import { useMemo } from 'react'
import { Tabs } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@/contexts/ThemeContext'
import { useAppStore, selectWallpaperActive } from '@/stores/appStore'

export default function TabLayout() {
  const { colors } = useTheme()
  const wallpaperActive = useAppStore(selectWallpaperActive)

  const screenOptions = useMemo(() => ({
    headerShown: false,
    animation: 'none' as const,
    // React Navigation's bottom-tabs `sceneStyle` is the scene's root — pin it so the
    // default LIGHT scene background can never bleed through our transparent roots.
    sceneStyle: { backgroundColor: wallpaperActive ? 'transparent' : colors.surface },
    tabBarActiveTintColor: colors.primary,
    tabBarInactiveTintColor: colors.outline,
    tabBarLabelStyle: {
      fontFamily: 'Inter',
      fontSize: 11,
      fontWeight: '500' as const,
    },
    tabBarStyle: {
      backgroundColor: 'rgba(20,17,26,0.88)',
      borderTopColor: 'rgba(255,255,255,0.06)',
      borderTopWidth: 1,
      height: 68,
      paddingBottom: 10,
      paddingTop: 8,
    },
  }), [colors, wallpaperActive])

  return (
    <Tabs screenOptions={screenOptions}>

      <Tabs.Screen
        name="shows/index"
        options={{
          title: 'Shows',
          tabBarIcon: ({ color }) => (
            <Ionicons name="tv-outline" size={25} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="movies/index"
        options={{
          title: 'Movies',
          tabBarIcon: ({ color }) => (
            <Ionicons name="film-outline" size={25} color={color} />
          ),
        }}
      />
       <Tabs.Screen
        name="discover/index"
        options={{
          title: 'Discover',
          tabBarIcon: ({ color }) => (
            <Ionicons name="search-outline" size={25} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile/index"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color }) => (
            <Ionicons name="person-outline" size={25} color={color} />
          ),
        }}
      />
    </Tabs>
  )
}
