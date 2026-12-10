-- ─── 00023: Taste Match Accuracy (Genre + Title Overlap + Watchlist Movies) ───
-- Fixes 0% Taste Match in Friend Profile & Compare Wrapped when:
-- 1. Shows/movies added from Discover had NULL genres in Postgres, or
-- 2. Friends share watchlisted movies (not only watched = true) or shared shows.

CREATE OR REPLACE FUNCTION public.get_friend_taste_summary(p_friend_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_share BOOLEAN;
  v_taste_pct INT := 0;
  v_genre_pct NUMERIC;
  v_title_pct NUMERIC := 0;
  v_shared_genres JSONB := '[]'::jsonb;
  v_shared_favorites JSONB := '[]'::jsonb;
  v_common_watchlist JSONB := '[]'::jsonb;
  v_friend_stats JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT public.are_friends(v_uid, p_friend_id) THEN
    RETURN jsonb_build_object('is_friend', false, 'share_activity', false);
  END IF;

  SELECT share_activity INTO v_share
  FROM public.user_profiles WHERE id = p_friend_id;

  IF COALESCE(v_share, false) = false THEN
    RETURN jsonb_build_object('is_friend', true, 'share_activity', false);
  END IF;

  -- Basic counts + hours for friend
  SELECT jsonb_build_object(
    'total_shows', (SELECT count(*) FROM public.user_shows us WHERE us.user_id = p_friend_id),
    'total_movies', (SELECT count(*) FROM public.user_movies um WHERE um.user_id = p_friend_id AND um.watched = true),
    'total_episodes', COALESCE((SELECT sum(us.episodes_seen) FROM public.user_shows us WHERE us.user_id = p_friend_id), 0),
    'total_hours', round((
      COALESCE((
        SELECT sum(COALESCE(s.average_runtime, 2520) * COALESCE(us.episodes_seen, 0))
        FROM public.user_shows us JOIN public.shows s ON s.id = us.show_id
        WHERE us.user_id = p_friend_id
      ), 0)
      + COALESCE((
        SELECT sum(COALESCE(m.runtime, 7200))
        FROM public.user_movies um JOIN public.movies m ON m.id = um.movie_id
        WHERE um.user_id = p_friend_id AND um.watched = true
      ), 0)
    ) / 3600.0)::int
  ) INTO v_friend_stats;

  -- Genre overlap across shows + watchlisted/watched movies
  WITH my_genres AS (
    SELECT unnest(COALESCE(s.genres, '{}'::text[])) AS g
    FROM public.user_shows us JOIN public.shows s ON s.id = us.show_id
    WHERE us.user_id = v_uid AND (us.is_watchlist = true OR COALESCE(us.episodes_seen, 0) > 0)
    UNION
    SELECT unnest(COALESCE(m.genres, '{}'::text[])) AS g
    FROM public.user_movies um JOIN public.movies m ON m.id = um.movie_id
    WHERE um.user_id = v_uid AND (um.is_watchlist = true OR COALESCE(um.watched, false) = true)
  ),
  fr_genres AS (
    SELECT unnest(COALESCE(s.genres, '{}'::text[])) AS g
    FROM public.user_shows us JOIN public.shows s ON s.id = us.show_id
    WHERE us.user_id = p_friend_id AND (us.is_watchlist = true OR COALESCE(us.episodes_seen, 0) > 0)
    UNION
    SELECT unnest(COALESCE(m.genres, '{}'::text[])) AS g
    FROM public.user_movies um JOIN public.movies m ON m.id = um.movie_id
    WHERE um.user_id = p_friend_id AND (um.is_watchlist = true OR COALESCE(um.watched, false) = true)
  ),
  common_g AS (
    SELECT mg.g FROM my_genres mg INNER JOIN fr_genres fg ON mg.g = fg.g
  ),
  union_g AS (
    SELECT g FROM my_genres UNION SELECT g FROM fr_genres
  )
  SELECT
    CASE WHEN (SELECT count(*) FROM union_g) = 0 THEN NULL
         ELSE 100.0 * (SELECT count(*) FROM common_g) / (SELECT count(*) FROM union_g)
    END,
    COALESCE((SELECT jsonb_agg(g) FROM (SELECT g FROM common_g LIMIT 5) sub), '[]'::jsonb)
  INTO v_genre_pct, v_shared_genres;

  -- Direct title overlap across shows + movies (covers legacy rows with NULL genres)
  WITH my_titles AS (
    SELECT 'show:' || us.show_id::text AS k
    FROM public.user_shows us
    WHERE us.user_id = v_uid AND (us.is_watchlist = true OR COALESCE(us.episodes_seen, 0) > 0)
    UNION
    SELECT 'movie:' || um.movie_id::text AS k
    FROM public.user_movies um
    WHERE um.user_id = v_uid AND (um.is_watchlist = true OR COALESCE(um.watched, false) = true)
  ),
  fr_titles AS (
    SELECT 'show:' || us.show_id::text AS k
    FROM public.user_shows us
    WHERE us.user_id = p_friend_id AND (us.is_watchlist = true OR COALESCE(us.episodes_seen, 0) > 0)
    UNION
    SELECT 'movie:' || um.movie_id::text AS k
    FROM public.user_movies um
    WHERE um.user_id = p_friend_id AND (um.is_watchlist = true OR COALESCE(um.watched, false) = true)
  ),
  common_t AS (
    SELECT mt.k FROM my_titles mt INNER JOIN fr_titles ft ON mt.k = ft.k
  ),
  union_t AS (
    SELECT k FROM my_titles UNION SELECT k FROM fr_titles
  )
  SELECT
    CASE WHEN (SELECT count(*) FROM union_t) = 0 THEN 0
         ELSE 100.0 * (SELECT count(*) FROM common_t) / (SELECT count(*) FROM union_t)
    END
  INTO v_title_pct;

  IF v_genre_pct IS NOT NULL THEN
    v_taste_pct := least(99, round(0.65 * v_genre_pct + 0.35 * v_title_pct)::int);
  ELSE
    v_taste_pct := least(99, round(v_title_pct)::int);
  END IF;

  -- Shared favorites (shows & movies both favorited)
  WITH fav_overlap AS (
    SELECT 'show'::text AS media_type, s.id, s.tmdb_id, s.name AS title, s.poster_path
    FROM public.user_shows a
    JOIN public.user_shows b ON b.show_id = a.show_id
    JOIN public.shows s ON s.id = a.show_id
    WHERE a.user_id = v_uid AND b.user_id = p_friend_id AND a.is_favorited = true AND b.is_favorited = true
    UNION ALL
    SELECT 'movie'::text AS media_type, m.id, m.tmdb_id, m.title, m.poster_path
    FROM public.user_movies a
    JOIN public.user_movies b ON b.movie_id = a.movie_id
    JOIN public.movies m ON m.id = a.movie_id
    WHERE a.user_id = v_uid AND b.user_id = p_friend_id AND a.is_favorited = true AND b.is_favorited = true
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(fo)), '[]'::jsonb)
  INTO v_shared_favorites
  FROM (SELECT * FROM fav_overlap LIMIT 12) fo;

  -- Watchlist overlap ("What should we watch together?")
  WITH wl_overlap AS (
    SELECT 'movie'::text AS media_type, m.id, m.tmdb_id, m.title, m.poster_path
    FROM public.user_movies a
    JOIN public.user_movies b ON b.movie_id = a.movie_id
    JOIN public.movies m ON m.id = a.movie_id
    WHERE a.user_id = v_uid AND b.user_id = p_friend_id
      AND a.is_watchlist = true AND b.is_watchlist = true
      AND COALESCE(a.watched, false) = false AND COALESCE(b.watched, false) = false
    UNION ALL
    SELECT 'show'::text AS media_type, s.id, s.tmdb_id, s.name AS title, s.poster_path
    FROM public.user_shows a
    JOIN public.user_shows b ON b.show_id = a.show_id
    JOIN public.shows s ON s.id = a.show_id
    WHERE a.user_id = v_uid AND b.user_id = p_friend_id
      AND a.is_watchlist = true AND b.is_watchlist = true
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(wo)), '[]'::jsonb)
  INTO v_common_watchlist
  FROM (SELECT * FROM wl_overlap LIMIT 20) wo;

  RETURN jsonb_build_object(
    'is_friend', true,
    'share_activity', true,
    'taste_match_pct', v_taste_pct,
    'shared_genres', v_shared_genres,
    'stats', v_friend_stats,
    'shared_favorites', v_shared_favorites,
    'common_watchlist', v_common_watchlist
  );
END;
$$;
