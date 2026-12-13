-- ─── 00030: Chat stickers (bundled catalog, slug-only messages) ───
-- A sticker message carries no typed body and no image bytes in the DB:
-- just sticker_slug (+ display-name snapshot for previews/reply quotes).
-- Client maps slug -> bundled asset in assets/stickers/.

ALTER TABLE public.chat_messages
  ADD COLUMN IF NOT EXISTS sticker_slug TEXT,
  ADD COLUMN IF NOT EXISTS sticker_name TEXT;

ALTER TABLE public.chat_messages
  DROP CONSTRAINT IF EXISTS chat_messages_sticker_slug_check,
  ADD CONSTRAINT chat_messages_sticker_slug_check CHECK (
    sticker_slug IS NULL OR sticker_slug ~ '^[a-z0-9][a-z0-9-]*$'
  );

-- Allow empty-body messages when they carry a sticker.
ALTER TABLE public.chat_messages
  DROP CONSTRAINT IF EXISTS chat_messages_content_check,
  ADD CONSTRAINT chat_messages_content_check CHECK (
    char_length(body) <= 500
    AND (
      char_length(trim(body)) >= 1
      OR tmdb_id IS NOT NULL
      OR sticker_slug IS NOT NULL
    )
  );

-- ── Thread preview trigger: sticker branch (copy of 00026 + sticker) ──
CREATE OR REPLACE FUNCTION public.touch_chat_thread_on_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_preview TEXT;
BEGIN
  IF NEW.is_spoiler OR (NEW.spoiler_season IS NOT NULL AND NEW.spoiler_episode IS NOT NULL) THEN
    v_preview := '🔒 Spoiler message';
  ELSIF char_length(trim(NEW.body)) > 0 THEN
    v_preview := left(trim(NEW.body), 90);
  ELSIF NEW.sticker_slug IS NOT NULL THEN
    v_preview := '🏷 ' || left(COALESCE(NEW.sticker_name, NEW.sticker_slug), 80);
  ELSIF NEW.media_title IS NOT NULL THEN
    v_preview := '🎬 ' || left(NEW.media_title, 80);
  ELSE
    v_preview := 'New message';
  END IF;

  UPDATE public.chat_threads
  SET last_message_at = NEW.created_at,
      last_message_preview = v_preview
  WHERE id = NEW.thread_id;

  RETURN NEW;
END;
$$;

-- ── Immutable-field guard: sticker fields cannot be edited (copy of 00026 + sticker cols) ──
CREATE OR REPLACE FUNCTION public.guard_chat_message_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.thread_id IS DISTINCT FROM OLD.thread_id
     OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
     OR NEW.reply_to_id IS DISTINCT FROM OLD.reply_to_id
     OR NEW.spoiler_season IS DISTINCT FROM OLD.spoiler_season
     OR NEW.spoiler_episode IS DISTINCT FROM OLD.spoiler_episode
     OR NEW.media_type IS DISTINCT FROM OLD.media_type
     OR NEW.tmdb_id IS DISTINCT FROM OLD.tmdb_id
     OR NEW.season_number IS DISTINCT FROM OLD.season_number
     OR NEW.episode_number IS DISTINCT FROM OLD.episode_number
     OR NEW.media_title IS DISTINCT FROM OLD.media_title
     OR NEW.media_poster_path IS DISTINCT FROM OLD.media_poster_path
     OR NEW.sticker_slug IS DISTINCT FROM OLD.sticker_slug
     OR NEW.sticker_name IS DISTINCT FROM OLD.sticker_name
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Cannot modify immutable message fields';
  END IF;
  RETURN NEW;
END;
$$;

-- ── get_thread_messages: + sticker columns (copy of 00029 shape) ──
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
  sticker_slug TEXT,
  sticker_name TEXT,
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
      WHEN char_length(trim(rmsg.body)) > 0 THEN left(rmsg.body, 80)
      WHEN rmsg.sticker_name IS NOT NULL THEN '🏷 ' || left(rmsg.sticker_name, 80)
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
    CASE WHEN rm.is_ep_locked THEN NULL ELSE rm.sticker_slug END AS sticker_slug,
    CASE WHEN rm.is_ep_locked THEN NULL ELSE rm.sticker_name END AS sticker_name,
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
