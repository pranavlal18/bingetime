-- 00029: synced profile pictures (Supabase Storage) + auto-avatar plumbing
--
-- Custom PFPs now upload to the public `avatars` bucket (path per user:
-- <user_id>/avatar-<ts>.jpg master 512px, <user_id>/thumb-<ts>.jpg 128px)
-- and the URLs live on user_profiles so they follow the user across
-- devices/logins and are visible to friends in chat/friends surfaces.
--
-- Auto avatars (lead-cast headshot of the most recently watched title,
-- served by TMDb) are also stored server-side (auto_avatar_url +
-- auto_avatar_source = '<type>:<tmdbId>') so clients never fan out
-- per-friend TMDb credit fetches to render chat/friends avatars.

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS avatar_url_thumb TEXT,
  ADD COLUMN IF NOT EXISTS auto_avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS auto_avatar_source TEXT;

-- ── Storage bucket ──
INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "avatars public read" ON storage.objects;
CREATE POLICY "avatars public read" ON storage.objects
  FOR SELECT TO public
  USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "avatars owner insert" ON storage.objects;
CREATE POLICY "avatars owner insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "avatars owner update" ON storage.objects;
CREATE POLICY "avatars owner update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "avatars owner delete" ON storage.objects;
CREATE POLICY "avatars owner delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ── get_thread_messages: + sender avatar columns ──
-- DROP first: RETURN TABLE shape changes, which CREATE OR REPLACE rejects.
DROP FUNCTION IF EXISTS public.get_thread_messages(UUID, TIMESTAMPTZ, INTEGER);

CREATE FUNCTION public.get_thread_messages(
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
  sender_avatar_url TEXT,
  sender_avatar_url_thumb TEXT,
  sender_auto_avatar_url TEXT,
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
    up.avatar_url AS sender_avatar_url,
    up.avatar_url_thumb AS sender_avatar_url_thumb,
    up.auto_avatar_url AS sender_auto_avatar_url,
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

GRANT EXECUTE ON FUNCTION public.get_thread_messages(UUID, TIMESTAMPTZ, INTEGER) TO authenticated;

-- ── get_my_chat_threads: + partner avatar fields in the JSON payload ──
CREATE OR REPLACE FUNCTION public.get_my_chat_threads()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(jsonb_agg(row_json ORDER BY sort_at DESC), '[]'::jsonb)
  FROM (
    SELECT
      COALESCE(ct.last_message_at, ct.created_at) AS sort_at,
      jsonb_build_object(
        'id', ct.id,
        'kind', ct.kind,
        'title', ct.title,
        'tmdb_id', ct.tmdb_id,
        'poster_path', ct.poster_path,
        'created_by', ct.created_by,
        'last_message_at', ct.last_message_at,
        'last_message_preview', ct.last_message_preview,
        'muted', me.muted,
        'member_count', (SELECT count(*) FROM public.chat_members m2 WHERE m2.thread_id = ct.id),
        'unread_count', (
          SELECT count(*)
          FROM public.chat_messages msg
          WHERE msg.thread_id = ct.id
            AND msg.created_at > me.last_read_at
            AND msg.sender_id <> auth.uid()
        ),
        'partner', CASE WHEN ct.kind = 'dm' THEN (
          SELECT jsonb_build_object(
            'id', up.id,
            'username', up.username,
            'display_name', up.display_name,
            'share_activity', up.share_activity,
            'avatar_url', up.avatar_url,
            'avatar_url_thumb', up.avatar_url_thumb,
            'auto_avatar_url', up.auto_avatar_url,
            'auto_avatar_source', up.auto_avatar_source
          )
          FROM public.chat_members pm
          JOIN public.user_profiles up ON up.id = pm.user_id
          WHERE pm.thread_id = ct.id AND pm.user_id <> auth.uid()
          LIMIT 1
        ) ELSE NULL END
      ) AS row_json
    FROM public.chat_members me
    JOIN public.chat_threads ct ON ct.id = me.thread_id
    WHERE me.user_id = auth.uid()
  ) sub;
$$;
