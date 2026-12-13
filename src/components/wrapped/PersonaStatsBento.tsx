import React from 'react'
import { View, Text, StyleSheet } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { Ionicons } from '@expo/vector-icons'

interface PersonaStatsBentoProps {
  peakDuration: string
  peakDate: string
  longestStreak: string
  busiestMonth: string
}

export function PersonaStatsBento({
  peakDuration,
  peakDate,
  longestStreak,
  busiestMonth,
}: PersonaStatsBentoProps) {
  return (
    <View style={styles.container}>
      {/* Top Tier: Peak Binge Day Hero Banner */}
      <LinearGradient
        colors={['rgba(246, 198, 122, 0.14)', 'rgba(255, 255, 255, 0.03)']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.heroCard}
      >
        {/* Subtle golden specular sheen along the top border */}
        <LinearGradient
          colors={['transparent', 'rgba(253, 224, 155, 0.65)', 'transparent']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.topSheen}
        />

        <View style={styles.heroLeft}>
          <View style={styles.eyebrowRow}>
            <Ionicons name="flash-outline" size={13} color="#EAB364" />
            <Text style={[styles.eyebrowText, { color: '#C8A677' }]}>
              PEAK BINGE DAY
            </Text>
          </View>
          <Text style={styles.heroDate} numberOfLines={1}>
            {peakDate}
          </Text>
        </View>

        <Text style={styles.heroStat}>{peakDuration}</Text>
      </LinearGradient>

      {/* Bottom Tier: 2-Column Split Tiles */}
      <View style={styles.splitRow}>
        {/* Left: Longest Streak */}
        <LinearGradient
          colors={['rgba(245, 178, 86, 0.09)', 'rgba(255, 255, 255, 0.025)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.splitTile, styles.streakBorder]}
        >
          <View style={styles.eyebrowRow}>
            <Ionicons name="flame-outline" size={13} color="#EAB364" />
            <Text style={styles.eyebrowText}>LONGEST STREAK</Text>
          </View>
          <Text style={styles.splitValueWhite} numberOfLines={1} adjustsFontSizeToFit>
            {longestStreak}
          </Text>
        </LinearGradient>

        {/* Right: Busiest Month */}
        <LinearGradient
          colors={['rgba(168, 85, 247, 0.14)', 'rgba(109, 40, 217, 0.05)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.splitTile, styles.monthBorder]}
        >
          <View style={styles.eyebrowRow}>
            <Ionicons name="calendar-outline" size={13} color="#C084FC" />
            <Text style={styles.eyebrowText}>BUSIEST MONTH</Text>
          </View>
          <Text style={styles.splitValuePurple} numberOfLines={1} adjustsFontSizeToFit>
            {busiestMonth}
          </Text>
        </LinearGradient>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: 10,
  },
  heroCard: {
    position: 'relative',
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(246, 200, 132, 0.22)',
  },
  topSheen: {
    position: 'absolute',
    top: 0,
    left: '18%',
    right: '18%',
    height: 1.5,
  },
  heroLeft: {
    flex: 1,
    gap: 5,
    paddingRight: 12,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  eyebrowText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 10.5,
    letterSpacing: 1.1,
    color: '#94A3B8',
  },
  heroDate: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
    color: '#F8FAFC',
  },
  heroStat: {
    fontFamily: 'BarlowCondensed_800ExtraBold',
    fontSize: 36,
    lineHeight: 38,
    color: '#F6C884',
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  splitRow: {
    flexDirection: 'row',
    gap: 10,
  },
  splitTile: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 18,
    borderWidth: 1,
    gap: 6,
  },
  streakBorder: {
    borderColor: 'rgba(246, 200, 132, 0.16)',
  },
  monthBorder: {
    borderColor: 'rgba(192, 132, 252, 0.28)',
  },
  splitValueWhite: {
    fontFamily: 'BarlowCondensed_800ExtraBold',
    fontSize: 26,
    lineHeight: 28,
    color: '#F8FAFC',
    letterSpacing: 0.2,
  },
  splitValuePurple: {
    fontFamily: 'BarlowCondensed_800ExtraBold',
    fontSize: 26,
    lineHeight: 28,
    color: '#C4B5FD',
    letterSpacing: 0.2,
  },
})
