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
make setup         # Initial setup
```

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
- Trips at `/trips`: day-by-day trip maps backed by Postgres (`trips` schema), Google Maps/Routes, Google auth for private trips, PWA/share target, and place swiping; see [docs/trips.md](docs/trips.md).
- Song bingo at `/games/bingo`: multiplayer music guessing game backed by Postgres (`bingo` schema, SSE via LISTEN/NOTIFY), Spotify Web Playback SDK, curated song library, and TV view; see [docs/song-bingo.md](docs/song-bingo.md).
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
- VCS: Git (Conventional Commits: `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `perf`)
