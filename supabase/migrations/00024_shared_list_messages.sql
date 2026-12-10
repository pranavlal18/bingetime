-- ─── 00024: Shared List Chat / Discussion Messages ───
-- Lightweight per-list comments/discussion bar for members of a shared list.
-- Keeps Free-Tier footprint tiny (max 300 chars/message, indexed by list_id + created_at).

CREATE TABLE IF NOT EXISTS public.shared_list_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id UUID NOT NULL REFERENCES public.shared_lists(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 300),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shared_list_messages_list_time
  ON public.shared_list_messages (list_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_shared_list_messages_sender
  ON public.shared_list_messages (sender_id);

-- Bump shared_lists.updated_at when a new message is posted
DROP TRIGGER IF EXISTS on_shared_list_messages_touch ON public.shared_list_messages;
CREATE TRIGGER on_shared_list_messages_touch
  AFTER INSERT ON public.shared_list_messages
  FOR EACH ROW EXECUTE FUNCTION public.touch_shared_list_updated_at();

ALTER TABLE public.shared_list_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS shared_list_messages_select ON public.shared_list_messages;
CREATE POLICY shared_list_messages_select ON public.shared_list_messages
  FOR SELECT TO authenticated
  USING (public.is_shared_list_member(list_id, (select auth.uid())));

DROP POLICY IF EXISTS shared_list_messages_insert ON public.shared_list_messages;
CREATE POLICY shared_list_messages_insert ON public.shared_list_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_shared_list_member(list_id, (select auth.uid()))
    AND sender_id = (select auth.uid())
  );

DROP POLICY IF EXISTS shared_list_messages_delete ON public.shared_list_messages;
CREATE POLICY shared_list_messages_delete ON public.shared_list_messages
  FOR DELETE TO authenticated
  USING (
    sender_id = (select auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.shared_lists sl
      WHERE sl.id = list_id AND sl.owner_id = (select auth.uid())
    )
  );

GRANT SELECT, INSERT, DELETE ON public.shared_list_messages TO authenticated;

-- Enable Realtime for live chat updates across members
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.shared_list_messages;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.shared_list_messages REPLICA IDENTITY FULL;

-- Also ensure shared_list_members broadcasts Realtime updates when friends invite you to lists
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.shared_list_members;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.shared_list_members REPLICA IDENTITY FULL;

-- Refresh PostgREST schema cache so API queries immediately recognize the new table
NOTIFY pgrst, 'reload schema';
