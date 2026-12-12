// ─── WrappedDeck — splash host + gesture-driven paging story deck + audio ───

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { router, useIsFocused } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated'
import { hapticLight, hapticMedium, hapticSuccess } from '@/utils/haptics'
import type { WrappedStats } from '@/lib/queries/wrapped'
import {
  buildSlides,
  getPersona,
  splashVariantForYear,
  type SlideKind,
} from '@/lib/wrapped/logic'
import { WRAPPED_COLORS } from '@/theme/wrappedTokens'
import { AmbientGlow } from './AmbientGlow'
import { useWrappedSound } from './sound'
import { WrappedShareModal } from './WrappedShareModal'
import WrappedSplash from './WrappedSplash'
import {
  FinaleSlide,
  GenresSlide,
  IntroSlide,
  MoviesSlide,
  PersonaSlide,
  PlatformsSlide,
  SeriesSlide,
  SlideShell,
  TheaterFavoritesSlide,
  TheaterSlide,
  TimeSlide,
  TopSeriesSlide,
  YearOverYearSlide,
} from './slides'

interface WrappedDeckProps {
  stats: WrappedStats
  prevStats?: WrappedStats
  onClose: () => void
}

function SlideTransitionFrame({
  index,
  width,
  scrollX,
  children,
}: {
  index: number
  width: number
  scrollX: SharedValue<number>
  children: ReactNode
}) {
  const animStyle = useAnimatedStyle(() => {
    const progress = (scrollX.value - index * width) / Math.max(1, width)
    const scale = interpolate(
      progress,
      [-1, 0, 1],
      [0.9, 1, 0.9],
      Extrapolation.CLAMP,
    )
    const opacity = interpolate(
      progress,
      [-0.9, 0, 0.9],
      [0.3, 1, 0.3],
      Extrapolation.CLAMP,
    )
    const translateX = interpolate(
      progress,
      [-1, 0, 1],
      [-width * 0.1, 0, width * 0.1],
      Extrapolation.CLAMP,
    )
    return {
      opacity,
      transform: [{ translateX }, { scale }],
    }
  })

  return (
    <Animated.View style={[{ width, flex: 1 }, animStyle]}>
      {children}
    </Animated.View>
  )
}

export default function WrappedDeck({ stats, prevStats, onClose }: WrappedDeckProps) {
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const isFocused = useIsFocused()
  const [appActive, setAppActive] = useState(AppState.currentState === 'active')
  const [splashDone, setSplashDone] = useState(false)
  const [index, setIndex] = useState(0)
  const [shareOpen, setShareOpen] = useState(false)
  const scrollRef = useRef<Animated.ScrollView>(null)
  const scrollX = useSharedValue(0)
  const prevSlideRef = useRef(0)

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      setAppActive(state === 'active')
    })
    return () => sub.remove()
  }, [])

  const sound = useWrappedSound(splashDone && isFocused && appActive)

  // Freeze the slide list the moment the splash completes: prev-year data
  // arriving later must never insert/shift slides under the user mid-view.
  const [frozenSlides, setFrozenSlides] = useState<SlideKind[] | null>(null)
  const liveSlides = useMemo(() => buildSlides(stats, prevStats), [stats, prevStats])
  const slides = frozenSlides ?? liveSlides
  const persona = useMemo(() => getPersona(stats), [stats])

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollX.value = e.contentOffset.x
    },
  })

  // Parallax ambient backdrop tracking scrollX
  const backdropStyle = useAnimatedStyle(() => {
    const maxScroll = Math.max(1, (slides.length - 1) * width)
    const t = scrollX.value / maxScroll
    return {
      transform: [
        { translateX: interpolate(t, [0, 1], [30, -50], Extrapolation.CLAMP) },
        { translateY: interpolate(t, [0, 0.5, 1], [0, -24, 12], Extrapolation.CLAMP) },
      ],
    }
  })

  // Trigger audio + haptics whenever active slide index changes
  useEffect(() => {
    if (!splashDone) return
    if (prevSlideRef.current === index) return
    prevSlideRef.current = index
    const kind = slides[index]
    sound.playWhoosh()
    let timer: ReturnType<typeof setTimeout> | undefined
    if (kind === 'finale') {
      hapticSuccess()
      timer = setTimeout(() => sound.playFinale(), 160)
    } else if (kind === 'persona' || kind === 'topSeries' || kind === 'theaterFavorites' || kind === 'platforms') {
      hapticMedium()
      timer = setTimeout(() => sound.playReveal(), 180)
    } else {
      hapticLight()
    }
    return () => {
      if (timer) clearTimeout(timer)
    }
  }, [index, splashDone, slides, sound])

  const settleIndex = useCallback(
    (offsetX: number) => {
      const next = Math.max(0, Math.min(slides.length - 1, Math.round(offsetX / Math.max(1, width))))
      setIndex((prev) => (prev !== next ? next : prev))
    },
    [slides.length, width],
  )

  const goTo = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(slides.length - 1, next))
      setIndex(clamped)
      scrollRef.current?.scrollTo({ x: clamped * width, y: 0, animated: true })
    },
    [slides.length, width],
  )

  const advance = useCallback(() => goTo(index + 1), [goTo, index])

  const handleSplashDone = useCallback(() => {
    setFrozenSlides(buildSlides(stats, prevStats))
    setSplashDone(true)
  }, [stats, prevStats])

  const replay = useCallback(() => {
    sound.playWhoosh()
    hapticLight()
    setIndex(0)
    scrollRef.current?.scrollTo({ x: 0, y: 0, animated: true })
  }, [sound])

  const renderSlide = useCallback(
    (kind: SlideKind, active: boolean) => {
      switch (kind) {
        case 'intro':
          return <IntroSlide stats={stats} active={active} onAdvance={advance} />
        case 'time':
          return <TimeSlide stats={stats} active={active} onTick={sound.playTick} />
        case 'yearOverYear':
          return prevStats ? <YearOverYearSlide stats={stats} prevStats={prevStats} /> : null
        case 'series':
          return <SeriesSlide stats={stats} active={active} />
        case 'movies':
          return <MoviesSlide stats={stats} active={active} />
        case 'theater':
          return <TheaterSlide stats={stats} active={active} />
        case 'theaterFavorites':
          return <TheaterFavoritesSlide stats={stats} active={active} />
        case 'topSeries':
          return (
            <TopSeriesSlide
              stats={stats}
              active={active}
              onOpenShow={(showId) => {
                hapticLight()
                router.push(`/show/${showId}`)
              }}
            />
          )
        case 'platforms':
          return <PlatformsSlide stats={stats} active={active} />
        case 'genres':
          return <GenresSlide stats={stats} active={active} />
        case 'persona':
          return <PersonaSlide stats={stats} persona={persona} active={active} />
        case 'finale':
          return (
            <FinaleSlide
              stats={stats}
              persona={persona}
              active={active}
              onShare={() => {
                hapticLight()
                setShareOpen(true)
              }}
              onOpenBreakdown={() => {
                hapticLight()
                router.push('/profile/wrapped-stats')
              }}
              onReplay={replay}
            />
          )
        default:
          return null
      }
    },
    [stats, prevStats, persona, advance, replay, sound.playTick],
  )

  if (!splashDone) {
    return (
      <>
        <StatusBar style="light" />
        <WrappedSplash
          posterPaths={stats.top_shows.map((s) => s.poster_path)}
          onDone={handleSplashDone}
          variant={splashVariantForYear(stats.year)}
        />
      </>
    )
  }

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]} pointerEvents="none">
        <AmbientGlow color={WRAPPED_COLORS.purpleDeep} size={360} opacity={0.1} style={{ top: -80, left: -40 }} />
      </Animated.View>

      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <View style={styles.segments}>
          {slides.map((kind, i) => (
            <Pressable
              key={`${kind}-${i}`}
              onPress={() => goTo(i)}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`Go to slide ${i + 1}`}
              style={styles.segmentHit}
            >
              <View
                style={[
                  styles.segment,
                  {
                    backgroundColor:
                      i === index
                        ? '#E8A85A'
                        : i < index
                          ? WRAPPED_COLORS.purpleMid
                          : 'rgba(255, 255, 255, 0.14)',
                  },
                ]}
              />
            </Pressable>
          ))}
        </View>

        <View style={styles.headerActions}>
          <Pressable
            onPress={() => {
              hapticLight()
              setShareOpen(true)
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Share Wrapped story"
            style={styles.headerBtn}
          >
            <Ionicons name="share-outline" size={16} color={WRAPPED_COLORS.textSecondary} />
          </Pressable>

          <Pressable
            onPress={() => {
              hapticLight()
              sound.toggleMute()
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={sound.muted ? 'Unmute Wrapped audio' : 'Mute Wrapped audio'}
            style={styles.headerBtn}
          >
            <Ionicons
              name={sound.muted ? 'volume-mute-outline' : 'volume-high-outline'}
              size={16}
              color={sound.muted ? WRAPPED_COLORS.textMuted : WRAPPED_COLORS.textSecondary}
            />
          </Pressable>

          <Pressable
            onPress={() => {
              hapticLight()
              onClose()
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Close Wrapped"
            style={styles.headerBtn}
          >
            <Ionicons name="close" size={18} color={WRAPPED_COLORS.textSecondary} />
          </Pressable>
        </View>
      </View>

      <Animated.ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={scrollHandler}
        onMomentumScrollEnd={(e) => settleIndex(e.nativeEvent.contentOffset.x)}
        onScrollEndDrag={(e) => {
          const vx = e.nativeEvent.velocity?.x ?? 0
          if (Math.abs(vx) < 0.1) {
            settleIndex(e.nativeEvent.contentOffset.x)
          }
        }}
        style={styles.list}
      >
        {slides.map((kind, idx) => (
          <SlideTransitionFrame key={kind} index={idx} width={width} scrollX={scrollX}>
            <SlideShell active={idx === index}>
              <ScrollView
                nestedScrollEnabled
                showsVerticalScrollIndicator={false}
                contentContainerStyle={[
                  styles.slideScrollContent,
                  { paddingBottom: Math.max(16, insets.bottom + 8) },
                ]}
              >
                {renderSlide(kind, idx === index)}
              </ScrollView>
            </SlideShell>
          </SlideTransitionFrame>
        ))}
      </Animated.ScrollView>

      <WrappedShareModal
        visible={shareOpen}
        stats={stats}
        prevStats={prevStats}
        persona={persona}
        currentSlide={slides[index] ?? 'finale'}
        onClose={() => setShareOpen(false)}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0A0A0F',
  },
  header: {
    paddingHorizontal: 16,
    zIndex: 10,
  },
  segments: {
    width: '100%',
    flexDirection: 'row',
    gap: 6,
  },
  segmentHit: {
    flex: 1,
    paddingVertical: 6,
  },
  segment: {
    height: 3,
    borderRadius: 1.5,
  },
  headerActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  headerBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    flex: 1,
  },
  slideScrollContent: {
    flexGrow: 1,
    paddingTop: 4,
  },
})
