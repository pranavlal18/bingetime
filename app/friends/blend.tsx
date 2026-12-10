import { View, Text, ScrollView, Pressable, ActivityIndicator, StyleSheet } from 'react-native'
import { Stack, router, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { WRAPPED_COLORS } from '@/theme/wrappedTokens'
import { wrappedYearFor } from '@/lib/wrapped/logic'
import { useFriendWrappedCompare } from '@/lib/queries/friends'
import { BlendCompareSlide } from '@/components/wrapped/slides/BlendCompareSlide'
import { hapticLight } from '@/utils/haptics'

export default function FriendWrappedBlendScreen() {
  const { friendId } = useLocalSearchParams<{ friendId: string }>()
  const insets = useSafeAreaInsets()
  const year = wrappedYearFor()
  const { data, isLoading } = useFriendWrappedCompare(friendId ?? '', year)

  return (
    <View style={[styles.container, { paddingTop: insets.top + 12 }]}>
      <Stack.Screen options={{ headerShown: false }} />

      <View style={styles.header}>
        <Pressable
          onPress={() => {
            hapticLight()
            router.back()
          }}
          hitSlop={8}
        >
          <Ionicons name="close" size={24} color="#FFFFFF" />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        {isLoading ? (
          <ActivityIndicator color={WRAPPED_COLORS.amberStart} style={{ marginTop: 48 }} />
        ) : !data?.allowed ? (
          <View style={styles.empty}>
            <Ionicons name="lock-closed-outline" size={44} color="rgba(255,255,255,0.5)" />
            <Text style={styles.emptyText}>
              Wrapped Blend isn't available for this friend right now.
            </Text>
          </View>
        ) : (
          <BlendCompareSlide data={data} />
        )}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: WRAPPED_COLORS.bg },
  header: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  empty: { alignItems: 'center', paddingTop: 64, gap: 12, paddingHorizontal: 24 },
  emptyText: {
    fontFamily: 'Inter',
    fontSize: 15,
    color: 'rgba(255,255,255,0.75)',
    textAlign: 'center',
  },
})
