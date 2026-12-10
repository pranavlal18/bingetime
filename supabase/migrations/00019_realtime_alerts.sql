-- ─── 00019: Enable Supabase Realtime for Friend Alerts & Shared Lists ───
-- Safe & idempotent: adds tables to the supabase_realtime publication only if
-- not already included.

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.friend_recommendations;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.friendships;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.shared_list_items;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Needed so Realtime DELETE payloads include list_id for cache invalidation
ALTER TABLE public.shared_list_items REPLICA IDENTITY FULL;
