-- ─── 00015: Wrapped yearly stats RPC ───
--
-- One round trip for a user's whole Wrapped year (story deck + detail page):
-- totals, monthly buckets, per-kind stats, top shows, top genres (weighted
-- by seconds), and persona signals — instead of downloading every watched
-- episode/movie row to the phone (same rationale as 00014).
--
-- SECURITY INVOKER: runs with the caller's RLS, so a user can only ever
-- aggregate their own rows. p_user_id must match auth.uid() or the result
-- is a zeroed year object. The auth.uid() IS NULL arm exists only so the
-- function can be exercised from the SQL Editor (postgres role, no JWT);
-- in the app an authenticated JWT is always present.
--
-- Runtime parity with the Stats screen is mandatory (src/lib/queries/stats.ts):
-- episodes COALESCE(average_runtime, 2520), movies COALESCE(runtime, 7200).

CREATE INDEX IF NOT EXISTS idx_user_movies_watched
  ON user_movies (user_id, watched_at DESC) WHERE watched = true;

CREATE OR REPLACE FUNCTION get_wrapped_stats(p_user_id uuid, p_year int)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
WITH guard AS (
  SELECT (auth.uid() IS NULL OR p_user_id = auth.uid()) AS ok
),
eps AS (
  SELECT
    ue.show_id,
    ue.watched_at,
    COALESCE(s.average_runtime, 2520)::bigint AS secs,
    s.genres,
    s.name AS title,
    s.poster_path,
    'episode'::text AS kind
  FROM user_episodes ue
  JOIN shows s ON s.id = ue.show_id
  CROSS JOIN guard
  WHERE guard.ok
    AND ue.user_id = p_user_id
    AND ue.watched = true
    AND ue.watched_at IS NOT NULL
    AND ue.watched_at >= make_date(p_year, 1, 1)::timestamptz
    AND ue.watched_at <  make_date(p_year + 1, 1, 1)::timestamptz
),
mov AS (
  SELECT
    um.movie_id AS show_id,
    um.watched_at,
    COALESCE(m.runtime, 7200)::bigint AS secs,
    m.genres,
    m.title AS title,
    m.poster_path,
    'movie'::text AS kind
  FROM user_movies um
  JOIN movies m ON m.id = um.movie_id
  CROSS JOIN guard
  WHERE guard.ok
    AND um.user_id = p_user_id
    AND um.watched = true
    AND um.watched_at IS NOT NULL
    AND um.watched_at >= make_date(p_year, 1, 1)::timestamptz
    AND um.watched_at <  make_date(p_year + 1, 1, 1)::timestamptz
),
allw AS (
  SELECT watched_at, secs, title, kind, genres FROM eps
  UNION ALL
  SELECT watched_at, secs, title, kind, genres FROM mov
),
totals AS (
  SELECT
    (SELECT count(*) FROM eps)                                   AS episode_count,
    (SELECT count(*) FROM mov)                                   AS movie_count,
    (SELECT count(DISTINCT show_id) FROM eps)                    AS show_count,
    COALESCE((SELECT sum(secs) FROM eps), 0)::bigint            AS series_seconds,
    COALESCE((SELECT sum(secs) FROM mov), 0)::bigint            AS movie_seconds,
    COALESCE((SELECT sum(secs) FROM allw), 0)::bigint           AS total_seconds,
    (SELECT count(DISTINCT watched_at::date) FROM allw)          AS active_days,
    CASE
      WHEN COALESCE((SELECT sum(secs) FROM allw), 0) = 0 THEN 0
      ELSE round(100.0 * COALESCE((SELECT sum(secs) FROM allw WHERE cardinality(genres) > 0), 0)
                   / (SELECT sum(secs) FROM allw))::int
    END                                                          AS genre_coverage_pct
),
series_agg AS (
  SELECT
    count(*)                                                      AS episode_count,
    count(DISTINCT show_id)                                       AS show_count,
    COALESCE((sum(secs) / NULLIF(count(*), 0))::bigint, 0)        AS avg_episode_seconds,
    count(DISTINCT watched_at::date)                              AS active_days
  FROM eps
),
movies_agg AS (
  SELECT
    count(*)                                                      AS film_count,
    COALESCE((sum(secs) / NULLIF(count(*), 0))::bigint, 0)        AS avg_runtime_seconds,
    count(DISTINCT watched_at::date)                              AS active_days
  FROM mov
),
monthly AS (
  SELECT
    gs.month,
    COALESCE(sum(a.secs), 0)::bigint                              AS seconds,
    count(*) FILTER (WHERE a.kind = 'episode')                    AS episode_count,
    count(*) FILTER (WHERE a.kind = 'movie')                      AS movie_count
  FROM generate_series(1, 12) AS gs(month)
  LEFT JOIN allw a ON extract(month FROM a.watched_at) = gs.month
  GROUP BY gs.month
),
top_shows AS (
  SELECT show_id, title AS name, poster_path,
         count(*) AS episodes, sum(secs)::bigint AS seconds
  FROM eps
  GROUP BY show_id, title, poster_path
  ORDER BY seconds DESC
  LIMIT 5
),
genre_secs AS (
  SELECT genre, sum(secs)::bigint AS seconds
  FROM (
    SELECT unnest(COALESCE(genres, '{}'::text[])) AS genre, secs FROM eps WHERE cardinality(genres) > 0
    UNION ALL
    SELECT unnest(COALESCE(genres, '{}'::text[])) AS genre, secs FROM mov WHERE cardinality(genres) > 0
  ) u
  GROUP BY genre
),
genres AS (
  SELECT g.genre, g.seconds,
         round(100.0 * g.seconds / NULLIF(t.total_seconds, 0), 1) AS pct
  FROM genre_secs g, totals t
  ORDER BY g.seconds DESC
  LIMIT 5
),
daily AS (
  SELECT watched_at::date AS day,
         sum(secs)::bigint AS seconds,
         count(*) FILTER (WHERE kind = 'episode') AS episode_count,
         count(*) FILTER (WHERE kind = 'movie')   AS movie_count
  FROM allw
  GROUP BY 1
),
streaks AS (
  SELECT grp, count(*) AS len
  FROM (
    SELECT day - (row_number() OVER (ORDER BY day))::int AS grp
    FROM daily
  ) islands
  GROUP BY grp
)
SELECT jsonb_build_object(
  'year', p_year,
  'totals', (SELECT jsonb_build_object(
    'episode_count', episode_count,
    'movie_count', movie_count,
    'show_count', show_count,
    'total_seconds', total_seconds,
    'series_seconds', series_seconds,
    'movie_seconds', movie_seconds,
    'active_days', active_days,
    'genre_coverage_pct', genre_coverage_pct
  ) FROM totals),
  'monthly', (SELECT jsonb_agg(jsonb_build_object(
    'month', month, 'seconds', seconds,
    'episode_count', episode_count, 'movie_count', movie_count
  ) ORDER BY month) FROM monthly),
  'series', (SELECT jsonb_build_object(
    'episode_count', episode_count,
    'show_count', show_count,
    'avg_episode_seconds', avg_episode_seconds,
    'active_days', active_days
  ) FROM series_agg),
  'movies', jsonb_build_object(
    'film_count', (SELECT film_count FROM movies_agg),
    'avg_runtime_seconds', (SELECT avg_runtime_seconds FROM movies_agg),
    'active_days', (SELECT active_days FROM movies_agg),
    'longest_film', (
      SELECT jsonb_build_object(
        'title', title, 'poster_path', poster_path,
        'runtime_seconds', secs, 'watched_at', watched_at
      ) FROM mov ORDER BY secs DESC LIMIT 1
    )
  ),
  'top_shows', COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'show_id', show_id, 'name', name, 'poster_path', poster_path,
      'episodes', episodes, 'seconds', seconds
    ) ORDER BY seconds DESC) FROM top_shows
  ), '[]'::jsonb),
  'genres', COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'genre', genre, 'seconds', seconds, 'pct', pct
    ) ORDER BY seconds DESC) FROM genres
  ), '[]'::jsonb),
  'persona_signals', jsonb_build_object(
    'biggest_day', (
      SELECT jsonb_build_object(
        'date', day, 'seconds', seconds,
        'episode_count', episode_count, 'movie_count', movie_count
      ) FROM daily ORDER BY seconds DESC LIMIT 1
    ),
    'busiest_month', (
      SELECT CASE WHEN (SELECT total_seconds FROM totals) = 0 THEN NULL
             ELSE (SELECT month FROM monthly ORDER BY seconds DESC, month ASC LIMIT 1) END
    ),
    'longest_streak_days', COALESCE((SELECT max(len) FROM streaks), 0),
    'weekend_pct', (
      SELECT CASE WHEN (SELECT total_seconds FROM totals) = 0 THEN NULL
             ELSE round(100.0 * COALESCE((SELECT sum(secs) FROM allw
                    WHERE extract(dow FROM watched_at) IN (0, 6)), 0)
                    / (SELECT total_seconds FROM totals))::int END
    ),
    'first_watch', (
      SELECT jsonb_build_object('date', watched_at::date, 'title', title)
      FROM allw ORDER BY watched_at ASC LIMIT 1
    ),
    'last_watch', (
      SELECT jsonb_build_object('date', watched_at::date, 'title', title)
      FROM allw ORDER BY watched_at DESC LIMIT 1
    ),
    'timestamps_distinct_ratio', COALESCE((
      SELECT count(DISTINCT date_trunc('minute', watched_at))::float / NULLIF(count(*), 0)
      FROM allw
    ), 0)
  )
);
$$;

GRANT EXECUTE ON FUNCTION get_wrapped_stats(uuid, int) TO authenticated;
