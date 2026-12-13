-- 00028: drop the title-only unique index on movies.
--
-- tmdb_id (UNIQUE on the column, see 00001/00002) is the movie identity;
-- title alone is not: remakes legitimately share a title under different
-- TMDb IDs, and legacy/imported rows may hold a title under a wrong or
-- NULL tmdb_id. The title index made "add to library" fail with
-- duplicate key value violates unique constraint "idx_movies_title"
-- whenever such a row existed (e.g. adding "Dune: Part Two").
--
-- The app-side fix in addMovieToLibrary (discover.ts) already tolerates
-- pre-migration databases by reusing/backfilling the title row; this
-- migration removes the root cause. Safe to apply any time: no data changes.

DROP INDEX IF EXISTS idx_movies_title;
