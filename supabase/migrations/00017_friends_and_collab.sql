-- ─── 00016: Friends, Profiles, Shared Lists & Recommendations ───
-- Apply in Supabase SQL Editor. Keeps all private tracking tables locked by RLS
-- and exposes friend summaries through narrow SECURITY DEFINER RPCs to keep
-- Free-Tier egress minimal.

-- ── 1. Public User Profiles ──
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT NOT NULL,
  display_name TEXT,
  share_activity BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT user_profiles_username_format CHECK (username ~ '^[a-z0-9_]{3,24}$')
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_profiles_username_lower
  ON public.user_profiles (lower(username));

CREATE INDEX IF NOT EXISTS idx_user_profiles_username_prefix
  ON public.user_profiles (username text_pattern_ops);

-- Backfill existing auth.users safely with unique lowercase handles
INSERT INTO public.user_profiles (id, username, display_name)
SELECT
  u.id,
  CASE
    WHEN length(left(regexp_replace(lower(COALESCE(split_part(u.email, '@', 1), 'user')), '[^a-z0-9_]', '_', 'g'), 16)) < 3
    THEN 'user'
    ELSE left(regexp_replace(lower(COALESCE(split_part(u.email, '@', 1), 'user')), '[^a-z0-9_]', '_', 'g'), 16)
  END || '_' || substr(replace(u.id::text, '-', ''), 1, 6),
  initcap(replace(COALESCE(split_part(u.email, '@', 1), 'User'), '.', ' '))
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

-- Auto-create profile when a new user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  base_handle TEXT;
BEGIN
  base_handle := left(
    regexp_replace(lower(COALESCE(split_part(NEW.email, '@', 1), 'user')), '[^a-z0-9_]', '_', 'g'),
    16
  );
  IF length(base_handle) < 3 THEN
    base_handle := 'user';
  END IF;

  INSERT INTO public.user_profiles (id, username, display_name)
  VALUES (
    NEW.id,
    base_handle || '_' || substr(replace(NEW.id::text, '-', ''), 1, 6),
    initcap(replace(COALESCE(split_part(NEW.email, '@', 1), 'User'), '.', ' '))
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_profile ON auth.users;
CREATE TRIGGER on_auth_user_created_profile
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user_profile();

DROP TRIGGER IF EXISTS update_user_profiles_updated_at ON public.user_profiles;
CREATE TRIGGER update_user_profiles_updated_at
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ── 2. Friendships ──
CREATE TABLE IF NOT EXISTS public.friendships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  addressee_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'blocked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT friendships_no_self CHECK (requester_id <> addressee_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_friendships_pair
  ON public.friendships (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id));

CREATE INDEX IF NOT EXISTS idx_friendships_addressee_status
  ON public.friendships (addressee_id, status);

CREATE INDEX IF NOT EXISTS idx_friendships_requester_status
  ON public.friendships (requester_id, status);

DROP TRIGGER IF EXISTS update_friendships_updated_at ON public.friendships;
CREATE TRIGGER update_friendships_updated_at
  BEFORE UPDATE ON public.friendships
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Prevent tampering with requester_id / addressee_id on UPDATE (friendship forgery)
CREATE OR REPLACE FUNCTION public.guard_friendships_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.requester_id IS DISTINCT FROM OLD.requester_id
     OR NEW.addressee_id IS DISTINCT FROM OLD.addressee_id THEN
    RAISE EXCEPTION 'Cannot reassign friendship participants';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_friendships_immutable ON public.friendships;
CREATE TRIGGER guard_friendships_immutable
  BEFORE UPDATE ON public.friendships
  FOR EACH ROW EXECUTE FUNCTION public.guard_friendships_update();

-- ── 3. Shared Collaborative Watchlists ──
CREATE TABLE IF NOT EXISTS public.shared_lists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 60),
  description TEXT CHECK (description IS NULL OR char_length(description) <= 200),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shared_lists_owner ON public.shared_lists (owner_id);

DROP TRIGGER IF EXISTS update_shared_lists_updated_at ON public.shared_lists;
CREATE TRIGGER update_shared_lists_updated_at
  BEFORE UPDATE ON public.shared_lists
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE IF NOT EXISTS public.shared_list_members (
  list_id UUID NOT NULL REFERENCES public.shared_lists(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'editor' CHECK (role IN ('owner', 'editor')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (list_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_shared_list_members_user ON public.shared_list_members (user_id);

CREATE TABLE IF NOT EXISTS public.shared_list_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id UUID NOT NULL REFERENCES public.shared_lists(id) ON DELETE CASCADE,
  media_type TEXT NOT NULL CHECK (media_type IN ('show', 'movie')),
  tmdb_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  poster_path TEXT,
  added_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  votes UUID[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (list_id, media_type, tmdb_id)
);

CREATE INDEX IF NOT EXISTS idx_shared_list_items_list ON public.shared_list_items (list_id, created_at DESC);

-- Auto-insert owner into shared_list_members on list creation
CREATE OR REPLACE FUNCTION public.handle_new_shared_list_owner()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.shared_list_members (list_id, user_id, role)
  VALUES (NEW.id, NEW.owner_id, 'owner')
  ON CONFLICT (list_id, user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_shared_list_created_owner ON public.shared_lists;
CREATE TRIGGER on_shared_list_created_owner
  AFTER INSERT ON public.shared_lists
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_shared_list_owner();

-- Bump shared_lists.updated_at when items are added, voted, or removed
CREATE OR REPLACE FUNCTION public.touch_shared_list_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.shared_lists
  SET updated_at = now()
  WHERE id = COALESCE(NEW.list_id, OLD.list_id);
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS on_shared_list_items_touch ON public.shared_list_items;
CREATE TRIGGER on_shared_list_items_touch
  AFTER INSERT OR UPDATE OR DELETE ON public.shared_list_items
  FOR EACH ROW EXECUTE FUNCTION public.touch_shared_list_updated_at();

-- ── 4. Direct Friend Recommendations ──
CREATE TABLE IF NOT EXISTS public.friend_recommendations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  media_type TEXT NOT NULL CHECK (media_type IN ('show', 'movie')),
  tmdb_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  poster_path TEXT,
  note TEXT CHECK (note IS NULL OR char_length(note) <= 200),
  seen_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT friend_recs_no_self CHECK (sender_id <> recipient_id)
);

CREATE INDEX IF NOT EXISTS idx_friend_recs_recipient
  ON public.friend_recommendations (recipient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_friend_recs_unread
  ON public.friend_recommendations (recipient_id) WHERE seen_at IS NULL;

-- ── 5. Security Helpers (SECURITY DEFINER avoids recursive RLS) ──
CREATE OR REPLACE FUNCTION public.are_friends(a UUID, b UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.friendships f
    WHERE f.status = 'accepted'
      AND LEAST(f.requester_id, f.addressee_id) = LEAST(a, b)
      AND GREATEST(f.requester_id, f.addressee_id) = GREATEST(a, b)
  );
$$;

CREATE OR REPLACE FUNCTION public.is_shared_list_member(p_list_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.shared_list_members m
    WHERE m.list_id = p_list_id AND m.user_id = p_user_id
  );
$$;

-- ── 6. Row-Level Security ──
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shared_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shared_list_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shared_list_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friend_recommendations ENABLE ROW LEVEL SECURITY;

-- user_profiles: searchable by authenticated users (contains only handle + display name, no email)
DROP POLICY IF EXISTS user_profiles_select ON public.user_profiles;
CREATE POLICY user_profiles_select ON public.user_profiles
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS user_profiles_insert ON public.user_profiles;
CREATE POLICY user_profiles_insert ON public.user_profiles
  FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = id);

DROP POLICY IF EXISTS user_profiles_update ON public.user_profiles;
CREATE POLICY user_profiles_update ON public.user_profiles
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = id)
  WITH CHECK ((select auth.uid()) = id);

-- friendships
DROP POLICY IF EXISTS friendships_select ON public.friendships;
CREATE POLICY friendships_select ON public.friendships
  FOR SELECT TO authenticated
  USING ((select auth.uid()) IN (requester_id, addressee_id));

DROP POLICY IF EXISTS friendships_insert ON public.friendships;
CREATE POLICY friendships_insert ON public.friendships
  FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = requester_id AND status = 'pending');

DROP POLICY IF EXISTS friendships_update ON public.friendships;
CREATE POLICY friendships_update ON public.friendships
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = addressee_id)
  WITH CHECK ((select auth.uid()) = addressee_id);

DROP POLICY IF EXISTS friendships_delete ON public.friendships;
CREATE POLICY friendships_delete ON public.friendships
  FOR DELETE TO authenticated
  USING (
    (select auth.uid()) IN (requester_id, addressee_id)
    AND (status <> 'blocked' OR (select auth.uid()) = addressee_id)
  );

-- shared_lists
DROP POLICY IF EXISTS shared_lists_select ON public.shared_lists;
CREATE POLICY shared_lists_select ON public.shared_lists
  FOR SELECT TO authenticated
  USING (owner_id = (select auth.uid()) OR public.is_shared_list_member(id, (select auth.uid())));

DROP POLICY IF EXISTS shared_lists_insert ON public.shared_lists;
CREATE POLICY shared_lists_insert ON public.shared_lists
  FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = owner_id);

DROP POLICY IF EXISTS shared_lists_update ON public.shared_lists;
CREATE POLICY shared_lists_update ON public.shared_lists
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = owner_id)
  WITH CHECK ((select auth.uid()) = owner_id);

DROP POLICY IF EXISTS shared_lists_delete ON public.shared_lists;
CREATE POLICY shared_lists_delete ON public.shared_lists
  FOR DELETE TO authenticated
  USING ((select auth.uid()) = owner_id);

-- shared_list_members
DROP POLICY IF EXISTS shared_list_members_select ON public.shared_list_members;
CREATE POLICY shared_list_members_select ON public.shared_list_members
  FOR SELECT TO authenticated
  USING (public.is_shared_list_member(list_id, (select auth.uid())));

DROP POLICY IF EXISTS shared_list_members_insert ON public.shared_list_members;
CREATE POLICY shared_list_members_insert ON public.shared_list_members
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.shared_lists sl
      WHERE sl.id = list_id AND sl.owner_id = (select auth.uid())
    )
    AND (
      user_id = (select auth.uid())
      OR public.are_friends((select auth.uid()), user_id)
    )
  );

DROP POLICY IF EXISTS shared_list_members_delete ON public.shared_list_members;
CREATE POLICY shared_list_members_delete ON public.shared_list_members
  FOR DELETE TO authenticated
  USING (
    user_id = (select auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.shared_lists sl
      WHERE sl.id = list_id AND sl.owner_id = (select auth.uid())
    )
  );

-- shared_list_items
DROP POLICY IF EXISTS shared_list_items_select ON public.shared_list_items;
CREATE POLICY shared_list_items_select ON public.shared_list_items
  FOR SELECT TO authenticated
  USING (public.is_shared_list_member(list_id, (select auth.uid())));

DROP POLICY IF EXISTS shared_list_items_insert ON public.shared_list_items;
CREATE POLICY shared_list_items_insert ON public.shared_list_items
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_shared_list_member(list_id, (select auth.uid()))
    AND added_by = (select auth.uid())
    AND votes <@ ARRAY[(select auth.uid())]
    AND COALESCE(cardinality(votes), 0) <= 1
  );

DROP POLICY IF EXISTS shared_list_items_delete ON public.shared_list_items;
CREATE POLICY shared_list_items_delete ON public.shared_list_items
  FOR DELETE TO authenticated
  USING (
    added_by = (select auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.shared_lists sl
      WHERE sl.id = list_id AND sl.owner_id = (select auth.uid())
    )
  );

-- friend_recommendations
DROP POLICY IF EXISTS friend_recs_select ON public.friend_recommendations;
CREATE POLICY friend_recs_select ON public.friend_recommendations
  FOR SELECT TO authenticated
  USING ((select auth.uid()) IN (sender_id, recipient_id));

DROP POLICY IF EXISTS friend_recs_insert ON public.friend_recommendations;
CREATE POLICY friend_recs_insert ON public.friend_recommendations
  FOR INSERT TO authenticated
  WITH CHECK (
    (select auth.uid()) = sender_id
    AND public.are_friends(sender_id, recipient_id)
  );

DROP POLICY IF EXISTS friend_recs_update ON public.friend_recommendations;
CREATE POLICY friend_recs_update ON public.friend_recommendations
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = recipient_id)
  WITH CHECK ((select auth.uid()) = recipient_id);

DROP POLICY IF EXISTS friend_recs_delete ON public.friend_recommendations;
CREATE POLICY friend_recs_delete ON public.friend_recommendations
  FOR DELETE TO authenticated
  USING ((select auth.uid()) IN (sender_id, recipient_id));

-- ── 7. Grants (authenticated only) ──
GRANT SELECT, INSERT, UPDATE ON public.user_profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.friendships TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shared_lists TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.shared_list_members TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.shared_list_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.friend_recommendations TO authenticated;

-- ── 8. Free-Tier-Friendly RPCs ──

-- Toggle upvote on a shared list item atomically
CREATE OR REPLACE FUNCTION public.toggle_shared_list_vote(p_item_id UUID)
RETURNS UUID[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_list_id UUID;
  v_votes UUID[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT list_id INTO v_list_id FROM public.shared_list_items WHERE id = p_item_id;
  IF v_list_id IS NULL OR NOT public.is_shared_list_member(v_list_id, v_uid) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  UPDATE public.shared_list_items
  SET votes = CASE
    WHEN v_uid = ANY(votes) THEN array_remove(votes, v_uid)
    ELSE array_append(votes, v_uid)
  END
  WHERE id = p_item_id
  RETURNING votes INTO v_votes;

  RETURN v_votes;
END;
$$;

-- Friend overlap + Taste Match summary (compact JSON < 5 KB, computed in Postgres)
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

  -- Genre Jaccard-style overlap weighted across shows + movies
  WITH my_genres AS (
    SELECT unnest(s.genres) AS g FROM public.user_shows us JOIN public.shows s ON s.id = us.show_id WHERE us.user_id = v_uid
    UNION
    SELECT unnest(m.genres) AS g FROM public.user_movies um JOIN public.movies m ON m.id = um.movie_id WHERE um.user_id = v_uid AND um.watched = true
  ),
  fr_genres AS (
    SELECT unnest(s.genres) AS g FROM public.user_shows us JOIN public.shows s ON s.id = us.show_id WHERE us.user_id = p_friend_id
    UNION
    SELECT unnest(m.genres) AS g FROM public.user_movies um JOIN public.movies m ON m.id = um.movie_id WHERE um.user_id = p_friend_id AND um.watched = true
  ),
  common_g AS (
    SELECT mg.g FROM my_genres mg INNER JOIN fr_genres fg ON mg.g = fg.g
  ),
  union_g AS (
    SELECT g FROM my_genres UNION SELECT g FROM fr_genres
  )
  SELECT
    CASE WHEN (SELECT count(*) FROM union_g) = 0 THEN 0
         ELSE least(99, round(100.0 * (SELECT count(*) FROM common_g) / (SELECT count(*) FROM union_g))::int)
    END,
    COALESCE((SELECT jsonb_agg(g) FROM (SELECT g FROM common_g LIMIT 5) sub), '[]'::jsonb)
  INTO v_taste_pct, v_shared_genres;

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

-- Which friends watch/favorited a given TMDb title (Watch Buddy progress on detail pages)
CREATE OR REPLACE FUNCTION public.get_title_friends_activity(p_tmdb_id INTEGER, p_media_type TEXT)
RETURNS TABLE (
  friend_id UUID,
  username TEXT,
  display_name TEXT,
  is_favorited BOOLEAN,
  episodes_seen INTEGER,
  watched BOOLEAN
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
  SELECT
    up.id AS friend_id,
    up.username,
    up.display_name,
    COALESCE(us.is_favorited, um.is_favorited, false) AS is_favorited,
    COALESCE(us.episodes_seen, 0) AS episodes_seen,
    COALESCE(um.watched, false) AS watched
  FROM my_friends mf
  JOIN public.user_profiles up ON up.id = mf.fid AND up.share_activity = true
  LEFT JOIN public.shows s ON p_media_type = 'show' AND s.tmdb_id = p_tmdb_id
  LEFT JOIN public.user_shows us ON p_media_type = 'show' AND us.show_id = s.id AND us.user_id = up.id
  LEFT JOIN public.movies m ON p_media_type = 'movie' AND m.tmdb_id = p_tmdb_id
  LEFT JOIN public.user_movies um ON p_media_type = 'movie' AND um.movie_id = m.id AND um.user_id = up.id
  WHERE (p_media_type = 'show' AND us.show_id IS NOT NULL)
     OR (p_media_type = 'movie' AND um.movie_id IS NOT NULL)
  ORDER BY up.username;
$$;

GRANT EXECUTE ON FUNCTION public.are_friends(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_shared_list_member(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_shared_list_vote(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_friend_taste_summary(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_title_friends_activity(INTEGER, TEXT) TO authenticated;
