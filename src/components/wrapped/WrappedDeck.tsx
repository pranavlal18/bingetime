// ─── WrappedDeck — splash host + paging story deck ───

import { useCallback, useMemo, useRef, useState } from 'react'
import {
  FlatList,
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

function DeckInner({ stats, prevStats, onClose }: WrappedDeckProps) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const [splashDone, setSplashDone] = useState(false)
  const [index, setIndex] = useState(0)
  const listRef = useRef<FlatList<SlideKind>>(null)

  // Freeze the slide list the moment the splash completes: prev-year data
  // arriving later must never insert/shift slides under the user mid-view.
  const [frozenSlides, setFrozenSlides] = useState<SlideKind[] | null>(null)
  const liveSlides = useMemo(() => buildSlides(stats, prevStats), [stats, prevStats])
  const slides = frozenSlides ?? liveSlides
  const persona = useMemo(() => getPersona(stats), [stats])

  const goTo = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(slides.length - 1, next))
      setIndex((prev) => {
        if (clamped !== prev) hapticLight()
        return clamped
      })
      listRef.current?.scrollToOffset({ offset: clamped * width, animated: true })
    },
    [slides.length, width],
  )

  const advance = useCallback(() => goTo(index + 1), [goTo, index])

  const handleSplashDone = useCallback(() => {
    setFrozenSlides(buildSlides(stats, prevStats))
    setSplashDone(true)
  }, [stats, prevStats])

  const replay = useCallback(() => {
    setIndex(0)
    hapticLight()
    listRef.current?.scrollToOffset({ offset: 0, animated: true })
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
          return <SeriesSlide stats={stats} />
        case 'movies':
          return <MoviesSlide stats={stats} />
        case 'topSeries':
          return (
            <TopSeriesSlide
              stats={stats}
              onOpenShow={(showId) => {
                hapticLight()
                router.push(`/show/${showId}`)
              }}
            />
          )
        case 'yearSpecial':
          return <YearSpecialSlide stats={stats} />
        case 'genres':
          return <GenresSlide stats={stats} />
        case 'persona':
          return <PersonaSlide stats={stats} persona={persona} />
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
    [stats, prevStats, persona, advance, replay],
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
            <View
              key={`${kind}-${i}`}
              style={[
                styles.segment,
                {
                  backgroundColor:
                    i === index
                      ? colors.tertiary
                      : i < index
                        ? colors.primary
                        : colors.surfaceContainerHighest,
                },
              ]}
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

      <FlatList<SlideKind>
        ref={listRef}
        data={slides}
        keyExtractor={(kind, i) => `${kind}-${i}`}
        extraData={index}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        snapToInterval={width}
        snapToAlignment="start"
        decelerationRate="fast"
        windowSize={2}
        initialNumToRender={1}
        removeClippedSubviews
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        onMomentumScrollEnd={(e) => {
          const next = Math.max(
            0,
            Math.min(slides.length - 1, Math.round(e.nativeEvent.contentOffset.x / width)),
          )
          if (next !== index) {
            hapticLight()
            setIndex(next)
          }
        }}
        renderItem={({ item, index: idx }) => (
          <View style={{ width }}>
            <SlideShell key={`${item}-${idx === index}`} active={idx === index}>
              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.slideScrollContent}
              >
                {renderSlide(item)}
              </ScrollView>
            </SlideShell>
          </View>
        )}
        style={styles.list}
      />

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
  segment: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    flex: 1,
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
