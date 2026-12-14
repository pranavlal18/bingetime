-- ─── 00031: Stopped shows ───
-- A user can stop watching a show without losing progress. Stopping sets
-- is_watchlist = false (so every existing library read drops it) and stamps
-- stopped_at; resuming restores both. Watch history, favorites, stats and
-- last_watched_episode_data are untouched.

ALTER TABLE public.user_shows
  ADD COLUMN IF NOT EXISTS stopped_at TIMESTAMPTZ;

-- All Shows reads only stopped rows, newest first.
CREATE INDEX IF NOT EXISTS idx_user_shows_stopped
  ON public.user_shows (user_id, stopped_at DESC)
  WHERE stopped_at IS NOT NULL;
