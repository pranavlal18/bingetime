import { memo } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import type { WrappedStats } from '@/lib/queries/wrapped'
import { WRAPPED_COLORS, WRAPPED_FONTS } from '@/theme/wrappedTokens'
import { AmbientGlow } from '../AmbientGlow'
import { GlassCard } from '../GlassCard'
import { GradientText } from '../GradientText'
import { useIsShareCapture } from '../ShareCaptureContext'
import { AnimatedGlowBar, Eyebrow, longHoursLabel, PosterTile, StaggerReveal } from '../shared'

export const TopSeriesSlide = memo(function TopSeriesSlide({
  stats,
  active = true,
  onOpenShow,
}: {
  stats: WrappedStats
  active?: boolean
  onOpenShow: (showId: string) => void
}) {
  const isShare = useIsShareCapture()
  const [top, ...rest] = stats.top_shows
  if (!top) return null

  const rowColors = ['#38BDF8', WRAPPED_COLORS.purpleMid, WRAPPED_COLORS.amberMid, '#A78BFA']
  const heroPosterW = isShare ? 84 : 106
  const heroPosterH = isShare ? 124 : 156
  const rowPosterW = isShare ? 30 : 36
  const rowPosterH = isShare ? 44 : 52

  return (
    <View style={[styles.root, isShare ? { paddingTop: 4, paddingBottom: 4 } : null]}>
      <AmbientGlow color={WRAPPED_COLORS.amberMid} size={280} opacity={0.14} style={{ top: -10 }} />
      <AmbientGlow color="#38BDF8" size={260} opacity={0.12} style={{ top: 90 }} />

      <Eyebrow icon="trophy-outline" text="TOP SERIES" color={WRAPPED_COLORS.amberMid} />

      <StaggerReveal active={active} delay={40} fromY={16} fromScale={0.93} style={styles.heroPressable}>
        <Pressable
          onPress={() => onOpenShow(top.show_id)}
          accessibilityRole="button"
          accessibilityLabel={`Open ${top.name}`}
          style={({ pressed }) => [{ opacity: pressed ? 0.9 : 1 }]}
        >
          <GlassCard
            padding={isShare ? 10 : 14}
            borderColor="rgba(245, 158, 11, 0.30)"
            tintColors={['rgba(245, 158, 11, 0.10)', 'rgba(56, 189, 248, 0.06)']}
          >
            <LinearGradient
              colors={[WRAPPED_COLORS.amberStart, WRAPPED_COLORS.amberMid]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.rankBadge}
            >
              <Text style={styles.rankBadgeText}>#1</Text>
            </LinearGradient>

            <View style={styles.heroCenter}>
              <PosterTile
                path={top.poster_path}
                width={heroPosterW}
                height={heroPosterH}
                radius={12}
                borderColor="rgba(253, 230, 138, 0.35)"
              />
              <GradientText
                colors={[WRAPPED_COLORS.amberStart, WRAPPED_COLORS.amberMid]}
                style={[styles.heroTitle, isShare ? { fontSize: 24, lineHeight: 26, marginTop: 6 } : null]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {top.name.toUpperCase()}
              </GradientText>
              <Text style={styles.heroSub}>
                {longHoursLabel(top.seconds)} · {top.episodes} episodes
              </Text>
            </View>
          </GlassCard>
        </Pressable>
      </StaggerReveal>

      <View style={[styles.rankList, isShare ? { gap: 6, marginTop: 6 } : null]}>
        {rest.map((s, i) => {
          const accent = rowColors[i % rowColors.length]
          return (
            <StaggerReveal key={s.show_id} active={active} delay={150 + i * 65} fromY={14} fromScale={0.96}>
              <Pressable
                onPress={() => onOpenShow(s.show_id)}
                accessibilityRole="button"
                accessibilityLabel={`Open ${s.name}`}
                style={({ pressed }) => [{ opacity: pressed ? 0.86 : 1 }]}
              >
                <GlassCard radius={14} padding={isShare ? 8 : 10}>
                  <View style={styles.rankRow}>
                    <PosterTile path={s.poster_path} width={rowPosterW} height={rowPosterH} radius={6} />
                    <View style={styles.rankMain}>
                      <Text style={[styles.rankName, isShare ? { fontSize: 16, lineHeight: 18 } : null]} numberOfLines={1}>
                        {s.name.toUpperCase()}
                      </Text>
                      <Text style={styles.rankHours}>{longHoursLabel(s.seconds)}</Text>
                      <View style={styles.barWrap}>
                        <AnimatedGlowBar
                          active={active}
                          fraction={top.seconds > 0 ? s.seconds / top.seconds : 0}
                          color={accent}
                          delay={200 + i * 70}
                          height={4}
                        />
                      </View>
                    </View>
                    <Text style={[styles.rankNum, isShare ? { fontSize: 18 } : null]}>#{i + 2}</Text>
                  </View>
                </GlassCard>
              </Pressable>
            </StaggerReveal>
          )
        })}
      </View>

      {!isShare ? <Text style={styles.hint}>Tap a poster to open the show</Text> : null}
    </View>
  )
})

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
  },
  heroPressable: {
    width: '100%',
    marginTop: 8,
  },
  rankBadge: {
    position: 'absolute',
    top: 0,
    left: 0,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    zIndex: 4,
  },
  rankBadgeText: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 16,
    color: '#18131E',
  },
  heroCenter: {
    alignItems: 'center',
  },
  heroTitle: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 30,
    lineHeight: 32,
    letterSpacing: -0.3,
    marginTop: 10,
    textAlign: 'center',
  },
  heroSub: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 12,
    color: WRAPPED_COLORS.textSecondary,
    marginTop: 2,
  },
  rankList: {
    width: '100%',
    gap: 8,
    marginTop: 10,
  },
  rankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rankMain: {
    flex: 1,
  },
  rankName: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 18,
    lineHeight: 20,
    color: WRAPPED_COLORS.textPrimary,
  },
  rankHours: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 11,
    color: WRAPPED_COLORS.textSecondary,
    marginTop: 1,
    fontVariant: ['tabular-nums'],
  },
  barWrap: {
    marginTop: 5,
  },
  rankNum: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 20,
    color: WRAPPED_COLORS.textSecondary,
    paddingLeft: 4,
  },
  hint: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 11,
    color: WRAPPED_COLORS.textMuted,
    marginTop: 8,
  },
})
