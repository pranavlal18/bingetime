-- ─── 00025: Shared List Chat v2 (Replies, Reactions, Spoilers, Media Cards, Unread Counts) ───

-- 1. Drop legacy inline body check constraint safely regardless of constraint name
DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.shared_list_messages'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%body%'
  LOOP
    EXECUTE format('ALTER TABLE public.shared_list_messages DROP CONSTRAINT %I', c_name);
  END LOOP;
END $$;

ALTER TABLE public.shared_list_messages
  ALTER COLUMN body SET DEFAULT '',
  ADD COLUMN IF NOT EXISTS reply_to_id UUID REFERENCES public.shared_list_messages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_spoiler BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS media_type TEXT CHECK (media_type IN ('show', 'movie', 'episode')),
  ADD COLUMN IF NOT EXISTS tmdb_id INTEGER,
  ADD COLUMN IF NOT EXISTS season_number INTEGER,
  ADD COLUMN IF NOT EXISTS episode_number INTEGER,
  ADD COLUMN IF NOT EXISTS media_title TEXT,
  ADD COLUMN IF NOT EXISTS media_poster_path TEXT,
  ADD COLUMN IF NOT EXISTS reactions JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.shared_list_messages
  DROP CONSTRAINT IF EXISTS shared_list_messages_content_check;
ALTER TABLE public.shared_list_messages
  ADD CONSTRAINT shared_list_messages_content_check
  CHECK (char_length(body) <= 500 AND (char_length(trim(body)) >= 1 OR tmdb_id IS NOT NULL));

-- 2. Track per-member read position on shared lists
ALTER TABLE public.shared_list_members
  ADD COLUMN IF NOT EXISTS last_read_at TIMESTAMPTZ NOT NULL DEFAULT now();

DROP POLICY IF EXISTS shared_list_members_update_own ON public.shared_list_members;
CREATE POLICY shared_list_members_update_own ON public.shared_list_members
  FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

GRANT UPDATE (last_read_at) ON public.shared_list_members TO authenticated;

-- 3. Guard edits on shared_list_messages so only body / is_spoiler / edited_at can change
CREATE OR REPLACE FUNCTION public.guard_shared_list_message_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.list_id IS DISTINCT FROM OLD.list_id
     OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
     OR NEW.reply_to_id IS DISTINCT FROM OLD.reply_to_id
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

DROP TRIGGER IF EXISTS guard_shared_list_message_immutable ON public.shared_list_messages;
CREATE TRIGGER guard_shared_list_message_immutable
  BEFORE UPDATE ON public.shared_list_messages
  FOR EACH ROW EXECUTE FUNCTION public.guard_shared_list_message_update();

DROP POLICY IF EXISTS shared_list_messages_update_own ON public.shared_list_messages;
CREATE POLICY shared_list_messages_update_own ON public.shared_list_messages
  FOR UPDATE TO authenticated
  USING (sender_id = (select auth.uid()))
  WITH CHECK (sender_id = (select auth.uid()));

GRANT UPDATE (body, is_spoiler, edited_at) ON public.shared_list_messages TO authenticated;

-- 4. Atomic emoji reaction toggle RPC (bypasses column-level reactions lock safely)
CREATE OR REPLACE FUNCTION public.toggle_shared_list_message_reaction(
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
  v_list_id UUID;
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

  SELECT list_id, COALESCE(reactions, '{}'::jsonb)
  INTO v_list_id, v_reactions
  FROM public.shared_list_messages
  WHERE id = p_message_id;

  IF v_list_id IS NULL OR NOT public.is_shared_list_member(v_list_id, v_uid) THEN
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

  UPDATE public.shared_list_messages
  SET reactions = v_reactions
  WHERE id = p_message_id;

  RETURN v_reactions;
END;
$$;

-- 5. Mark list read & query unread counts
CREATE OR REPLACE FUNCTION public.mark_shared_list_read(p_list_id UUID)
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

  UPDATE public.shared_list_members
  SET last_read_at = now()
  WHERE list_id = p_list_id AND user_id = v_uid;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_shared_list_unread_counts()
RETURNS TABLE (
  list_id UUID,
  unread_count BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    slm.list_id,
    count(msg.id) AS unread_count
  FROM public.shared_list_members slm
  LEFT JOIN public.shared_list_messages msg
    ON msg.list_id = slm.list_id
   AND msg.created_at > slm.last_read_at
   AND msg.sender_id <> auth.uid()
  WHERE slm.user_id = auth.uid()
  GROUP BY slm.list_id;
$$;

GRANT EXECUTE ON FUNCTION public.toggle_shared_list_message_reaction(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_shared_list_read(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_shared_list_unread_counts() TO authenticated;

NOTIFY pgrst, 'reload schema';
