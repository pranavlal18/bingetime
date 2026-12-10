-- ─── 00017: Watch Night Overlap, Spoiler-Safe Episode Notes, Friend Feed, Leaderboard & Wrapped Blend ───

-- ── 1. Spoiler-Gated Episode Notes ──
CREATE TABLE IF NOT EXISTS public.episode_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  tmdb_id INTEGER NOT NULL,
  season_number INTEGER NOT NULL,
  episode_number INTEGER NOT NULL,
  note TEXT NOT NULL CHECK (char_length(trim(note)) BETWEEN 1 AND 280),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, tmdb_id, season_number, episode_number)
);

CREATE INDEX IF NOT EXISTS idx_episode_notes_lookup
  ON public.episode_notes (tmdb_id, season_number, episode_number);

DROP TRIGGER IF EXISTS update_episode_notes_updated_at ON public.episode_notes;
CREATE TRIGGER update_episode_notes_updated_at
  BEFORE UPDATE ON public.episode_notes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.episode_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS episode_notes_select_own ON public.episode_notes;
CREATE POLICY episode_notes_select_own ON public.episode_notes
  FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS episode_notes_insert_own ON public.episode_notes;
CREATE POLICY episode_notes_insert_own ON public.episode_notes
  FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS episode_notes_update_own ON public.episode_notes;
CREATE POLICY episode_notes_update_own ON public.episode_notes
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS episode_notes_delete_own ON public.episode_notes;
CREATE POLICY episode_notes_delete_own ON public.episode_notes
  FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.episode_notes TO authenticated;

-- Server-side spoiler-gated friend notes RPC
CREATE OR REPLACE FUNCTION public.get_episode_friend_notes(
  p_tmdb_id INTEGER,
  p_season INTEGER,
  p_episode INTEGER
)
RETURNS TABLE (
  note_id UUID,
  user_id UUID,
  username TEXT,
  display_name TEXT,
  spoiler_locked BOOLEAN,
  note TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_caller_watched BOOLEAN := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.user_episodes ue
    JOIN public.shows s ON s.id = ue.show_id
    WHERE ue.user_id = v_uid
      AND s.tmdb_id = p_tmdb_id
      AND ue.season_number = p_season
      AND ue.episode_number = p_episode
      AND ue.watched = true
  ) INTO v_caller_watched;

  RETURN QUERY
  WITH my_friends AS (
    SELECT
      CASE WHEN f.requester_id = v_uid THEN f.addressee_id ELSE f.requester_id END AS fid
    FROM public.friendships f
    WHERE f.status = 'accepted'
      AND (f.requester_id = v_uid OR f.addressee_id = v_uid)
  )
  SELECT
    en.id AS note_id,
    up.id AS user_id,
    up.username,
    up.display_name,
    (NOT v_caller_watched) AS spoiler_locked,
    CASE WHEN v_caller_watched THEN en.note ELSE NULL END AS note,
    en.created_at
  FROM public.episode_notes en
  JOIN my_friends mf ON mf.fid = en.user_id
  JOIN public.user_profiles up ON up.id = en.user_id AND up.share_activity = true
  WHERE en.tmdb_id = p_tmdb_id
    AND en.season_number = p_season
    AND en.episode_number = p_episode
  ORDER BY en.created_at DESC;
END;
$$;

-- ── 2. Watch Night: Group Watchlist Overlap (1-4 friends + you) ──
CREATE OR REPLACE FUNCTION public.get_group_watchlist_overlap(p_friend_ids UUID[])
RETURNS TABLE (
  media_type TEXT,
  tmdb_id INTEGER,
  title TEXT,
  poster_path TEXT,
  genres TEXT[],
  runtime_minutes INTEGER,
  match_count BIGINT,
  matched_usernames TEXT[]
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_group UUID[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Filter strictly to accepted friends with share_activity = true, plus caller
  SELECT array_agg(DISTINCT id) INTO v_group
  FROM (
    SELECT v_uid AS id
    UNION ALL
    SELECT up.id
    FROM unnest(COALESCE(p_friend_ids, '{}')) AS fid
    JOIN public.user_profiles up ON up.id = fid AND up.share_activity = true
    WHERE public.are_friends(v_uid, fid)
  ) sub;

  IF array_length(v_group, 1) IS NULL OR array_length(v_group, 1) < 2 THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH movie_hits AS (
    SELECT
      'movie'::text AS media_type,
      m.tmdb_id,
      m.title,
      m.poster_path,
      m.genres,
      CASE WHEN m.runtime IS NOT NULL THEN round(m.runtime / 60.0)::int ELSE NULL END AS runtime_minutes,
      count(DISTINCT um.user_id) AS match_count,
      array_agg(DISTINCT up.username ORDER BY up.username) AS matched_usernames,
      bool_or(COALESCE(um.watched, false)) AS anyone_watched
    FROM public.user_movies um
    JOIN public.movies m ON m.id = um.movie_id
    JOIN public.user_profiles up ON up.id = um.user_id
    WHERE um.user_id = ANY(v_group)
      AND m.tmdb_id IS NOT NULL
      AND (um.is_watchlist = true OR COALESCE(um.watched, false) = true)
    GROUP BY m.tmdb_id, m.title, m.poster_path, m.genres, m.runtime
    HAVING bool_or(COALESCE(um.watched, false)) = false
       AND count(DISTINCT um.user_id) >= 2
  ),
  show_hits AS (
    SELECT
      'show'::text AS media_type,
      s.tmdb_id,
      s.name AS title,
      s.poster_path,
      s.genres,
      CASE WHEN s.average_runtime IS NOT NULL THEN round(s.average_runtime / 60.0)::int ELSE NULL END AS runtime_minutes,
      count(DISTINCT us.user_id) AS match_count,
      array_agg(DISTINCT up.username ORDER BY up.username) AS matched_usernames
    FROM public.user_shows us
    JOIN public.shows s ON s.id = us.show_id
    JOIN public.user_profiles up ON up.id = us.user_id
    WHERE us.user_id = ANY(v_group)
      AND s.tmdb_id IS NOT NULL
      AND us.is_watchlist = true
    GROUP BY s.tmdb_id, s.name, s.poster_path, s.genres, s.average_runtime
    HAVING count(DISTINCT us.user_id) >= 2
  )
  SELECT mh.media_type, mh.tmdb_id, mh.title, mh.poster_path, mh.genres, mh.runtime_minutes, mh.match_count, mh.matched_usernames
  FROM movie_hits mh
  UNION ALL
  SELECT sh.media_type, sh.tmdb_id, sh.title, sh.poster_path, sh.genres, sh.runtime_minutes, sh.match_count, sh.matched_usernames
  FROM show_hits sh
  ORDER BY match_count DESC, title ASC
  LIMIT 30;
END;
$$;

-- ── 3. Discover "From Friends" Activity Feed & Card Counts ──
CREATE OR REPLACE FUNCTION public.get_friends_social_feed()
RETURNS TABLE (
  event_type TEXT,
  friend_id UUID,
  username TEXT,
  display_name TEXT,
  media_type TEXT,
  tmdb_id INTEGER,
  title TEXT,
  poster_path TEXT,
  event_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH my_friends AS (
    SELECT
      CASE WHEN f.requester_id = auth.uid() THEN f.addressee_id ELSE f.requester_id END AS fid
    FROM public.friendships f
    WHERE f.status = 'accepted'
      AND (f.requester_id = auth.uid() OR f.addressee_id = auth.uid())
  ),
  fav_shows AS (
    SELECT
      'favorited'::text AS event_type,
      up.id AS friend_id,
      up.username,
      up.display_name,
      'show'::text AS media_type,
      s.tmdb_id,
      s.name AS title,
      s.poster_path,
      COALESCE(us.favorited_at, us.updated_at, us.created_at) AS event_at
    FROM my_friends mf
    JOIN public.user_profiles up ON up.id = mf.fid AND up.share_activity = true
    JOIN public.user_shows us ON us.user_id = up.id AND us.is_favorited = true
    JOIN public.shows s ON s.id = us.show_id AND s.tmdb_id IS NOT NULL
  ),
  fav_movies AS (
    SELECT
      'favorited'::text AS event_type,
      up.id AS friend_id,
      up.username,
      up.display_name,
      'movie'::text AS media_type,
      m.tmdb_id,
      m.title,
      m.poster_path,
      COALESCE(um.watched_at, um.updated_at) AS event_at
    FROM my_friends mf
    JOIN public.user_profiles up ON up.id = mf.fid AND up.share_activity = true
    JOIN public.user_movies um ON um.user_id = up.id AND um.is_favorited = true
    JOIN public.movies m ON m.id = um.movie_id AND m.tmdb_id IS NOT NULL
  ),
  combined AS (
    SELECT * FROM fav_shows
    UNION ALL
    SELECT * FROM fav_movies
  )
  SELECT * FROM combined
  WHERE event_at IS NOT NULL
  ORDER BY event_at DESC
  LIMIT 18;
$$;

CREATE OR REPLACE FUNCTION public.get_friends_title_counts()
RETURNS TABLE (
  media_type TEXT,
  tmdb_id INTEGER,
  friend_count INTEGER
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH my_friends AS (
    SELECT
      CASE WHEN f.requester_id = auth.uid() THEN f.addressee_id ELSE f.requester_id END AS fid
    FROM public.friendships f
    WHERE f.status = 'accepted'
      AND (f.requester_id = auth.uid() OR f.addressee_id = auth.uid())
  )
  SELECT 'show'::text AS media_type, s.tmdb_id, count(DISTINCT us.user_id)::int AS friend_count
  FROM my_friends mf
  JOIN public.user_profiles up ON up.id = mf.fid AND up.share_activity = true
  JOIN public.user_shows us ON us.user_id = up.id
  JOIN public.shows s ON s.id = us.show_id AND s.tmdb_id IS NOT NULL
  GROUP BY s.tmdb_id
  UNION ALL
  SELECT 'movie'::text AS media_type, m.tmdb_id, count(DISTINCT um.user_id)::int AS friend_count
  FROM my_friends mf
  JOIN public.user_profiles up ON up.id = mf.fid AND up.share_activity = true
  JOIN public.user_movies um ON um.user_id = up.id
  JOIN public.movies m ON m.id = um.movie_id AND m.tmdb_id IS NOT NULL
  GROUP BY m.tmdb_id;
$$;

-- ── 4. Friends Leaderboard (Stats) ──
CREATE OR REPLACE FUNCTION public.get_friend_leaderboard(p_days INTEGER DEFAULT 30)
RETURNS TABLE (
  user_id UUID,
  username TEXT,
  display_name TEXT,
  is_me BOOLEAN,
  hours NUMERIC,
  episodes BIGINT,
  movies BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH group_users AS (
    SELECT up.id, up.username, up.display_name, true AS is_me
    FROM public.user_profiles up
    WHERE up.id = auth.uid()
    UNION ALL
    SELECT up.id, up.username, up.display_name, false AS is_me
    FROM public.friendships f
    JOIN public.user_profiles up
      ON up.id = CASE WHEN f.requester_id = auth.uid() THEN f.addressee_id ELSE f.requester_id END
    WHERE f.status = 'accepted'
      AND (f.requester_id = auth.uid() OR f.addressee_id = auth.uid())
      AND up.share_activity = true
  ),
  ep_agg AS (
    SELECT
      ue.user_id,
      count(*) AS episodes,
      COALESCE(sum(COALESCE(s.average_runtime, 2520)), 0) AS secs
    FROM public.user_episodes ue
    JOIN public.shows s ON s.id = ue.show_id
    WHERE ue.user_id IN (SELECT id FROM group_users)
      AND ue.watched = true
      AND ue.watched_at >= now() - make_interval(days => GREATEST(1, p_days))
    GROUP BY ue.user_id
  ),
  mov_agg AS (
    SELECT
      um.user_id,
      count(*) AS movies,
      COALESCE(sum(COALESCE(m.runtime, 7200)), 0) AS secs
    FROM public.user_movies um
    JOIN public.movies m ON m.id = um.movie_id
    WHERE um.user_id IN (SELECT id FROM group_users)
      AND um.watched = true
      AND um.watched_at >= now() - make_interval(days => GREATEST(1, p_days))
    GROUP BY um.user_id
  )
  SELECT
    gu.id AS user_id,
    gu.username,
    gu.display_name,
    gu.is_me,
    round(((COALESCE(ea.secs, 0) + COALESCE(ma.secs, 0)) / 3600.0)::numeric, 1) AS hours,
    COALESCE(ea.episodes, 0) AS episodes,
    COALESCE(ma.movies, 0) AS movies
  FROM group_users gu
  LEFT JOIN ep_agg ea ON ea.user_id = gu.id
  LEFT JOIN mov_agg ma ON ma.user_id = gu.id
  ORDER BY hours DESC, episodes DESC, gu.username ASC;
$$;

-- ── 5. BingeTime Wrapped Blend Comparison ──
CREATE OR REPLACE FUNCTION public.get_friend_wrapped_compare(p_friend_id UUID, p_year INTEGER)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_friend public.user_profiles%ROWTYPE;
  v_my_stats JSONB;
  v_fr_stats JSONB;
  v_shared_shows JSONB := '[]'::jsonb;
  v_shared_genres JSONB := '[]'::jsonb;
  v_taste JSONB;
  v_taste_pct INT := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF p_year < 1970 OR p_year > 2100 THEN
    RETURN jsonb_build_object('allowed', false);
  END IF;

  IF NOT public.are_friends(v_uid, p_friend_id) THEN
    RETURN jsonb_build_object('allowed', false);
  END IF;

  SELECT * INTO v_friend FROM public.user_profiles WHERE id = p_friend_id;
  IF NOT FOUND OR NOT v_friend.share_activity THEN
    RETURN jsonb_build_object('allowed', false);
  END IF;

  WITH bounds AS (
    SELECT
      make_date(p_year, 1, 1)::timestamptz AS y_start,
      make_date(p_year + 1, 1, 1)::timestamptz AS y_end
  ),
  me_eps AS (
    SELECT ue.show_id, s.tmdb_id, s.name, s.poster_path, s.genres, COALESCE(s.average_runtime, 2520)::bigint AS secs
    FROM public.user_episodes ue
    JOIN public.shows s ON s.id = ue.show_id
    CROSS JOIN bounds b
    WHERE ue.user_id = v_uid AND ue.watched = true AND ue.watched_at >= b.y_start AND ue.watched_at < b.y_end
  ),
  me_mov AS (
    SELECT um.movie_id, m.genres, COALESCE(m.runtime, 7200)::bigint AS secs
    FROM public.user_movies um
    JOIN public.movies m ON m.id = um.movie_id
    CROSS JOIN bounds b
    WHERE um.user_id = v_uid AND um.watched = true AND um.watched_at >= b.y_start AND um.watched_at < b.y_end
  ),
  fr_eps AS (
    SELECT ue.show_id, s.tmdb_id, s.name, s.poster_path, s.genres, COALESCE(s.average_runtime, 2520)::bigint AS secs
    FROM public.user_episodes ue
    JOIN public.shows s ON s.id = ue.show_id
    CROSS JOIN bounds b
    WHERE ue.user_id = p_friend_id AND ue.watched = true AND ue.watched_at >= b.y_start AND ue.watched_at < b.y_end
  ),
  fr_mov AS (
    SELECT um.movie_id, m.genres, COALESCE(m.runtime, 7200)::bigint AS secs
    FROM public.user_movies um
    JOIN public.movies m ON m.id = um.movie_id
    CROSS JOIN bounds b
    WHERE um.user_id = p_friend_id AND um.watched = true AND um.watched_at >= b.y_start AND um.watched_at < b.y_end
  ),
  me_g AS (
    SELECT g, sum(secs) AS s FROM (
      SELECT unnest(genres) AS g, secs FROM me_eps
      UNION ALL
      SELECT unnest(genres) AS g, secs FROM me_mov
    ) t GROUP BY g ORDER BY s DESC
  ),
  fr_g AS (
    SELECT g, sum(secs) AS s FROM (
      SELECT unnest(genres) AS g, secs FROM fr_eps
      UNION ALL
      SELECT unnest(genres) AS g, secs FROM fr_mov
    ) t GROUP BY g ORDER BY s DESC
  )
  SELECT
    jsonb_build_object(
      'hours', round((COALESCE((SELECT sum(secs) FROM me_eps), 0) + COALESCE((SELECT sum(secs) FROM me_mov), 0)) / 3600.0)::int,
      'episodes', (SELECT count(*) FROM me_eps),
      'movies', (SELECT count(*) FROM me_mov),
      'top_genre', (SELECT g FROM me_g LIMIT 1),
      'top_show', (SELECT name FROM me_eps GROUP BY show_id, name ORDER BY sum(secs) DESC LIMIT 1)
    ),
    jsonb_build_object(
      'username', v_friend.username,
      'display_name', v_friend.display_name,
      'hours', round((COALESCE((SELECT sum(secs) FROM fr_eps), 0) + COALESCE((SELECT sum(secs) FROM fr_mov), 0)) / 3600.0)::int,
      'episodes', (SELECT count(*) FROM fr_eps),
      'movies', (SELECT count(*) FROM fr_mov),
      'top_genre', (SELECT g FROM fr_g LIMIT 1),
      'top_show', (SELECT name FROM fr_eps GROUP BY show_id, name ORDER BY sum(secs) DESC LIMIT 1)
    )
  INTO v_my_stats, v_fr_stats;

  -- Shared shows watched in p_year
  WITH bounds AS (
    SELECT
      make_date(p_year, 1, 1)::timestamptz AS y_start,
      make_date(p_year + 1, 1, 1)::timestamptz AS y_end
  ),
  my_s AS (
    SELECT DISTINCT ue.show_id
    FROM public.user_episodes ue CROSS JOIN bounds b
    WHERE ue.user_id = v_uid AND ue.watched = true AND ue.watched_at >= b.y_start AND ue.watched_at < b.y_end
  ),
  fr_s AS (
    SELECT DISTINCT ue.show_id
    FROM public.user_episodes ue CROSS JOIN bounds b
    WHERE ue.user_id = p_friend_id AND ue.watched = true AND ue.watched_at >= b.y_start AND ue.watched_at < b.y_end
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(sub)), '[]'::jsonb)
  INTO v_shared_shows
  FROM (
    SELECT s.id, s.tmdb_id, s.name, s.poster_path
    FROM my_s JOIN fr_s USING (show_id) JOIN public.shows s ON s.id = show_id
    LIMIT 6
  ) sub;

  -- Overall taste match from taste summary (single invocation)
  v_taste := public.get_friend_taste_summary(p_friend_id);
  v_taste_pct := COALESCE((v_taste->>'taste_match_pct')::int, 0);
  v_shared_genres := COALESCE(v_taste->'shared_genres', '[]'::jsonb);

  RETURN jsonb_build_object(
    'allowed', true,
    'year', p_year,
    'taste_match_pct', COALESCE(v_taste_pct, 0),
    'shared_genres', v_shared_genres,
    'shared_shows', v_shared_shows,
    'me', v_my_stats,
    'friend', v_fr_stats
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_episode_friend_notes(INTEGER, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_group_watchlist_overlap(UUID[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_friends_social_feed() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_friends_title_counts() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_friend_leaderboard(INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_friend_wrapped_compare(UUID, INTEGER) TO authenticated;
