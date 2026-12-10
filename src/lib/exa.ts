import Constants from 'expo-constants'
import Exa from 'exa-js'

// Exa web search. Key resolution mirrors tmdb.ts: app.config.ts bridges
// process.env.EXA_API_KEY into extra so the app can read it at runtime, and
// process.env stays as a fallback for Node-side scripts.
//
// NOTE: anything in `extra` ships inside the app bundle, so this key is
// readable on the device. If the key ever needs to stay private, move the
// call behind a server (e.g. a Supabase Edge Function) and keep this module
// as the client for that endpoint.
const EXA_API_KEY =
  (Constants.expoConfig?.extra?.exaApiKey as string | undefined) ??
  process.env.EXA_API_KEY ??
  ''

let client: Exa | null = null

function getClient(): Exa {
  if (!EXA_API_KEY) {
    throw new Error(
      'Missing EXA_API_KEY — set it in .env (see .env.example) and restart the dev server'
    )
  }
  if (!client) client = new Exa(EXA_API_KEY)
  return client
}

export interface WebSearchResult {
  title: string
  url: string
  publishedDate: string | null
  /** Query-relevant excerpts from the page (Exa "highlights"). */
  highlights: string[]
}

export interface WebSearchOptions {
  numResults?: number
  includeDomains?: string[]
}

/**
 * Search the web with Exa and return pages plus the highlights relevant to the
 * query. Highlights keep the payload small enough for an on-device model or a
 * prompt, instead of pulling full page text for every result.
 */
export async function searchWeb(
  query: string,
  { numResults = 5, includeDomains }: WebSearchOptions = {}
): Promise<WebSearchResult[]> {
  const trimmed = query.trim()
  if (!trimmed) return []

  const response = await getClient().search(trimmed, {
    type: 'auto',
    numResults,
    ...(includeDomains?.length ? { includeDomains } : {}),
    contents: { highlights: true },
  })

  return (response.results ?? []).map((result) => ({
    title: result.title ?? result.url,
    url: result.url,
    publishedDate: result.publishedDate ?? null,
    highlights: result.highlights ?? [],
  }))
}

/** One-line text form of a result, handy for prompting a model or logging. */
export function formatWebSearchResult(result: WebSearchResult): string {
  const source = result.publishedDate ? `${result.url} (${result.publishedDate.slice(0, 10)})` : result.url
  const evidence = result.highlights.length ? ` — ${result.highlights.join(' … ')}` : ''
  return `${result.title} — ${source}${evidence}`
}
