// ─── WrappedDeck — splash host + custom gesture story deck ───
// Layers: auto-play entrance choreography per slide, global tap/swipe/hold
// navigation (elastic pan, 30/70 tap zones, press-and-hold pause), and
// in-card micro-gestures above the tap zones. Auto-advance drives the
// segment progress; hold/scrub pause it via shared-value timing.

import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { ThemeContext, useTheme } from '@/contexts/ThemeContext'
import { getThemePayload } from '@/themes'
import { hapticLight } from '@/utils/haptics'
import type { WrappedStats } from '@/lib/queries/wrapped'
import {
  buildSlides,
  getPersona,
  splashVariantForYear,
  themeKeyForWrappedYear,
  type SlideKind,
} from '@/lib/wrapped/logic'
import WrappedSplash from './WrappedSplash'
import { MOTION, SLIDE_DURATIONS, SPRINGS, useReducedMotion } from './motion'
import {
  FinaleSlide,
  GenresSlide,
  IntroSlide,
  MoviesSlide,
  PersonaSlide,
  SeriesSlide,
  SlideShell,
  TimeSlide,
  TopSeriesSlide,
  YearOverYearSlide,
  YearSpecialSlide,
} from './slides'

interface WrappedDeckProps {
  stats: WrappedStats
  prevStats?: WrappedStats
  onClose: () => void
}

export default function WrappedDeck({ stats, prevStats, onClose }: WrappedDeckProps) {
  const outer = useTheme()
  const yearTheme = themeKeyForWrappedYear(stats.year)
  const skinValue = useMemo(
    () => ({
      themeKey: yearTheme,
      colors: getThemePayload(yearTheme).colors,
      tabBar: outer.tabBar,
      glass: outer.glass,
      availableThemes: outer.availableThemes,
      setTheme: outer.setTheme,
    }),
    [yearTheme, outer.tabBar, outer.glass, outer.availableThemes, outer.setTheme],
  )

  return (
    <ThemeContext.Provider value={skinValue}>
      <DeckInner stats={stats} prevStats={prevStats} onClose={onClose} />
    </ThemeContext.Provider>
  )
}

// ── Progress segment ──

const ProgressSegment = memo(function ProgressSegment({
  state,
  progress,
  doneColor,
  activeColor,
  trackColor,
}: {
  state: 'done' | 'current' | 'todo'
  progress: SharedValue<number>
  doneColor: string
  activeColor: string
  trackColor: string
}) {
  const style = useAnimatedStyle(() => ({
    transform: [{ scaleX: state === 'current' ? progress.value : state === 'done' ? 1 : 0 }],
  }))

  return (
    <View style={[styles.segmentTrack, { backgroundColor: trackColor }]}>
      <Animated.View
        style={[
          styles.segmentFill,
          { backgroundColor: state === 'todo' ? trackColor : state === 'current' ? activeColor : doneColor },
          style,
        ]}
      />
    </View>
  )
})

function SlidePane({
  slideIndex,
  isFirst,
  isLast,
  width,
  offsetX,
  onNavigate,
  onHoldChange,
  children,
}: {
  slideIndex: number
  isFirst: boolean
  isLast: boolean
  width: number
  offsetX: SharedValue<number>
  onNavigate: (fromIndex: number, translationX: number, velocityX: number) => void
  onHoldChange: (held: boolean) => void
  children: ReactNode
}) {
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-12, 12])
        .failOffsetY([-20, 20])
        .onUpdate((e) => {
          let off = e.translationX
          if ((isFirst && off > 0) || (isLast && off < 0)) off *= 0.35
          offsetX.value = -slideIndex * width + off
        })
        .onEnd((e) => {
          runOnJS(onNavigate)(slideIndex, e.translationX, e.velocityX)
        }),
    [slideIndex, isFirst, isLast, width, offsetX, onNavigate],
  )

  const hold = useMemo(
    () =>
      Gesture.LongPress()
        .minDuration(250)
        .onStart(() => {
          runOnJS(onHoldChange)(true)
        })
        .onFinalize(() => {
          runOnJS(onHoldChange)(false)
        }),
    [onHoldChange],
  )

  const nativeScroll = useMemo(() => Gesture.Native(), [])
  const gesture = useMemo(
    () => Gesture.Simultaneous(pan, hold, nativeScroll),
    [pan, hold, nativeScroll],
  )

  return (
    <GestureDetector gesture={gesture}>
      <View style={[styles.pane, { width, left: slideIndex * width }]}>{children}</View>
    </GestureDetector>
  )
}

function DeckInner({ stats, prevStats, onClose }: WrappedDeckProps) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const reduced = useReducedMotion()
  const [splashDone, setSplashDone] = useState(false)
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const [externalPaused, setExternalPaused] = useState(false)

  const indexRef = useRef(0)
  const offsetX = useSharedValue(0)
  const progress = useSharedValue(0)
  const lastTimedIndexRef = useRef(-1)

  // Freeze the slide list the moment the splash completes: prev-year data
  // arriving later must never insert/shift slides under the user mid-view.
  const [frozenSlides, setFrozenSlides] = useState<SlideKind[] | null>(null)
  const liveSlides = useMemo(() => buildSlides(stats, prevStats), [stats, prevStats])
  const slides = frozenSlides ?? liveSlides
  const slidesRef = useRef(slides)
  useEffect(() => {
    slidesRef.current = slides
  }, [slides])
  const persona = useMemo(() => getPersona(stats), [stats])

  const goTo = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(slidesRef.current.length - 1, next))
      if (clamped !== indexRef.current) {
        indexRef.current = clamped
        setIndex(clamped)
        hapticLight()
      }
      offsetX.value = withSpring(-clamped * width, SPRINGS.smooth)
    },
    [width, offsetX],
  )
  const goToRef = useRef(goTo)
  goToRef.current = goTo

  const advance = useCallback(() => goTo(indexRef.current + 1), [goTo])

  const handleSplashDone = useCallback(() => {
    setFrozenSlides(buildSlides(stats, prevStats))
    setSplashDone(true)
  }, [stats, prevStats])

  const replay = useCallback(() => {
    indexRef.current = 0
    setIndex(0)
    offsetX.value = 0
    progress.value = 0
    hapticLight()
  }, [offsetX, progress])

  // Auto-advance: shared progress drives the current segment; pauses freeze
  // it in place and resume from the remaining fraction.
  useEffect(() => {
    if (!splashDone) return
    const kind = slides[index]
    if (!kind) return
    const duration = SLIDE_DURATIONS[kind]
    const isLast = index === slides.length - 1

    if (lastTimedIndexRef.current !== index) {
      lastTimedIndexRef.current = index
      progress.value = 0
    }

    if (reduced || paused || externalPaused || duration === 0) {
      cancelAnimation(progress)
      if (isLast) progress.value = 1
      return
    }
    if (isLast) {
      progress.value = 1
      return
    }

    const remaining = Math.max(0, duration * (1 - progress.value))
    progress.value = withTiming(
      1,
      { duration: remaining, easing: Easing.linear },
      (finished) => {
        if (finished) runOnJS(goToRef.current)(indexRef.current + 1)
      },
    )
    return () => cancelAnimation(progress)
  }, [index, paused, externalPaused, reduced, splashDone, slides, progress])

  const handleNavigate = useCallback(
    (fromIndex: number, translationX: number, velocityX: number) => {
      if (fromIndex !== indexRef.current) return
      let target = fromIndex
      if (translationX < -60 || velocityX < -500) target = fromIndex + 1
      else if (translationX > 60 || velocityX > 500) target = fromIndex - 1
      goTo(target)
    },
    [goTo],
  )

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: offsetX.value }],
  }))

  const openShow = useCallback((showId: string) => {
    hapticLight()
    router.push(`/show/${showId}`)
  }, [])

  const renderSlide = useCallback(
    (kind: SlideKind) => {
      switch (kind) {
        case 'intro':
          return <IntroSlide stats={stats} onAdvance={advance} />
        case 'time':
          return <TimeSlide stats={stats} />
        case 'yearOverYear':
          return prevStats ? <YearOverYearSlide stats={stats} prevStats={prevStats} /> : null
        case 'series':
          return <SeriesSlide stats={stats} onOpenShow={openShow} />
        case 'movies':
          return <MoviesSlide stats={stats} />
        case 'topSeries':
          return (
            <TopSeriesSlide stats={stats} onOpenShow={openShow} />
          )
        case 'yearSpecial':
          return <YearSpecialSlide stats={stats} />
        case 'genres':
          return <GenresSlide stats={stats} />
        case 'persona':
          return (
            <PersonaSlide
              stats={stats}
              persona={persona}
              onScrubbingChange={setExternalPaused}
            />
          )
        case 'finale':
          return (
            <FinaleSlide
              stats={stats}
              persona={persona}
              onOpenBreakdown={() => {
                hapticLight()
                router.push('/profile/wrapped-stats')
              }}
              onReplay={replay}
            />
          )
      }
    },
    [stats, prevStats, persona, advance, replay, openShow],
  )

  if (!splashDone) {
    return (
      <WrappedSplash
        posterPaths={stats.top_shows.map((s) => s.poster_path)}
        onDone={handleSplashDone}
        variant={splashVariantForYear(stats.year)}
      />
    )
  }

  const isLast = index === slides.length - 1

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <View style={styles.segments}>
          {slides.map((kind, i) => (
            <ProgressSegment
              key={`${kind}-${i}`}
              state={i < index ? 'done' : i === index ? 'current' : 'todo'}
              progress={progress}
              doneColor={colors.primary}
              activeColor={colors.tertiary}
              trackColor={colors.surfaceContainerHighest}
            />
          ))}
        </View>
        <Pressable
          onPress={() => {
            hapticLight()
            onClose()
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Close Wrapped"
          style={styles.closeBtn}
        >
          <Ionicons name="close" size={22} color={colors.onSurfaceVariant} />
        </Pressable>
      </View>

      <View style={styles.stage}>
        <Animated.View style={[styles.row, rowStyle]} pointerEvents="box-none">
          {slides.map((kind, i) =>
            Math.abs(i - index) <= 1 ? (
              <SlidePane
                key={`${kind}-${i}`}
                slideIndex={i}
                isFirst={i === 0}
                isLast={i === slides.length - 1}
                width={width}
                offsetX={offsetX}
                onNavigate={handleNavigate}
                onHoldChange={setPaused}
              >
                <SlideShell key={`${kind}-${i === index}`} active={i === index}>
                  <ScrollView
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={styles.slideScrollContent}
                  >
                    {renderSlide(kind)}
                  </ScrollView>
                </SlideShell>
              </SlidePane>
            ) : null,
          )}
        </Animated.View>
      </View>

      <View style={[styles.controls, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable
          onPress={() => goTo(index - 1)}
          disabled={index === 0}
          accessibilityRole="button"
          accessibilityLabel="Previous slide"
          style={[styles.navBtn, { opacity: index === 0 ? 0.4 : 1 }]}
        >
          <Ionicons name="chevron-back" size={18} color={colors.onSurfaceVariant} />
          <Text style={[styles.navText, { color: colors.onSurfaceVariant }]}>Back</Text>
        </Pressable>

        <Text style={[styles.counter, { color: colors.onSurfaceVariant }]}>
          {index + 1} / {slides.length}
        </Text>

        {isLast ? (
          <Pressable
            onPress={() => {
              hapticLight()
              onClose()
            }}
            accessibilityRole="button"
            accessibilityLabel="Done"
            style={[styles.nextBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={[styles.nextText, { color: colors.onPrimary }]}>Done</Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={advance}
            accessibilityRole="button"
            accessibilityLabel="Next slide"
            style={[styles.nextBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={[styles.nextText, { color: colors.onPrimary }]}>Next</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.onPrimary} />
          </Pressable>
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
  },
  segments: {
    flex: 1,
    flexDirection: 'row',
    gap: 4,
  },
  segmentTrack: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  segmentFill: {
    flex: 1,
    borderRadius: 2,
    transformOrigin: 'left center',
  },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stage: {
    flex: 1,
  },
  tapZoneLeft: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: '30%',
  },
  tapZoneRight: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: '70%',
  },
  row: {
    flex: 1,
    zIndex: 2,
  },
  pane: {
    position: 'absolute',
    top: 0,
    bottom: 0,
  },
  slideScrollContent: {
    flexGrow: 1,
    paddingVertical: 16,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  navBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
  navText: {
    fontFamily: 'Inter',
    fontSize: 15,
    fontWeight: '600',
  },
  counter: {
    fontFamily: 'Inter',
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  nextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
    minWidth: 88,
    paddingHorizontal: 20,
    borderRadius: 22,
    justifyContent: 'center',
  },
  nextText: {
    fontFamily: 'Inter',
    fontSize: 15,
    fontWeight: '700',
  },
})

// Referenced so the shared enter duration stays the single source of truth.
void MOTION.enter
