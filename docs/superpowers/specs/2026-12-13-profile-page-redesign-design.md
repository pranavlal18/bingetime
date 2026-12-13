# Design: Profile Page Redesign (to approved mockup)

**Date:** 2026-12-13
**Status:** Approved (user approved HTML mockup `profile-mockup.png`, said proceed)
**Scope:** `app/(tabs)/profile/index.tsx`, `src/components/wrapped/WrappedPromoCard.tsx`, `app/(tabs)/_layout.tsx`. JS-only, no new native deps (OTA-safe).

## Intent

Restyle the Profile tab and tab bar to match the approved mockup/screenshot exactly: blurred poster collage header, glass bell/gear, gradient-ring avatar, handle, glowing persona badge pill, Friends/Lists cards, gradient-glow Wrapped card, Stats cards, Shows/Movies rails, translucent tab bar. No Gemini-style sparkle on Profile tab icon.

## Approaches considered

1. **Restyle existing components in place (chosen).** Reuses all data hooks, routing, `PosterItem`, stats paging, favorites carousels. Lowest risk, keeps functionality (unread pills, paging dots) the static mockup can't show.
2. Rewrite profile screen from scratch — rejected: discards working states (skeleton, empty state, favorites, continue-watching avatar logic) for no visual gain.
3. Keep Figcraft build — rejected by user (diagram primitives look unprofessional vs components).

## Design (builder calls marked *)

- **Header collage:** absolute row of first 3 library poster images (shows, then movies fallback), heavily dimmed under a vertical gradient to `colors.background`. RN `Image` with `blurRadius` (expo-blur not installed; no native build in this change).* If no posters, plain background.
- **Bell (new):** glass circle top-left → `/friends/inbox`; purple dot when pending requests + unread recs + unread chats > 0.* (No notifications screen exists.)
- **Gear:** existing settings route, restyled as matching glass circle.
- **Avatar:** 96px, gold→purple `LinearGradient` ring (padding 3), existing cast-headshot/custom/initials logic inside unchanged.
- **Persona badge:** pill with gradient border, `persona.icon` + `persona.title.toUpperCase()` from existing `getPersona(wrappedStats)`; hidden when no wrapped totals. Colors: gold text `#eec27c`, flash `#e3ac55`.
- **Quick strip:** exactly two cards (Friends gold border/icon, Lists purple). Chat/mail buttons removed — both remain reachable from Friends screen (`app/friends/index.tsx` links `/chats` + `/friends/inbox`).* Unread pills on cards preserved.
- **Wrapped card:** featured state restyled — gradient border (gold→purple), purple gradient fill, top gold glow line, gold eyebrow/chevron, larger fan (48×68, −8°/−2°/+7°), title 16px single-line shrink-to-fit. Archive state gets the same gradient border treatment.*
- **Stats:** existing paging carousel kept (shows page + movies page + dots)*; labels uppercase/bold/tracked to match mockup; section headers get `• count` and `View all ›` action label on Stats.
- **Tab bar:** translucent `rgba(20,17,26,0.88)` in-flow (not absolute — avoids content clipping on other tabs)*, hairline top border, height 68, Inter 11px labels, inactive tint `colors.outline`, icons 25px, Profile focused glow dot. No fake gesture bar (system draws its own).
- **Non-goals:** no data/query changes, no new routes, no dependency changes, no changes to Shows/Movies/Discover screens.

## Verification

`npm run typecheck` must pass. Manual: run app, Profile tab matches mockup; tab bar on all tabs; bell → inbox; gear → settings; Friends/Lists routes; Wrapped card both states.
