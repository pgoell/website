# Trips

Trips at `/trips` displays trips on a night map, day by day, read from the website's own Postgres database (`DATABASE_URL`, schema `trips`, tables in `lib/trips/schema.ts`, migrated on first use).

## Access and Authentication

- Open trips show to all; private ones show to the people in `ALLOWED_EMAILS` after Google sign-in at `/auth/login` (`lib/trips/auth.ts`, session cookie `trips_session`, secrets `AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APP_URL`).
- `next dev` without `GOOGLE_CLIENT_ID` is signed in as Dev.

## Bookings and Imports

- Bookings live only in the database, never in this public repo; `lib/trips/__tests__/no-bookings.test.ts` fails on a price or booking number in a trips file.
- Booking changes: change the vault note, then run `docker exec -i website-prod bun scripts/trips/import.ts < trip.json` (JSON kept outside the repo).

## Map and Routing

- A trip fills the screen: the map, a strip of its days, and one day at a time in a card, with a Night and Day look the visitor picks.
- The map is Google Maps JavaScript (`components/trips/gmap.ts`: loader, Night and Day JSON styles, an HTML layer for our own stops, places and labels; browser key `GOOGLE_MAPS_KEY`, which also serves the place cards and the swipe search).
- Visitors who are not signed in load it only after pressing "Load the map" (consent kept in localStorage `trips.googleMaps`); signed-in people get it straight away, plus a satellite switch (Google hybrid).
- Route bending listens on the window in the capture phase so Google never sees a press that takes hold of the line.
- Road lines and driving times come from Google's Routes API on the server (`lib/trips/road.ts`, server key `GOOGLE_ROUTES_KEY`), falling back to the public OSRM router without it.
- Google's terms: Routes results may only be shown on a Google map.

## Phone App and Sharing

- Web manifest: `app/trips.webmanifest/route.ts` (scope `/`, start `/trips`, linked from the trip pages only).
- Service worker: `public/sw.js` (offline copy of trip pages, not the map, registered by the editor for signed-in people).
- Share target: `app/share/route.ts` (adds an idea to the newest trip, `lib/trips/share.ts`).

## Swipe

- Swipe at `/trips/{slug}/swipe` (signed in): Google finds places near a pin (Places API in the browser with `GOOGLE_MAPS_KEY`), everyone in `ALLOWED_EMAILS` says yes, no or must, and the places all liked are the matches, grouped by area (`lib/trips/pick.ts`, `lib/trips/pick-db.ts`, tables `trips.pick_place` and `trips.pick_vote`).
- Google's terms: keep a place ID for good and its coordinates for 30 days, nothing else; names and photos are fetched live.
