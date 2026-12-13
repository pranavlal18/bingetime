import { memo, useId, useMemo } from 'react'
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import Svg, { ClipPath, Defs, G, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg'
import type { WrappedStats } from '@/lib/queries/wrapped'
import { WRAPPED_COLORS, WRAPPED_FONTS } from '@/theme/wrappedTokens'
import { AmbientGlow } from '../AmbientGlow'
import { GlassCard } from '../GlassCard'
import { GradientText } from '../GradientText'
import { useIsShareCapture } from '../ShareCaptureContext'
import { longHoursLabel, StaggerReveal } from '../shared'

const CARD_GAP = 6
const GLOW_PAD = 12
const WAVE_STEPS = 40
const GAP_AMPS = [12, 11, 9.5, 7.5] as const

interface WaveEdge {
  baseY: number
  amp: number
}

function evalEdge(x: number, w: number, edge: WaveEdge): { y: number; slope: number } {
  if (edge.amp === 0) return { y: edge.baseY, slope: 0 }
  const t = x / w
  const u = t + 0.05 * Math.sin(Math.PI * t)
  const duDt = 1 + 0.05 * Math.PI * Math.cos(Math.PI * t)
  const angle = 2 * Math.PI * u
  return {
    y: edge.baseY - edge.amp * Math.sin(angle),
    slope: ((-edge.amp * 2 * Math.PI) / w) * Math.cos(angle) * duDt,
  }
}

/** Closed rounded-corner ribbon path shifted by `pad` so outer neon glow fits inside the SVG. */
function buildRibbonPath(
  w: number,
  topEdge: WaveEdge,
  botEdge: WaveEdge,
  radius: number,
  pad: number,
): string {
  const top0 = evalEdge(0, w, topEdge)
  const topL = evalEdge(radius, w, topEdge)
  const topR = evalEdge(w - radius, w, topEdge)
  const topW = evalEdge(w, w, topEdge)

  const bot0 = evalEdge(0, w, botEdge)
  const botL = evalEdge(radius, w, botEdge)
  const botR = evalEdge(w - radius, w, botEdge)
  const botW = evalEdge(w, w, botEdge)

  const c = 0.45 * radius
  const k = 0.55 * radius
  const x0 = pad
  const xW = pad + w
  const parts: string[] = []

  // Top-left rounded corner into top edge
  parts.push(`M ${x0} ${(pad + top0.y + radius).toFixed(1)}`)
  parts.push(
    `C ${x0} ${(pad + top0.y + c).toFixed(1)}, ${(x0 + c).toFixed(1)} ${(pad + topL.y - topL.slope * k).toFixed(1)}, ${(x0 + radius).toFixed(1)} ${(pad + topL.y).toFixed(1)}`,
  )

  // Sample top edge left -> right
  if (topEdge.amp === 0) {
    parts.push(`L ${(xW - radius).toFixed(1)} ${(pad + topR.y).toFixed(1)}`)
  } else {
    for (let s = 1; s <= WAVE_STEPS; s++) {
      const x = radius + ((w - 2 * radius) * s) / WAVE_STEPS
      const pt = evalEdge(x, w, topEdge)
      parts.push(`L ${(x0 + x).toFixed(1)} ${(pad + pt.y).toFixed(1)}`)
    }
  }

  // Top-right rounded corner down right wall
  parts.push(
    `C ${(xW - c).toFixed(1)} ${(pad + topR.y + topR.slope * k).toFixed(1)}, ${xW.toFixed(1)} ${(pad + topW.y + c).toFixed(1)}, ${xW.toFixed(1)} ${(pad + topW.y + radius).toFixed(1)}`,
  )
  parts.push(`L ${xW.toFixed(1)} ${(pad + botW.y - radius).toFixed(1)}`)

  // Bottom-right rounded corner into bottom edge
  parts.push(
    `C ${xW.toFixed(1)} ${(pad + botW.y - c).toFixed(1)}, ${(xW - c).toFixed(1)} ${(pad + botR.y + botR.slope * k).toFixed(1)}, ${(xW - radius).toFixed(1)} ${(pad + botR.y).toFixed(1)}`,
  )

  // Sample bottom edge right -> left
  if (botEdge.amp === 0) {
    parts.push(`L ${(x0 + radius).toFixed(1)} ${(pad + botL.y).toFixed(1)}`)
  } else {
    for (let s = WAVE_STEPS - 1; s >= 0; s--) {
      const x = radius + ((w - 2 * radius) * s) / WAVE_STEPS
      const pt = evalEdge(x, w, botEdge)
      parts.push(`L ${(x0 + x).toFixed(1)} ${(pad + pt.y).toFixed(1)}`)
    }
  }

  // Bottom-left rounded corner back up left wall
  parts.push(
    `C ${(x0 + c).toFixed(1)} ${(pad + botL.y - botL.slope * k).toFixed(1)}, ${x0} ${(pad + bot0.y - c).toFixed(1)}, ${x0} ${(pad + bot0.y - radius).toFixed(1)}`,
  )
  parts.push('Z')

  return parts.join(' ')
}

/** Subtle diagonal silky sheen curve clipped inside each genre ribbon. */
function buildSilkWavePath(w: number, topY: number, bandH: number, pad: number): string {
  const yTop = pad + topY - 12
  const yEnd = pad + topY + bandH + 24
  return [
    `M ${(pad + w * 0.56).toFixed(1)} ${yTop.toFixed(1)}`,
    `C ${(pad + w * 0.44).toFixed(1)} ${(pad + topY + bandH * 0.35).toFixed(1)}, ${(pad + w * 0.54).toFixed(1)} ${(pad + topY + bandH * 0.72).toFixed(1)}, ${(pad + w * 0.74).toFixed(1)} ${yEnd.toFixed(1)}`,
    `L ${(pad + w + 16).toFixed(1)} ${yEnd.toFixed(1)}`,
    `L ${(pad + w + 16).toFixed(1)} ${yTop.toFixed(1)}`,
    'Z',
  ].join(' ')
}

export const GenresSlide = memo(function GenresSlide({
  stats,
  active = true,
}: {
  stats: WrappedStats
  active?: boolean
}) {
  const { width, height } = useWindowDimensions()
  const isShare = useIsShareCapture()
  const effectiveWidth = isShare ? 360 : width
  const chartW = Math.min(344, effectiveWidth - 40)
  const chartH = isShare ? 314 : Math.min(378, Math.max(296, Math.round(height * 0.44)))
  const svgW = chartW + GLOW_PAD * 2
  const svgH = chartH + GLOW_PAD * 2
  const genres = (stats.genres ?? []).filter((g) => Boolean(g?.genre?.trim())).slice(0, 5)
  const top = genres[0]
  const idPrefix = useId().replace(/:/g, '_')

  const bands = useMemo(() => {
    const n = genres.length
    if (n === 0) return []
    const totalGaps = Math.max(0, n - 1) * CARD_GAP
    const availH = chartH - totalGaps
    const minH = n <= 3 ? Math.min(56, availH / n) : Math.min(30, availH / n)
    const remaining = Math.max(0, availH - minH * n)
    const sumPct = genres.reduce((acc, g) => acc + Math.max(1, g.pct), 0)

    const heights = genres.map((g) => minH + (remaining * Math.max(1, g.pct)) / sumPct)
    const gapAmps = Array.from({ length: Math.max(0, n - 1) }, (_, idx) => {
      const target = GAP_AMPS[idx] ?? 7
      const cap = Math.min(heights[idx], heights[idx + 1]) * 0.22
      return Math.min(target, cap)
    })

    let cursorY = 0
    return genres.map((g, i) => {
      const h = heights[i]
      const topY = cursorY
      const botY = topY + h
      cursorY = botY + CARD_GAP

      const topEdge: WaveEdge = {
        baseY: topY,
        amp: i === 0 ? 0 : gapAmps[i - 1],
      }
      const botEdge: WaveEdge = {
        baseY: botY,
        amp: i === n - 1 ? 0 : gapAmps[i],
      }
      const radius = Math.min(14, h * 0.34)
      const palette = WRAPPED_COLORS.genres[i % WRAPPED_COLORS.genres.length]

      // Keep single-line labels centered safely between wave crests and troughs
      const labelCenterY =
        i === n - 1 && topEdge.amp > 0
          ? topY + h * 0.5 + topEdge.amp * 0.14
          : topY + h * 0.5

      return {
        genre: g,
        topY,
        height: h,
        labelCenterY,
        palette,
        gradId: `${idPrefix}_g_${i}`,
        silkGradId: `${idPrefix}_s_${i}`,
        clipId: `${idPrefix}_c_${i}`,
        cardPath: buildRibbonPath(chartW, topEdge, botEdge, radius, GLOW_PAD),
        silkPath: buildSilkWavePath(chartW, topY, h, GLOW_PAD),
      }
    })
  }, [genres, chartW, chartH, idPrefix])

  if (!top) return null
  const pctRounded = Math.round(top.pct)
  const shareNote =
    pctRounded >= 28 && pctRounded <= 36
      ? 'nearly a third of your year'
      : `${pctRounded}% of your total watch time`

  return (
    <View style={[styles.root, { gap: isShare ? 12 : 16 }]}>
      <AmbientGlow color={WRAPPED_COLORS.purpleMid} size={280} opacity={0.11} style={{ top: 45 }} />
      <AmbientGlow color="#0891B2" size={230} opacity={0.09} style={{ top: 190, right: -30 }} />

      <StaggerReveal active={active} delay={0} fromY={-10} style={styles.headerBlock}>
        <View style={styles.eyebrowRow}>
          <Ionicons name="trending-up" size={17} color="#E89D42" />
          <Text style={styles.eyebrowText}>TOP GENRES</Text>
        </View>
        <Text style={styles.subtitle}>Your taste recipe</Text>
      </StaggerReveal>

      <StaggerReveal active={active} delay={70} fromY={18} fromScale={0.96}>
        <View style={[styles.chartWrap, { width: svgW, height: svgH, marginVertical: -GLOW_PAD }]}>
          <Svg width={svgW} height={svgH}>
            <Defs>
              {bands.map((b) => (
                <SvgGradient key={b.gradId} id={b.gradId} x1="0.05" y1="0" x2="0.95" y2="1">
                  <Stop offset="0%" stopColor={b.palette.fillTop} stopOpacity={0.34} />
                  <Stop offset="55%" stopColor={b.palette.fillTop} stopOpacity={0.22} />
                  <Stop offset="100%" stopColor={b.palette.fillBottom} stopOpacity={0.42} />
                </SvgGradient>
              ))}
              {bands.map((b) => (
                <SvgGradient key={b.silkGradId} id={b.silkGradId} x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0%" stopColor="#FFFFFF" stopOpacity={0.07} />
                  <Stop offset="100%" stopColor="#FFFFFF" stopOpacity={0} />
                </SvgGradient>
              ))}
              {bands.map((b) => (
                <ClipPath key={b.clipId} id={b.clipId}>
                  <Path d={b.cardPath} />
                </ClipPath>
              ))}
            </Defs>

            {bands.map((b) => (
              <G key={`fill_${b.genre.genre}`} clipPath={`url(#${b.clipId})`}>
                <Path d={b.cardPath} fill={`url(#${b.gradId})`} />
                <Path d={b.silkPath} fill={`url(#${b.silkGradId})`} />
              </G>
            ))}

            {bands.map((b) => (
              <Path
                key={`halo_${b.genre.genre}`}
                d={b.cardPath}
                stroke={b.palette.stroke}
                strokeWidth={8}
                strokeOpacity={0.1}
                strokeLinejoin="round"
                fill="none"
              />
            ))}
            {bands.map((b) => (
              <Path
                key={`glow_${b.genre.genre}`}
                d={b.cardPath}
                stroke={b.palette.stroke}
                strokeWidth={4}
                strokeOpacity={0.24}
                strokeLinejoin="round"
                fill="none"
              />
            ))}
            {bands.map((b) => (
              <Path
                key={`rim_${b.genre.genre}`}
                d={b.cardPath}
                stroke={b.palette.stroke}
                strokeWidth={1.6}
                strokeOpacity={0.95}
                strokeLinejoin="round"
                fill="none"
              />
            ))}
          </Svg>

          {bands.map((b, idx) => (
            <StaggerReveal
              key={b.genre.genre}
              active={active}
              delay={120 + idx * 70}
              fromY={8}
              style={[
                styles.bandLabelRow,
                {
                  top: GLOW_PAD + b.labelCenterY - 13,
                  left: GLOW_PAD + 16,
                  right: GLOW_PAD + 16,
                },
              ]}
            >
              <View style={styles.bandLeft}>
                <View style={styles.dotWrap}>
                  <View
                    style={[styles.dotHalo, { backgroundColor: b.palette.stroke, opacity: 0.28 }]}
                  />
                  <View style={[styles.dot, { backgroundColor: b.palette.dot }]} />
                </View>
                <Text
                  style={styles.bandName}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                >
                  {b.genre.genre.toUpperCase()}
                </Text>
              </View>
              <Text style={styles.bandPct}>{Math.round(b.genre.pct)}%</Text>
            </StaggerReveal>
          ))}
        </View>
      </StaggerReveal>

      <StaggerReveal active={active} delay={420} fromY={16} style={[styles.heroCard, { width: chartW }]}>
        <GlassCard
          radius={16}
          padding={14}
          borderColor="rgba(168, 85, 247, 0.25)"
          tintColors={['rgba(124, 58, 237, 0.14)', 'rgba(30, 18, 56, 0.16)']}
        >
          <View style={styles.heroInner}>
            <Text style={styles.heroEyebrow}>YOUR #1 GENRE:</Text>
            <GradientText
              colors={['#C4B5FD', '#A855F7']}
              style={styles.heroGenre}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {top.genre.toUpperCase()}
            </GradientText>
            <Text style={styles.heroSub}>
              {longHoursLabel(top.seconds)} — {shareNote}
            </Text>
          </View>
        </GlassCard>
      </StaggerReveal>
    </View>
  )
})

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 10,
  },
  headerBlock: {
    alignItems: 'center',
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  eyebrowText: {
    fontFamily: 'Inter_700Bold',
    fontSize: 16,
    letterSpacing: 0.5,
    color: WRAPPED_COLORS.textPrimary,
  },
  subtitle: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 14,
    color: WRAPPED_COLORS.textSecondary,
    marginTop: 3,
  },
  chartWrap: {
    position: 'relative',
  },
  bandLabelRow: {
    position: 'absolute',
    height: 26,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
    paddingRight: 10,
  },
  dotWrap: {
    width: 11,
    height: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotHalo: {
    position: 'absolute',
    width: 11,
    height: 11,
    borderRadius: 5.5,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  bandName: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 14.5,
    letterSpacing: 0.3,
    color: WRAPPED_COLORS.textPrimary,
  },
  bandPct: {
    fontFamily: WRAPPED_FONTS.bodySemi,
    fontSize: 16.5,
    color: WRAPPED_COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  heroCard: {
    alignSelf: 'center',
  },
  heroInner: {
    alignItems: 'center',
  },
  heroEyebrow: {
    fontFamily: WRAPPED_FONTS.displayBold,
    fontSize: 12,
    letterSpacing: 1.3,
    color: 'rgba(196, 181, 253, 0.72)',
  },
  heroGenre: {
    fontFamily: WRAPPED_FONTS.display,
    fontSize: 38,
    lineHeight: 40,
    marginTop: 2,
    textAlign: 'center',
  },
  heroSub: {
    fontFamily: WRAPPED_FONTS.bodyReg,
    fontSize: 12.5,
    color: WRAPPED_COLORS.textSecondary,
    marginTop: 4,
    textAlign: 'center',
  },
})
