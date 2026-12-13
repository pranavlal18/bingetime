# Chat Stickers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Design was approved in conversation (Dec 13–14, 2026): WhatsApp-style tap-to-send, bundled assets, 14-sticker pack, messages store slug only.

**Goal:** Let users send the 14 prepared BingeTime stickers as standalone messages in DM/club chats, bundled in-app with near-zero Supabase cost.

**Architecture:** Offline Python prep script cuts each 2048px Gemini PNG along its cream die-cut border (discarding the grey background and corner sparkle), trims/pads to square, and exports 512px transparent WebP into `assets/stickers/`. A client catalog (`src/lib/stickers.ts`) maps slug → bundled asset. Messages carry `sticker_slug`/`sticker_name` only (no image bytes in DB); migration `00030` allows empty-body sticker messages and returns the fields from `get_thread_messages`. Composer gains a sticker button + picker sheet; `MessageBubble` renders the sticker large with no bubble chrome.

**Tech Stack:** Expo SDK 57 / RN, expo-image, Supabase Postgres + RPC, Python (PIL + OpenCV GrabCut) one-off asset prep.

**Spec:** Approved conversational design, Dec 13–14 2026 (this file's header + Global Constraints capture it).

## Global Constraints

- Pack is exactly 14 unique stickers (duplicate SHERI ENNA `_clean.png` excluded): eda-mone, mood-poyi, sheri-enna, aaradukayaanu, fdfs, on-my-list, emotional-damage, peak-fiction, hear-me-out, absolute-cinema, its-so-over, let-them-cook, certified-mid, one-more-ep.
- Tap sticker in picker = send immediately as its own message (WhatsApp style). No text+sticker combos in v1.
- No image bytes in Postgres or per-message storage. Message stores slug + display name snapshot only.
- Bundled assets under root `assets/stickers/` (repo convention, cf. `assets/badges/`). Target ≤ ~200 KB per 512px WebP; total pack ~2 MB.
- Do not delete or modify user source files in Downloads; prep reads them, writes only to `assets/stickers/`.
- Do not attempt SynthID removal. Output WebP is freshly encoded (no PNG metadata/C2PA copied).
- Stickers are not editable and never spoiler-flagged (edit already requires non-empty body in `MessageActionSheet.tsx:35`).
- Shared-list chats (`sharedLists.ts`) are out of scope for v1.
- Migration `00030` must be applied to Supabase before a release containing sticker sends; text sends must keep working pre-migration (conditional insert fields, no new select columns on the hot path).
- No `GestureDetector` around pressable subtrees in `MessageBubble` (existing gotcha). Run `npm run typecheck` after changes; repo has no test runner.

## Review Focus

- Cutout leaks grey fringe or eats cream border on light-background stickers → visual check of every output + alpha-corner assertion; erode mask 2px at 2048 before downscale.
- Corner sparkle classified as foreground island → keep largest connected component only.
- Sticker sent but invisible to receiver → `get_thread_messages` in `00030` must return sticker fields (copy of `00029` shape + 2 cols; DROP+CREATE like `00029` does).
- Empty-body sticker rejected by DB → content CHECK must allow `sticker_slug IS NOT NULL`; client validator mirrors it.
- Reply to / retry of a sticker shows blank → reply preview and retry payload must carry sticker name/slug.

---

### Task 1: Asset prep script + bundled stickers

**Files:**
- Create: `scripts/prepare-stickers.py` (slug → source path map for the 14 files; GrabCut cutout at 1024 work size with rect init inset 6%, largest-component keep, mask erode, trim+pad square, resize 512, WebP q85; prints per-file size/dims; asserts corner alpha = 0 post-encode by re-reading output)
- Create: `assets/stickers/*.webp` (14 files)

**Interfaces:**
- Produces: `assets/stickers/<slug>.webp`, 512×512, transparent corners, ≤ ~200 KB target.

- [ ] Step 1: Test-cut ONE sticker (eda-mone) to a temp output; view it; tune inset/erode until border is clean and sparkle is gone.
- [ ] Step 2: Run script for all 14; read back 3–4 outputs visually (incl. one projector-series and absolute-cinema); confirm sizes printed.
- [ ] Step 3: If any 512px WebP > 250 KB, re-encode that sticker at q80 (document size in script output).

### Task 2: DB migration 00030

**Files:**
- Create: `supabase/migrations/00030_chat_stickers.sql`

**Interfaces:**
- Consumes: `chat_messages` (00026), `get_thread_messages` latest in 00029, `touch_chat_thread_on_message` in 00026.

- [ ] Step 1: `ALTER TABLE chat_messages ADD COLUMN sticker_slug TEXT, ADD COLUMN sticker_name TEXT;` + slug format CHECK (`^[a-z0-9][a-z0-9-]*$` when non-null).
- [ ] Step 2: Replace `chat_messages_content_check` to also allow `sticker_slug IS NOT NULL` (keep body ≤ 500).
- [ ] Step 3: Recreate `touch_chat_thread_on_message` with sticker branch before media_title: preview `'🏷 ' || sticker_name`.
- [ ] Step 4: DROP+CREATE `get_thread_messages` = 00029 version verbatim + `sticker_slug`, `sticker_name` in RETURNS TABLE, raw select (NULL when episode-locked, like media fields), and final SELECT/reply_body (reply to sticker → sticker name).
- [ ] Step 5: Also guard `guard_chat_message_update` against modifying sticker fields (extend immutable list).

### Task 3: Catalog, types, data layer

**Files:**
- Create: `src/lib/stickers.ts` — `CHAT_STICKERS: { slug, name, source }[]` (ordered Malayalam first as approved), `getStickerBySlug(slug)`, `ChatStickerRef` type.
- Modify: `src/types/index.ts` — `ChatMessageView.sticker_slug/sticker_name: string | null`.
- Modify: `src/lib/queries/chats.ts` — `mapRpcMessageRow` maps sticker fields; `useSendThreadMessage` accepts `sticker?: ChatStickerRef | null`, allows empty body when sticker present, inserts sticker fields only when present (conditional spread), optimistic row carries slug/name, thread preview uses sticker name, `onSuccess` merge preserves sticker fields.

**Interfaces:**
- Consumes: `assets/stickers/*.webp` via `require()` (declare `*.webp` module in `src/types/assets.d.ts` only if tsc demands it).

- [ ] Step 1: Write catalog + types.
- [ ] Step 2: Wire `chats.ts` send path; keep `CHAT_MESSAGE_COLUMNS` unchanged (pre-migration safety) — sticker fields are preserved from optimistic vars on success merge.

### Task 4: UI — picker, composer, bubble, screen wiring

**Files:**
- Create: `src/components/chat/StickerPickerSheet.tsx` — `OverlaySheet` + 3-col grid of `CHAT_STICKERS` (expo-image, contentFit contain), tap → `onSelect(sticker)`.
- Modify: `src/components/chat/ChatComposer.tsx` — sticker button (happy-outline) next to attach `+`, hidden while editing; `onSendSticker?: (sticker) => Promise<void>` prop... (wiring: composer calls `onSend` with sticker payload, see screen).
- Modify: `src/components/chat/MessageBubble.tsx` — if `sticker_slug` resolves in catalog and not episode-locked/spoiler-masked: render 168px transparent image instead of media card/body; bubble background transparent + no padding for sticker-only messages; reply quote text falls back to sticker name; failed-retry row unchanged.
- Modify: `app/chats/[id].tsx` — extend `SendPayload` with `sticker: ChatStickerRef | null`; `dispatchSend` passes it (and reply-preview derivation includes sticker name); `handleRetryFailed` rebuilds sticker from message slug/name; composer dock forwards payload unchanged (type flows through `ThreadComposerDock`).

**Interfaces:**
- Consumes: `CHAT_STICKERS`, `getStickerBySlug` (Task 3); `useSendThreadMessage` sticker input (Task 3).

- [ ] Step 1: Picker sheet + composer button; sticker tap closes sheet and sends via existing `onSend` payload (`body: ''`, `sticker` set, current reply ctx honored, reply banner cleared by screen's `handleSend`).
- [ ] Step 2: Bubble rendering + reply-text fallback; ensure PanResponder/swipe and long-press still wrap sticker (same Pressable subtree, image is non-pressable case — verify no nested Pressable).
- [ ] Step 3: Screen wiring (payload, dispatch, retry).

### Task 5: Credit line + verification

**Files:**
- Modify: `app/profile/settings.tsx` (near footer line ~1076) — small muted line: “Chat stickers made with Google Gemini”.

- [ ] Step 1: Add credit text.
- [ ] Step 2: `npm run typecheck` — must pass.
- [ ] Step 3: Re-run prep verification prints (14 files, sizes, dims); visual spot-check 2 outputs again from `assets/stickers/`.
- [ ] Step 4: Report: migration `00030` must be applied to Supabase before release; text chat unaffected pre-migration.
