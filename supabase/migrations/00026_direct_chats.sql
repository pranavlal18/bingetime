-- ─── 00026: Direct Friend DMs & Unified Chat Threads ───

CREATE TABLE IF NOT EXISTS public.chat_threads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('dm', 'club')),
  dm_pair_key TEXT UNIQUE,
  title TEXT,
  tmdb_id INTEGER,
  poster_path TEXT,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  last_message_at TIMESTAMPTZ,
  last_message_preview TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chat_threads_recent
  ON public.chat_threads (last_message_at DESC NULLS LAST);

CREATE TABLE IF NOT EXISTS public.chat_members (
  thread_id UUID NOT NULL REFERENCES public.chat_threads(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  last_read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  muted BOOLEAN NOT NULL DEFAULT false,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (thread_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_chat_members_user
  ON public.chat_members (user_id);

CREATE TABLE IF NOT EXISTS public.chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id UUID NOT NULL REFERENCES public.chat_threads(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  body TEXT NOT NULL DEFAULT '',
  reply_to_id UUID REFERENCES public.chat_messages(id) ON DELETE SET NULL,
  is_spoiler BOOLEAN NOT NULL DEFAULT false,
  spoiler_season INTEGER,
  spoiler_episode INTEGER,
  media_type TEXT CHECK (media_type IN ('show', 'movie', 'episode')),
  tmdb_id INTEGER,
  season_number INTEGER,
  episode_number INTEGER,
  media_title TEXT,
  media_poster_path TEXT,
  reactions JSONB NOT NULL DEFAULT '{}'::jsonb,
  edited_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chat_messages_content_check CHECK (
    char_length(body) <= 500
    AND (char_length(trim(body)) >= 1 OR tmdb_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_thread_time
  ON public.chat_messages (thread_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_chat_messages_sender
  ON public.chat_messages (sender_id);

-- Security helper
CREATE OR REPLACE FUNCTION public.is_chat_member(p_thread_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.chat_members cm
    WHERE cm.thread_id = p_thread_id AND cm.user_id = p_user_id
  );
$$;

-- Trigger: update thread preview & timestamp safely (redacts spoiler messages)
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

DROP TRIGGER IF EXISTS on_chat_message_touch_thread ON public.chat_messages;
CREATE TRIGGER on_chat_message_touch_thread
  AFTER INSERT ON public.chat_messages
  FOR EACH ROW EXECUTE FUNCTION public.touch_chat_thread_on_message();

-- Guard immutable fields on chat message edits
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
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Cannot modify immutable message fields';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_chat_message_immutable ON public.chat_messages;
CREATE TRIGGER guard_chat_message_immutable
  BEFORE UPDATE ON public.chat_messages
  FOR EACH ROW EXECUTE FUNCTION public.guard_chat_message_update();

-- Row-Level Security
ALTER TABLE public.chat_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS chat_threads_select ON public.chat_threads;
CREATE POLICY chat_threads_select ON public.chat_threads
  FOR SELECT TO authenticated
  USING (public.is_chat_member(id, (select auth.uid())));

DROP POLICY IF EXISTS chat_threads_delete_owner ON public.chat_threads;
CREATE POLICY chat_threads_delete_owner ON public.chat_threads
  FOR DELETE TO authenticated
  USING (kind = 'club' AND created_by = (select auth.uid()));

DROP POLICY IF EXISTS chat_members_select ON public.chat_members;
CREATE POLICY chat_members_select ON public.chat_members
  FOR SELECT TO authenticated
  USING (public.is_chat_member(thread_id, (select auth.uid())));

DROP POLICY IF EXISTS chat_members_update_own ON public.chat_members;
CREATE POLICY chat_members_update_own ON public.chat_members
  FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

DROP POLICY IF EXISTS chat_members_delete ON public.chat_members;
CREATE POLICY chat_members_delete ON public.chat_members
  FOR DELETE TO authenticated
  USING (
    user_id = (select auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.chat_threads ct
      WHERE ct.id = thread_id AND ct.created_by = (select auth.uid())
    )
  );

-- Note: episode-locked club messages are fetched through get_thread_messages RPC so locked spoilers
-- are never readable via direct table queries.
DROP POLICY IF EXISTS chat_messages_select ON public.chat_messages;
CREATE POLICY chat_messages_select ON public.chat_messages
  FOR SELECT TO authenticated
  USING (
    public.is_chat_member(thread_id, (select auth.uid()))
    AND (spoiler_season IS NULL OR sender_id = (select auth.uid()))
  );

DROP POLICY IF EXISTS chat_messages_insert ON public.chat_messages;
CREATE POLICY chat_messages_insert ON public.chat_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_chat_member(thread_id, (select auth.uid()))
    AND sender_id = (select auth.uid())
    AND (
      NOT EXISTS (
        SELECT 1 FROM public.chat_threads ct
        WHERE ct.id = thread_id AND ct.kind = 'dm'
      )
      OR EXISTS (
        SELECT 1 FROM public.chat_members partner
        WHERE partner.thread_id = chat_messages.thread_id
          AND partner.user_id <> (select auth.uid())
          AND public.are_friends((select auth.uid()), partner.user_id)
      )
    )
  );

DROP POLICY IF EXISTS chat_messages_update_own ON public.chat_messages;
CREATE POLICY chat_messages_update_own ON public.chat_messages
  FOR UPDATE TO authenticated
  USING (sender_id = (select auth.uid()))
  WITH CHECK (sender_id = (select auth.uid()));

DROP POLICY IF EXISTS chat_messages_delete ON public.chat_messages;
CREATE POLICY chat_messages_delete ON public.chat_messages
  FOR DELETE TO authenticated
  USING (
    sender_id = (select auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.chat_threads ct
      WHERE ct.id = thread_id AND ct.kind = 'club' AND ct.created_by = (select auth.uid())
    )
  );

GRANT SELECT, DELETE ON public.chat_threads TO authenticated;
GRANT SELECT, DELETE ON public.chat_members TO authenticated;
GRANT UPDATE (last_read_at, muted) ON public.chat_members TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.chat_messages TO authenticated;
GRANT UPDATE (body, is_spoiler, edited_at) ON public.chat_messages TO authenticated;

-- ── RPCs ──

CREATE OR REPLACE FUNCTION public.get_or_create_dm_thread(p_friend_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_pair TEXT;
  v_thread_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_friend_id = v_uid THEN
    RAISE EXCEPTION 'Cannot start a DM with yourself';
  END IF;
  IF NOT public.are_friends(v_uid, p_friend_id) THEN
    RAISE EXCEPTION 'You must be friends to message each other';
  END IF;

  v_pair := LEAST(v_uid, p_friend_id)::text || ':' || GREATEST(v_uid, p_friend_id)::text;

  SELECT id INTO v_thread_id FROM public.chat_threads WHERE dm_pair_key = v_pair;

  IF v_thread_id IS NULL THEN
    INSERT INTO public.chat_threads (kind, dm_pair_key, created_by)
    VALUES ('dm', v_pair, v_uid)
    ON CONFLICT (dm_pair_key) DO NOTHING
    RETURNING id INTO v_thread_id;

    IF v_thread_id IS NULL THEN
      SELECT id INTO v_thread_id FROM public.chat_threads WHERE dm_pair_key = v_pair;
    END IF;
  END IF;

  INSERT INTO public.chat_members (thread_id, user_id, role)
  VALUES
    (v_thread_id, v_uid, 'member'),
    (v_thread_id, p_friend_id, 'member')
  ON CONFLICT (thread_id, user_id) DO NOTHING;

  RETURN v_thread_id;
END;
$$;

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
            'share_activity', up.share_activity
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

CREATE OR REPLACE FUNCTION public.toggle_chat_message_reaction(
  p_message_id UUID,
  p_emoji TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_thread_id UUID;
  v_reactions JSONB;
  v_curr JSONB;
  v_next JSONB;
  v_uid_text TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF p_emoji NOT IN ('🔥', '❤️', '😂', '😱', '🍿', '👍') THEN
    RAISE EXCEPTION 'Unsupported reaction emoji';
  END IF;

  SELECT thread_id, COALESCE(reactions, '{}'::jsonb)
  INTO v_thread_id, v_reactions
  FROM public.chat_messages
  WHERE id = p_message_id;

  IF v_thread_id IS NULL OR NOT public.is_chat_member(v_thread_id, v_uid) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  v_uid_text := v_uid::text;
  v_curr := COALESCE(v_reactions->p_emoji, '[]'::jsonb);

  IF v_curr ? v_uid_text THEN
    SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb)
    INTO v_next
    FROM jsonb_array_elements_text(v_curr) AS t(elem)
    WHERE elem <> v_uid_text;

    IF jsonb_array_length(v_next) = 0 THEN
      v_reactions := v_reactions - p_emoji;
    ELSE
      v_reactions := jsonb_set(v_reactions, ARRAY[p_emoji], v_next, true);
    END IF;
  ELSE
    v_next := v_curr || to_jsonb(v_uid_text);
    v_reactions := jsonb_set(v_reactions, ARRAY[p_emoji], v_next, true);
  END IF;

  UPDATE public.chat_messages
  SET reactions = v_reactions
  WHERE id = p_message_id;

  RETURN v_reactions;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_chat_thread_read(p_thread_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  UPDATE public.chat_members
  SET last_read_at = now()
  WHERE thread_id = p_thread_id AND user_id = v_uid;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_chat_thread_muted(p_thread_id UUID, p_muted BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  UPDATE public.chat_members
  SET muted = p_muted
  WHERE thread_id = p_thread_id AND user_id = v_uid;
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_chat_member(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_or_create_dm_thread(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_chat_threads() TO authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_chat_message_reaction(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_chat_thread_read(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_chat_thread_muted(UUID, BOOLEAN) TO authenticated;

-- Realtime publication
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_members;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_threads;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.chat_messages REPLICA IDENTITY FULL;
ALTER TABLE public.chat_members REPLICA IDENTITY FULL;

NOTIFY pgrst, 'reload schema';
