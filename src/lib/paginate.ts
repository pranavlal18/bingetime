// ─── PostgREST pagination ───
//
// Supabase caps EVERY REST response at `db-max-rows` (project default: 1000)
// and returns the truncated set with no error. A query without `.range()` is
// therefore silently limited to the first 1000 rows — a 1043-title watchlist
// renders 1000 and looks healthy (chips even summed to exactly 1000).
//
// Paginate every unbounded "read my whole library" query with fetchAllPages.
//
// Two rules for callers:
//  1. Always chain a deterministic `.order('unique_column')`. Offset paging
//     without a stable sort lets rows repeat or vanish between pages.
//  2. PAGE_SIZE must stay <= the project's Max Rows (Supabase dashboard →
//     Project Settings → API, default 1000): a page shorter than PAGE_SIZE is
//     treated as the final page.

export const PAGE_SIZE = 1000

interface PageError {
  message: string
  code?: string
}

interface PageResult<T> {
  data: T[] | null
  error: PageError | null
}

/**
 * Run `page(from, to)` — a PostgREST builder ending in `.range(from, to)` —
 * until the server stops returning a full page.
 *
 * Throws on query error, preserving PostgREST's `code` so callers can keep
 * their "column not added yet" fallbacks working (`err.code === '42703'`).
 */
export async function fetchAllPages<T>(
  page: (from: number, to: number) => PromiseLike<PageResult<T>>,
  label = 'query'
): Promise<T[]> {
  const rows: T[] = []
  let from = 0

  for (;;) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1)

    if (error) {
      const err = new Error(error.message || `${label} failed`) as Error & { code?: string }
      err.code = error.code
      throw err
    }

    if (!data || data.length === 0) break

    for (const row of data) rows.push(row)
    // Advance by what actually arrived, not by PAGE_SIZE, so a server cap
    // below PAGE_SIZE can never make us skip a block of rows.
    from += data.length
    if (data.length < PAGE_SIZE) break
  }

  return rows
}
