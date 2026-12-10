// ─── Query parsing — "the bear s2e3 2023" → structured search terms ───
//
// Two layers, in this order:
//
//   1. A model parser, registered with `registerModelTitleParser`. That is where
//      Cactus Needle goes once the native module is verified in a dev-client
//      build. It is optional: nothing in the bundle references the native
//      package unless it is registered.
//   2. The deterministic parser below. It is the default and the fallback, runs
//      on the JS thread, and never blocks or fails a search.
//
// The contract is deliberately safe: when no structure is found the parser
// reports `applied: false` and callers search the raw text, so a query the
// model has never seen behaves exactly like it did before this file existed.

export interface ParsedQuery {
  /** The text the user typed, untouched */
  raw: string
  /** The term to actually search for ('the bear s2e3 2023' → 'the bear') */
  title: string
  /** 4-digit year, only when it wasn't the entire query */
  year?: string
  season?: number
  episode?: number
  /** Only set when the query said so ('dune movie', 'the bear tv show') */
  mediaType?: 'tv' | 'movie'
  /** 0–1 — how confident the parse is; models report their own score */
  confidence: number
  /** False means "no structure found, search `raw`" */
  applied: boolean
}

/** What a model adapter has to implement to take over parsing. */
export type ModelTitleParser = (raw: string) => Promise<ParsedQuery | null>

/** Time budget for the model layer; past this we use the deterministic parse. */
const MODEL_TIMEOUT_MS = 2500

let modelParser: ModelTitleParser | null = null

/**
 * Registers (or clears, with `null`) the on-device model parser.
 *
 * Deliberately not called anywhere yet: `cactus-react-native` is a native
 * module and must be proven in a dev-client build first. Until then this module
 * resolves every query deterministically.
 */
export function registerModelTitleParser(parser: ModelTitleParser | null): void {
  modelParser = parser
}

// ── Deterministic parser ──

/** s2e3, season2e3, s02e03 */
const SEASON_AND_EPISODE = /\bs(?:eason)?\s*(\d{1,2})\s*e\s*(\d{1,3})\b/i
/** season 2 episode 3 / season 2 ep 3 */
const SEASON_EPISODE_WORDS = /\bseason\s*(\d{1,2})\s*(?:,|and|&)?\s*(?:episode|ep)\s*(\d{1,3})\b/i
/** 2x05 — the classic TV Time / IMDb shape */
const EPISODE_X_FORM = /\b(\d{1,2})\s*[x×]\s*(\d{1,3})\b/i
/** season 2, with no episode attached */
const SEASON_ONLY = /\bseason\s*(\d{1,2})\b/i
/** episode 3 / ep 3 */
const EPISODE_ONLY = /\b(?:episode|ep)\s*(\d{1,3})\b/i
const MOVIE_WORD = /\b(movies?|film)\b/i
// 'tv show' is consumed together, and bare 'show' is never matched on its own —
// otherwise 'The Truman Show' would be searched as 'The Truman'.
const TV_WORD = /\b(?:tv(?:\s+(?:shows?|series))?|television|series|sitcom)\b/i
const YEAR = /\b((?:19|20)\d{2})\b/

const CACHE_LIMIT = 120
const cache = new Map<string, ParsedQuery>()

function toInt(value: string | undefined): number | undefined {
  if (value == null) return undefined
  const n = Number.parseInt(value, 10)
  return Number.isFinite(n) && n > 0 ? n : undefined
}

/** Collapse the whitespace and punctuation left behind after a fragment is cut. */
function tidy(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—·,:;|]+/, '')
    .replace(/[\s\-–—·,:;|]+$/, '')
    .trim()
    // 'season 2 episode 3 of the bear' → 'the bear'. Only 'of', because
    // 'from', 'in' and 'up' are real titles.
    .replace(/^of\s+(?=\S)/i, '')
    .trim()
}

function parseDeterministically(raw: string): ParsedQuery {
  const trimmed = raw.trim()
  let rest = trimmed
  let season: number | undefined
  let episode: number | undefined
  let mediaType: 'tv' | 'movie' | undefined

  const cut = (pattern: RegExp): RegExpMatchArray | null => {
    const match = rest.match(pattern)
    if (!match || match.index == null) return null
    rest = `${rest.slice(0, match.index)} ${rest.slice(match.index + match[0].length)}`
    return match
  }

  // Episode markers first — they are the most specific patterns, and matching
  // them before the year keeps "S2E3" from being mistaken for anything else.
  const combo =
    cut(SEASON_AND_EPISODE) ?? cut(SEASON_EPISODE_WORDS) ?? cut(EPISODE_X_FORM)
  if (combo) {
    season = toInt(combo[1])
    episode = toInt(combo[2])
  } else {
    const seasonOnly = cut(SEASON_ONLY)
    if (seasonOnly) season = toInt(seasonOnly[1])
    const episodeOnly = cut(EPISODE_ONLY)
    if (episodeOnly) episode = toInt(episodeOnly[1])
  }

  if (cut(MOVIE_WORD)) mediaType = 'movie'
  else if (cut(TV_WORD)) mediaType = 'tv'

  // A year is only a year when something else is left to search for. That keeps
  // "1923" and "2012" — both real titles — searching for the title itself.
  let year: string | undefined
  const yearMatch = cut(YEAR)
  if (yearMatch) year = yearMatch[1]

  const title = tidy(rest)
  if (!title) {
    // The query was nothing but structure ("season 2", "2023") — searching the
    // stripped remainder would return nothing, so keep what the user typed.
    return {
      raw: trimmed,
      title: trimmed,
      confidence: 0.3,
      applied: false,
    }
  }

  const features = [year, season, episode, mediaType].filter((f) => f != null).length
  if (features === 0) {
    return { raw: trimmed, title: tidy(trimmed), confidence: 1, applied: false }
  }

  return {
    raw: trimmed,
    title,
    year,
    season,
    episode,
    mediaType,
    confidence: Math.min(0.95, 0.7 + features * 0.06),
    applied: true,
  }
}

// ── Public entry point ──

/**
 * Resolves a free-text query into search terms. Never throws: any model failure
 * (missing module, download pending, timeout, malformed output) falls through to
 * the deterministic parse, and an empty parse falls through to the raw query.
 */
export async function parseTitleQuery(raw: string): Promise<ParsedQuery> {
  const key = raw.trim()
  if (!key) {
    return { raw: '', title: '', confidence: 0, applied: false }
  }

  const cached = cache.get(key)
  if (cached) return cached

  let parsed: ParsedQuery | null = null
  if (modelParser) {
    try {
      parsed = await Promise.race([
        modelParser(key),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), MODEL_TIMEOUT_MS)),
      ])
    } catch {
      parsed = null
    }
  }

  // A model result is only trusted when it actually understood the query and
  // left a title behind; anything else means "use the deterministic path".
  const result =
    parsed && parsed.applied && parsed.title ? parsed : parseDeterministically(key)

  if (cache.size >= CACHE_LIMIT) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
  cache.set(key, result)

  return result
}
