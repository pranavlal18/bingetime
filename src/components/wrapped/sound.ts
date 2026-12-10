// ─── Wrapped Audio Engine — ambient pad + SFX via expo-audio ───

import { useCallback, useEffect, useMemo, useState } from 'react'
import { setAudioModeAsync, useAudioPlayer, type AudioPlayer } from 'expo-audio'

const SOURCES = {
  ambient: require('../../../assets/sounds/ambient.wav'),
  whoosh: require('../../../assets/sounds/whoosh.wav'),
  tick: require('../../../assets/sounds/tick.wav'),
  reveal: require('../../../assets/sounds/reveal.wav'),
  finale: require('../../../assets/sounds/finale.wav'),
} as const

function triggerOneShot(player: AudioPlayer, muted: boolean, volume: number) {
  if (muted) return
  try {
    player.volume = volume
    player
      .seekTo(0)
      .then(() => {
        try {
          player.play()
        } catch {
          // Ignore playback interruptions
        }
      })
      .catch(() => {})
  } catch {
    // Ignore playback interruptions
  }
}

export function useWrappedSound(active: boolean) {
  const [muted, setMuted] = useState(false)

  const ambientPlayer = useAudioPlayer(SOURCES.ambient)
  const whooshPlayer = useAudioPlayer(SOURCES.whoosh)
  const tickPlayer = useAudioPlayer(SOURCES.tick)
  const revealPlayer = useAudioPlayer(SOURCES.reveal)
  const finalePlayer = useAudioPlayer(SOURCES.finale)

  useEffect(() => {
    setAudioModeAsync({
      playsInSilentMode: false,
      interruptionMode: 'mixWithOthers',
    }).catch(() => {})
  }, [])

  useEffect(() => {
    try {
      ambientPlayer.loop = true
      ambientPlayer.volume = 0.22
      ambientPlayer.muted = muted
      if (active && !muted) {
        ambientPlayer.play()
      } else {
        ambientPlayer.pause()
      }
    } catch {
      // Ignore audio session unavailability
    }
  }, [active, muted, ambientPlayer])

  const toggleMute = useCallback(() => {
    setMuted((prev) => !prev)
  }, [])

  const playWhoosh = useCallback(() => triggerOneShot(whooshPlayer, muted, 0.55), [whooshPlayer, muted])
  const playTick = useCallback(() => triggerOneShot(tickPlayer, muted, 0.3), [tickPlayer, muted])
  const playReveal = useCallback(() => triggerOneShot(revealPlayer, muted, 0.65), [revealPlayer, muted])
  const playFinale = useCallback(() => triggerOneShot(finalePlayer, muted, 0.72), [finalePlayer, muted])

  return useMemo(
    () => ({
      muted,
      toggleMute,
      playWhoosh,
      playTick,
      playReveal,
      playFinale,
    }),
    [muted, toggleMute, playWhoosh, playTick, playReveal, playFinale],
  )
}
