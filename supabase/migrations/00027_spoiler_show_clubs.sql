-- ─── 00027: Multi-Friend Spoiler-Safe Show Clubs ───

-- 1. Create a Show Club thread with selected accepted friends
CREATE OR REPLACE FUNCTION public.create_show_club(
  p_tmdb_id INTEGER,
  p_title TEXT,
  p_poster_path TEXT,
  p_club_name TEXT,
  p_member_ids UUID[] DEFAULT '{}'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_thread_id UUID;
  v_clean_name TEXT;
  v_mid UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  v_clean_name := left(trim(COALESCE(p_club_name, '')), 60);
  IF char_length(v_clean_name) = 0 THEN
    v_clean_name := left(trim(COALESCE(p_title, 'Show Club')), 60);
  END IF;

  INSERT INTO public.chat_threads (
    kind,
    title,
    tmdb_id,
    poster_path,
    created_by
  )
  VALUES (
    'club',
    v_clean_name,
    p_tmdb_id,
    p_poster_path,
    v_uid
  )
  RETURNING id INTO v_thread_id;

  INSERT INTO public.chat_members (thread_id, user_id, role)
  VALUES (v_thread_id, v_uid, 'owner')
  ON CONFLICT (thread_id, user_id) DO NOTHING;

  FOREACH v_mid IN ARRAY COALESCE(p_member_ids, '{}'::uuid[])
  LOOP
    IF v_mid IS NOT NULL AND v_mid <> v_uid AND public.are_friends(v_uid, v_mid) THEN
      INSERT INTO public.chat_members (thread_id, user_id, role)
      VALUES (v_thread_id, v_mid, 'member')
      ON CONFLICT (thread_id, user_id) DO NOTHING;
    END IF;
  END LOOP;

  RETURN v_thread_id;
END;
$$;

-- 2. Add a friend to an existing Show Club (owner only)
CREATE OR REPLACE FUNCTION public.add_show_club_member(
  p_thread_id UUID,
  p_user_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_owner UUID;
  v_kind TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT created_by, kind INTO v_owner, v_kind
  FROM public.chat_threads WHERE id = p_thread_id;

  IF v_kind <> 'club' OR v_owner <> v_uid THEN
    RAISE EXCEPTION 'Only the club creator can invite members';
  END IF;

  IF NOT public.are_friends(v_uid, p_user_id) THEN
    RAISE EXCEPTION 'You can only invite accepted friends';
  END IF;

  INSERT INTO public.chat_members (thread_id, user_id, role)
  VALUES (p_thread_id, p_user_id, 'member')
  ON CONFLICT (thread_id, user_id) DO NOTHING;
END;
$$;

-- 3. Fetch thread messages with server-side spoiler gating for episode-locked club messages
CREATE OR REPLACE FUNCTION public.get_thread_messages(
  p_thread_id UUID,
  p_before TIMESTAMPTZ DEFAULT NULL,
  p_limit INTEGER DEFAULT 40
)
RETURNS TABLE (
  id UUID,
  thread_id UUID,
  sender_id UUID,
  sender_username TEXT,
  sender_display_name TEXT,
  body TEXT,
  reply_to_id UUID,
  reply_sender_username TEXT,
  reply_body TEXT,
  reply_spoiler_locked BOOLEAN,
  is_spoiler BOOLEAN,
  spoiler_season INTEGER,
  spoiler_episode INTEGER,
  spoiler_locked BOOLEAN,
  media_type TEXT,
  tmdb_id INTEGER,
  season_number INTEGER,
  episode_number INTEGER,
  media_title TEXT,
  media_poster_path TEXT,
  reactions JSONB,
  edited_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_kind TEXT;
  v_club_tmdb INTEGER;
  v_safe_limit INTEGER := GREATEST(1, LEAST(COALESCE(p_limit, 40), 100));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT public.is_chat_member(p_thread_id, v_uid) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  SELECT ct.kind, ct.tmdb_id INTO v_kind, v_club_tmdb
  FROM public.chat_threads ct
  WHERE ct.id = p_thread_id;

  RETURN QUERY
  WITH my_watched AS (
    SELECT ue.season_number, ue.episode_number
    FROM public.user_episodes ue
    JOIN public.shows s ON s.id = ue.show_id
    WHERE v_kind = 'club'
      AND v_club_tmdb IS NOT NULL
      AND ue.user_id = v_uid
      AND ue.watched = true
      AND s.tmdb_id = v_club_tmdb
  ),
  raw_msgs AS (
    SELECT
      m.*,
      (
        m.spoiler_season IS NOT NULL
        AND m.spoiler_episode IS NOT NULL
        AND m.sender_id <> v_uid
        AND v_kind = 'club'
        AND NOT EXISTS (
          SELECT 1 FROM my_watched mw
          WHERE mw.season_number = m.spoiler_season
            AND mw.episode_number = m.spoiler_episode
        )
      ) AS is_ep_locked
    FROM public.chat_messages m
    WHERE m.thread_id = p_thread_id
      AND (p_before IS NULL OR m.created_at < p_before)
    ORDER BY m.created_at DESC
    LIMIT v_safe_limit
  )
  SELECT
    rm.id,
    rm.thread_id,
    rm.sender_id,
    up.username AS sender_username,
    up.display_name AS sender_display_name,
    CASE WHEN rm.is_ep_locked THEN '' ELSE rm.body END AS body,
    rm.reply_to_id,
    rup.username AS reply_sender_username,
    CASE
      WHEN rmsg.id IS NULL THEN NULL
      WHEN (
        rmsg.spoiler_season IS NOT NULL
        AND rmsg.spoiler_episode IS NOT NULL
        AND rmsg.sender_id <> v_uid
        AND v_kind = 'club'
        AND NOT EXISTS (
          SELECT 1 FROM my_watched mw
          WHERE mw.season_number = rmsg.spoiler_season
            AND mw.episode_number = rmsg.spoiler_episode
        )
      ) OR rmsg.is_spoiler THEN '🔒 Spoiler message'
      ELSE left(rmsg.body, 80)
    END AS reply_body,
    CASE
      WHEN rmsg.id IS NULL THEN false
      WHEN (
        rmsg.spoiler_season IS NOT NULL
        AND rmsg.spoiler_episode IS NOT NULL
        AND rmsg.sender_id <> v_uid
        AND v_kind = 'club'
        AND NOT EXISTS (
          SELECT 1 FROM my_watched mw
          WHERE mw.season_number = rmsg.spoiler_season
            AND mw.episode_number = rmsg.spoiler_episode
        )
      ) THEN true
      ELSE false
    END AS reply_spoiler_locked,
    rm.is_spoiler,
    rm.spoiler_season,
    rm.spoiler_episode,
    rm.is_ep_locked AS spoiler_locked,
    rm.media_type,
    rm.tmdb_id,
    rm.season_number,
    rm.episode_number,
    CASE WHEN rm.is_ep_locked THEN NULL ELSE rm.media_title END AS media_title,
    CASE WHEN rm.is_ep_locked THEN NULL ELSE rm.media_poster_path END AS media_poster_path,
    rm.reactions,
    rm.edited_at,
    rm.created_at
  FROM raw_msgs rm
  LEFT JOIN public.user_profiles up ON up.id = rm.sender_id
  LEFT JOIN public.chat_messages rmsg ON rmsg.id = rm.reply_to_id
  LEFT JOIN public.user_profiles rup ON rup.id = rmsg.sender_id
  ORDER BY rm.created_at ASC;
END;
$$;

-- 4. Member progress strip inside a Show Club
CREATE OR REPLACE FUNCTION public.get_club_member_progress(p_thread_id UUID)
RETURNS TABLE (
  user_id UUID,
  username TEXT,
  display_name TEXT,
  role TEXT,
  episodes_seen INTEGER,
  max_season INTEGER,
  max_episode INTEGER
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_club_tmdb INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT public.is_chat_member(p_thread_id, v_uid) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  SELECT ct.tmdb_id INTO v_club_tmdb
  FROM public.chat_threads ct
  WHERE ct.id = p_thread_id AND ct.kind = 'club';

  RETURN QUERY
  SELECT
    cm.user_id,
    up.username,
    up.display_name,
    cm.role,
    COALESCE((
      SELECT max(us.episodes_seen)::int
      FROM public.user_shows us
      JOIN public.shows s ON s.id = us.show_id
      WHERE us.user_id = cm.user_id AND s.tmdb_id = v_club_tmdb
    ), 0) AS episodes_seen,
    latest.season_number AS max_season,
    latest.episode_number AS max_episode
  FROM public.chat_members cm
  JOIN public.user_profiles up ON up.id = cm.user_id
  LEFT JOIN LATERAL (
    SELECT ue.season_number, ue.episode_number
    FROM public.user_episodes ue
    JOIN public.shows s ON s.id = ue.show_id
    WHERE ue.user_id = cm.user_id
      AND s.tmdb_id = v_club_tmdb
      AND ue.watched = true
    ORDER BY ue.season_number DESC, ue.episode_number DESC
    LIMIT 1
  ) latest ON true
  WHERE cm.thread_id = p_thread_id
  ORDER BY cm.role DESC, up.username ASC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_show_club(INTEGER, TEXT, TEXT, TEXT, UUID[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.add_show_club_member(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_thread_messages(UUID, TIMESTAMPTZ, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_club_member_progress(UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
