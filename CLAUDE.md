# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
bun run dev        # Start dev server
bun run build      # Production build
bun run check      # Run Biome linter
bun run fix        # Auto-fix linting issues
bun run test       # Run tests (vitest)
bun run test:watch # Run tests in watch mode

make check         # Lint + build
make setup         # Initial setup (checks bun/jj)
```

## Version Control: Jujutsu (jj)

This project uses **jj** as the primary VCS (Git-compatible). Changes auto-track—no staging needed.

### Basic Commands

```bash
jj status                              # Check status
jj log                                 # View history
jj new                                 # Start new work
jj describe -m "feat: message"         # Add commit message
jj bookmark create feature/name        # Create branch
jj git push --bookmark feature/name    # Push to GitHub
jj git fetch && jj rebase -d master    # Sync with master
```

### Creating a PR Workflow

**1. Start new work on current change:**
```bash
jj status                              # Check what's in current change
jj describe -m "feat: description"     # Describe your work
jj bookmark create feature/name        # Create feature branch
```

**2. Track and push:**
```bash
jj bookmark track feature/name --remote=origin
jj git push --bookmark feature/name
```

**3. Create PR:**
```bash
gh pr create --head feature/name --base master \
  --title "feat: title" \
  --body "Description"
```

### Modular Change Tracking

**Split changes into separate PRs:**

When you have multiple unrelated changes in one commit (e.g., deployment config + icons), split them:

```bash
# Start from a change with mixed content
jj status                              # View all files

# Create new change
jj new                                 # Creates empty child change

# Move specific files to new change
jj squash --from @- file1.tsx file2.tsx

# Describe and push the new change
jj describe -m "feat: specific feature"
jj bookmark create feature/specific
jj bookmark track feature/specific --remote=origin
jj git push --bookmark feature/specific
```

**Move back to parent change:**
```bash
jj edit @-                             # Edit parent change
jj describe -m "feat: other feature"   # Describe remaining work
jj bookmark create feature/other
```

**Branch naming:** `feature/`, `fix/`, `chore/`, `docs/`, `refactor/`, `test/`, `perf/`

**Commit format:** `type: description` (feat, fix, chore, docs, refactor, test, perf)

## Architecture

**Stack:** Next.js 16 (App Router) + React 19 + Tailwind 4 + Biome + bun

**Feature architecture**: Four layers for every interactive feature:
1. `lib/{feature}/` — Pure logic, types, constants (no React)
2. `components/{feature}/use-{feature}.ts` — Custom hook (React bridge)
3. `components/{feature}/*.tsx` — UI components ("use client")
4. `app/[locale]/{category}/{feature}/page.tsx` — Server component route

**Internationalization**: next-intl with locale-based routing
- Locales: `en`, `de` (configured in `i18n/config.ts`)
- Routes use `[locale]` dynamic segment: `app/[locale]/page.tsx`
- Translations: `messages/{locale}.json` — all UI text via `useTranslations()`
- Key naming: camelCase, namespaced by feature

**Styling**: Tailwind 4 CSS-first + next-themes
- Theme tokens in `app/globals.css` (oklch colors, `@theme inline` block)
- No JS config file — pure CSS configuration
- `ThemeProvider` wraps app in locale layout

**UI Components**: shadcn/ui pattern
- Base components in `components/ui/` (Button with CVA variants, DropdownMenu)
- Utility: `cn()` from `@/lib/utils` for class merging

**State management**: useState + useEffect + localStorage
- Per-feature isolation, no global state
- Runtime type guards for storage validation (follow Pomodoro's pattern)

**Testing**: Vitest, pure function tests in `lib/{feature}/__tests__/`. The trips database tests run against a throwaway Postgres in `TEST_DATABASE_URL` and skip without it (CI has a service container). Locally: `docker run -d --rm --name pg-test -e POSTGRES_PASSWORD=test -p 127.0.0.1:55432:5432 postgres:17.11-alpine3.24`, then `TEST_DATABASE_URL=postgres://postgres:test@127.0.0.1:55432/postgres bun run test`. Never the shared database on the server.

**Key files:**
- `proxy.ts` — Locale routing middleware (Next.js 16 pattern)
- `app/layout.tsx` — Root layout (imports globals.css)
- `app/[locale]/layout.tsx` — Locale layout (providers, html lang)
- `app/[locale]/(site)/layout.tsx` — Camera-style frame for blog, games and tools (`components/site/`)
- `components/frame/` — The shared camera-screen frame (top bar, tabs, focus-frame title) used by the legal and site layouts
- `app/[locale]/(legal)/layout.tsx` — Camera-style frame for Impressum and Datenschutz (`components/legal/`)
- `i18n/request.ts` — next-intl request config

## Features

**Implemented:**
- Viewfinder home page at `/` (canvas rooftop view of Gelnhausen lit by the real sun over the town, four seasons, camera menu, contact and legal links on the image, no second screen; on a phone the scene fills the screen and pans and pinch-zooms by touch; live weather from Open-Meteo; soft lo-fi ambient sound (CC0 recordings in `public/sounds/ambience` plus a Web Audio piano, a music box in snow and a drone and far bell in fog) that follows the weather, off until the visitor turns it on; `?time=HH[:MM]`, `?date=YYYY-MM-DD` (Berlin local), `?weather=clear|cloudy|overcast|rain|snow|fog|storm` and `?state=menu|search|play|music` for review); the Now Playing readout opens the menu's Music tab with Spotify stats (now playing, recent plays and today's total, top artists, tracks and genres over 4 weeks, 6 months or a year)
- Personal blog at `/blog`: MDX posts in `content/` plus notes Pascal marks `publish: true` in Kasten, fetched live from `GET {KASTEN_URL}/agent/posts` with the same reading-only `KASTEN_TOKEN` as the Reading readout (plain markdown, refreshed every ten minutes)
- Trips at `/trips`: the trips, on a night map, day by day, read from the website's own Postgres database (`DATABASE_URL`, schema `trips`, tables in `lib/trips/schema.ts`, migrated on first use). Open trips show to all; private ones to the people in `ALLOWED_EMAILS` after Google sign-in at `/auth/login` (`lib/trips/auth.ts`, session cookie `trips_session`, secrets `AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APP_URL`). `next dev` without `GOOGLE_CLIENT_ID` is signed in as Dev. Bookings live only in the database, never in this public repo; `lib/trips/__tests__/no-bookings.test.ts` fails on a price or booking number in a trips file. Booking changes: change the vault note, then `docker exec -i website-prod bun scripts/trips/import.ts < trip.json` (JSON kept outside the repo). A trip fills the screen: the map, a strip of its days, and one day at a time in a card, with a Night and Day look the visitor picks. The map is Google Maps JavaScript (`components/trips/gmap.ts`: loader, Night and Day JSON styles, an HTML layer for our own stops, places and labels; browser key `GOOGLE_MAPS_KEY`, which also serves the place cards and the swipe search). Visitors who are not signed in load it only after pressing "Load the map" (consent kept in localStorage `trips.googleMaps`); signed-in people get it straight away, plus a satellite switch (Google hybrid). Route bending listens on the window in the capture phase so Google never sees a press that takes hold of the line. Road lines and driving times come from Google's Routes API on the server (`lib/trips/road.ts`, server key `GOOGLE_ROUTES_KEY`), falling back to the public OSRM router without it. Google's terms: Routes results may only be shown on a Google map. The Trips phone app: `app/trips.webmanifest/route.ts` (scope `/`, start `/trips`, linked from the trip pages only), `public/sw.js` (offline copy of trip pages, not the map, registered by the editor for signed-in people), share target `app/share/route.ts` (adds an idea to the newest trip, `lib/trips/share.ts`). Swipe at `/trips/{slug}/swipe` (signed in): Google finds places near a pin (Places API in the browser with `GOOGLE_MAPS_KEY`), everyone in `ALLOWED_EMAILS` says yes, no or must, and the places all liked are the matches, grouped by area (`lib/trips/pick.ts`, `lib/trips/pick-db.ts`, tables `trips.pick_place` and `trips.pick_vote`). Google's terms: keep a place ID for good and its coordinates for 30 days, nothing else; names and photos are fetched live.
- Song bingo at `/games/bingo`, played together: someone signed in (the trips sign-in) opens a room and gets a four-letter code, the others join with the code and a name, everyone gets a 5 by 5 card of five colours, and the host's spin picks the colour, which is what to guess about the next song (blue: year within three, pink: exact year, yellow: artist, green: title, purple: decade). Rooms and players live in Postgres (schema `bingo`, `lib/bingo/schema.ts`, `lib/bingo/store.ts`, contract in `lib/bingo/types.ts`); the browser asks `app/api/bingo/` for the room again on every event of `rooms/[code]/events` (server-sent events over Postgres LISTEN and NOTIFY, `lib/bingo/events.ts`), and polls every 1.5 seconds only while that stream is down. The songs are our own lists in the database (`bingo.genre`; `bingo.song`: title, artist, first year, Spotify track id; `bingo.song_genre`: which song is on which lists, as many as fit), which anyone reads at `/games/bingo/songs` and anyone signed in (an admin) edits there (`components/bingo/song-library.tsx`, `lib/bingo/library.ts`, `app/api/bingo/songs`): correct a year, put a song on more lists or take it off one, find new ones through Spotify's search, make, rename or delete a list. A song on no list is deleted. Anyone can suggest a Spotify track for a list on that page (`app/api/bingo/suggestions`, table `bingo.suggestion`, at most 200 of theirs waiting); an admin corrects it, picks its lists and accepts or rejects it, or accepts all of a list at once. Suggestions we put in ourselves go straight into the table with `ours = true`. Public playlists are the way to find many songs: `GET /v1/playlists/{id}/items` reads anyone's, a hundred songs a request, without touching the search quota. A rejected one is kept (`rejected_at`), cannot be suggested again, and can be put back. The rules for the lists show on that page; `lib/bingo/rules.ts` enforces the two a machine can check (each song once whichever Spotify track it is, no live take, remix or cover from visitors), the rest is the admin's call. A pasted Spotify track link works in the search box even while Spotify refuses searches: its search quota is small, a few hundred searches closed it for a day, so never run bulk lookups through it. While a song is on, `components/bingo/player-bar.tsx` floats at the foot of the page; in a game it names the song only after the reveal. An admin can also listen to any song or suggestion there, through the same browser player as a host (token from `app/api/bingo/songs/spotify`). Only signed-in people search Spotify there; everyone else pastes a track link, at most ten a minute together (`app/api/bingo/songs/search`). The lists show by artist, with their numbers above (`lib/bingo/review.ts`). They started as `lib/bingo/songs.json`, which a migration seeds once; that file and `scripts/bingo/songs.ts` no longer change what plays. A list written here in the repo comes in as a new migration in `lib/bingo/schema.ts`, with `ON CONFLICT DO NOTHING`: a list or song someone already made in the editor must not fail the migration, which runs beside the trips one. The host picks the lists for a room and the decades, for all lists or for single ones (`Decades` in `lib/bingo/types.ts`), or loads a Spotify playlist instead (`app/api/bingo/rooms/[code]/playlist`, `lib/bingo/playlist.ts`, column `bingo.room.playlist`), which matches known tracks against `bingo.song` for their original years and falls back to Spotify's album year for the rest. Music is the host's choice: after "Play the songs here" the host's browser is a Spotify player (Web Playback SDK, `components/bingo/use-player.ts`, token from `app/api/bingo/rooms/[code]/spotify`, the host of that room only), and a spin also draws a song, which the server starts on that player (`SPOTIFY_REFRESH_TOKEN` needs the scopes in `scripts/spotify-token.ts`). While it plays every player types a guess; when all are in (or the host says so) a five-second countdown runs (a player who is in can also give the others ten seconds), then the song and all guesses show, checked by `lib/bingo/answer.ts` (years by number, names forgiving a typo), and only a right guess may cross off a square. A player the checker called wrong can appeal: the other players vote yes, no or don't care, unseen, and once all have voted it counts unless more said no than yes. The host can overrule the checker and any appeal. How a room plays is the host's `Rules` (`lib/bingo/types.ts`, column `bingo.room.rules`): songs start at the beginning or 20 to 80 seconds in, play on or for 10, 5 or 2 seconds (the host's browser stops them), mixed, easy or hard songs, the nearest year counts when nobody has the exact one, a joker that swaps one player's colour once a round, hints after 20 and 40 seconds (`lib/bingo/hint.ts`, for the colour each player guesses), two squares for the song after one nobody got, and a player who is behind picking the list of the next song. Three rules hold for a whole round and change only in the lobby: the card (3, 4 or 5 a side), what wins (a line, four corners, both diagonals, the whole card) and teams. A team shares one card, copied to each of its players' rows; all of them guess, and one right guess earns the team's square. `lib/bingo/draw.ts` picks the song: first what this host has not played in any room (`bingo.host_song`, which the host can clear with "Allow all songs again"), and by difficulty, which comes from how often a song was got (`bingo.result`, counted when a spin ends). The song starts when the dial rests, by the action `play`, which also plays it again. A reveal goes in steps in the browser (`components/bingo/use-stage.ts`): the guesses, the song with its cover, who was right; guessed years stand on a line (`lib/bingo/timeline.ts`). The cover's address is looked up on Spotify when a song first plays (`bingo.song.cover`), and the picture comes through `rooms/[code]/cover`, so players' browsers never call Spotify. After a round the lobby and the television show its summary (`lib/bingo/summary.ts`). Emojis go across every screen and are not stored. On a phone the room shows one screen per moment (`data-moment` in `bingo.module.css`), stays awake and vibrates. A seat is the player id kept in the browser's localStorage (`bingo.player.<CODE>`), so the same browser comes back to it; the host is whoever is signed in with the email that opened the room. The host can remove a player, send everyone back to the lobby for a new round (same players, or every seat cleared) and close the room; otherwise a room goes 24 hours after it opened, when the next one is opened. No answer carries the song or anyone's guess before that. Without the player a spin is a colour only. A television shows a room at `/games/bingo/{CODE}/tv` (or `/games/bingo/tv`, which asks for the code): everyone's card, rounds won, right songs and the last songs, without a seat or a sign-in (`components/bingo/tv.tsx`, `TvView`). The page opens by link while the games section is hidden (`UNLISTED_PAGES` in `lib/hidden-pages.ts`).
- Wordle game at `/games/wordle` (EN/DE word lists, solver, demo)
- Kniffel tracker at `/games/kniffel` (digital + manual modes)
- Pomodoro timer at `/tools/pomodoro` (presets, scheduling, stats)

**Planned** (see `docs/IMPLEMENTATION_PLAN.md`):
- Blog enhancements (syntax highlighting, more MDX components)

## Infrastructure

- Hosting: Hetzner via Docker
- Reverse proxy: Caddy (handles HTTPS + compression)
- Output: standalone (`next.config.ts`)
- CI: GitHub Actions (lint + build on PRs, manual/release deploys)
- VCS: Jujutsu
