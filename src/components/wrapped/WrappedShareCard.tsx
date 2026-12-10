// ─── WrappedShareCard — 9:16 story canvas for high-res capture ───

import { forwardRef } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import type { WrappedStats } from '@/lib/queries/wrapped'
import type { PersonaResult, SlideKind } from '@/lib/wrapped/logic'
import { WRAPPED_COLORS, WRAPPED_FONTS } from '@/theme/wrappedTokens'
import { ShareCaptureContext } from './ShareCaptureContext'
import {
  FinaleSlide,
  GenresSlide,
  IntroSlide,
  MoviesSlide,
  PersonaSlide,
  PlatformsSlide,
  SeriesSlide,
  TheaterFavoritesSlide,
  TheaterSlide,
  TimeSlide,
  TopSeriesSlide,
  YearOverYearSlide,
} from './slides'

export const SHARE_CARD_WIDTH = 360
export const SHARE_CARD_HEIGHT = 640

interface WrappedShareCardProps {
  stats: WrappedStats
  prevStats?: WrappedStats
  persona: PersonaResult
  kind: SlideKind
}

const noop = () => {}

export const WrappedShareCard = forwardRef<View, WrappedShareCardProps>(function WrappedShareCard(
  { stats, prevStats, persona, kind },
  ref,
) {
  const renderBody = () => {
    switch (kind) {
      case 'intro':
        return <IntroSlide stats={stats} active onAdvance={noop} />
      case 'time':
        return <TimeSlide stats={stats} active />
      case 'series':
        return <SeriesSlide stats={stats} active />
      case 'movies':
        return <MoviesSlide stats={stats} active />
      case 'theater':
        return <TheaterSlide stats={stats} active />
      case 'theaterFavorites':
        return <TheaterFavoritesSlide stats={stats} active />
      case 'topSeries':
        return <TopSeriesSlide stats={stats} active onOpenShow={noop} />
      case 'platforms':
        return <PlatformsSlide stats={stats} active />
      case 'genres':
        return <GenresSlide stats={stats} active />
      case 'persona':
        return <PersonaSlide stats={stats} persona={persona} active />
      case 'yearOverYear':
        return prevStats ? <YearOverYearSlide stats={stats} prevStats={prevStats} /> : null
      case 'finale':
      default:
        return (
          <FinaleSlide
            stats={stats}
            persona={persona}
            active
            onOpenBreakdown={noop}
            onReplay={noop}
          />
        )
    }
  }

  return (
    <ShareCaptureContext.Provider value>
      <View
        ref={ref}
        collapsable={false}
        style={styles.card}
      >
        <View style={styles.brandHeader}>
          <View style={styles.brandPill}>
            <Ionicons name="film-outline" size={12} color={WRAPPED_COLORS.amberStart} />
            <Text style={styles.brandText}>BINGETIME · {stats.year} WRAPPED</Text>
          </View>
        </View>

        <View style={styles.body}>{renderBody()}</View>

        <View style={styles.brandFooter}>
          <Text style={styles.footerTag}>TRACKED WITH BINGETIME</Text>
        </View>
      </View>
    </ShareCaptureContext.Provider>
  )
})

const styles = StyleSheet.create({
  card: {
    width: SHARE_CARD_WIDTH,
    height: SHARE_CARD_HEIGHT,
    backgroundColor: WRAPPED_COLORS.bg,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.10)',
    overflow: 'hidden',
    paddingTop: 14,
    paddingBottom: 12,
  },
  brandHeader: {
    alignItems: 'center',
    marginBottom: 4,
    zIndex: 10,
  },
  brandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
  },
  brandText: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 11,
    letterSpacing: 1.6,
    color: WRAPPED_COLORS.textPrimary,
  },
  body: {
    flex: 1,
  },
  brandFooter: {
    alignItems: 'center',
    paddingTop: 6,
  },
  footerTag: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 10,
    letterSpacing: 2,
    color: WRAPPED_COLORS.textMuted,
  },
})
