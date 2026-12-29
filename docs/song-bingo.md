# Song Bingo

Song bingo at `/games/bingo` is a multiplayer music guessing game. Someone signed in (the trips sign-in) opens a room and gets a four-letter code, the others join with the code and a name, everyone gets a 5 by 5 card of five colours, and the host's spin picks the colour, which is what to guess about the next song (blue: year within three, pink: exact year, yellow: artist, green: title, purple: decade).

The page opens by link while the games section is hidden (`UNLISTED_PAGES` in `lib/hidden-pages.ts`).

## Rooms, Storage, and Realtime

- Rooms and players live in Postgres (schema `bingo`, `lib/bingo/schema.ts`, `lib/bingo/store.ts`, contract in `lib/bingo/types.ts`).
- The browser asks `app/api/bingo/` for the room again on every event of `rooms/[code]/events` (server-sent events over Postgres LISTEN and NOTIFY, `lib/bingo/events.ts`), and polls every 1.5 seconds only while that stream is down.
- A seat is the player id kept in the browser's localStorage (`bingo.player.<CODE>`), so the same browser comes back to it; the host is whoever is signed in with the email that opened the room.
- The host can remove a player, send everyone back to the lobby for a new round (same players, or every seat cleared) and close the room; otherwise a room goes 24 hours after it opened, when the next one is opened.
- No answer carries the song or anyone's guess before the reveal.

## Song Library and Suggestions

- The songs are our own lists in the database (`bingo.genre`; `bingo.song`: title, artist, first year, Spotify track id; `bingo.song_genre`: which song is on which lists, as many as fit), which anyone reads at `/games/bingo/songs` and anyone signed in (an admin) edits there (`components/bingo/song-library.tsx`, `lib/bingo/library.ts`, `app/api/bingo/songs`): correct a year, put a song on more lists or take it off one, find new ones through Spotify's search, make, rename or delete a list. A song on no list is deleted.
- Anyone can suggest a Spotify track for a list on that page (`app/api/bingo/suggestions`, table `bingo.suggestion`, at most 200 of theirs waiting); an admin corrects it, picks its lists and accepts or rejects it, or accepts all of a list at once. Suggestions we put in ourselves go straight into the table with `ours = true`.
- Public playlists are the way to find many songs: `GET /v1/playlists/{id}/items` reads anyone's, a hundred songs a request, without touching the search quota.
- A rejected suggestion is kept (`rejected_at`), cannot be suggested again, and can be put back.
- The rules for the lists show on that page; `lib/bingo/rules.ts` enforces the two a machine can check (each song once whichever Spotify track it is, no live take, remix or cover from visitors), the rest is the admin's call.
- A pasted Spotify track link works in the search box even while Spotify refuses searches: its search quota is small, a few hundred searches closed it for a day, so never run bulk lookups through it.
- Only signed-in people search Spotify there; everyone else pastes a track link, at most ten a minute together (`app/api/bingo/songs/search`).
- The lists show by artist, with their numbers above (`lib/bingo/review.ts`).
- They started as `lib/bingo/songs.json`, which a migration seeds once; that file and `scripts/bingo/songs.ts` no longer change what plays.
- A list written in the repo comes in as a new migration in `lib/bingo/schema.ts`, with `ON CONFLICT DO NOTHING`: a list or song someone already made in the editor must not fail the migration, which runs beside the trips one.

## Playback and Spotify Integration

- The host picks the lists for a room and the decades, for all lists or for single ones (`Decades` in `lib/bingo/types.ts`), or loads a Spotify playlist instead (`app/api/bingo/rooms/[code]/playlist`, `lib/bingo/playlist.ts`, column `bingo.room.playlist`), which matches known tracks against `bingo.song` for their original years and falls back to Spotify's album year for the rest.
- Music is the host's choice: after "Play the songs here" the host's browser is a Spotify player (Web Playback SDK, `components/bingo/use-player.ts`, token from `app/api/bingo/rooms/[code]/spotify`, the host of that room only), and a spin also draws a song, which the server starts on that player (`SPOTIFY_REFRESH_TOKEN` needs the scopes in `scripts/spotify-token.ts`). Without the player a spin is a colour only.
- While a song is on, `components/bingo/player-bar.tsx` floats at the foot of the page; in a game it names the song only after the reveal. An admin can also listen to any song or suggestion on the song library page through the same browser player as a host (token from `app/api/bingo/songs/spotify`).
- The cover's address is looked up on Spotify when a song first plays (`bingo.song.cover`), and the picture comes through `rooms/[code]/cover`, so players' browsers never call Spotify.

## Gameplay, Rules, and Reveals

- While a song plays, every player types a guess; when all are in (or the host says so) a five-second countdown runs (a player who is in can also give the others ten seconds), then the song and all guesses show, checked by `lib/bingo/answer.ts` (years by number, names forgiving a typo), and only a right guess may cross off a square.
- A player the checker called wrong can appeal: the other players vote yes, no or don't care, unseen, and once all have voted it counts unless more said no than yes. The host can overrule the checker and any appeal.
- How a room plays is the host's `Rules` (`lib/bingo/types.ts`, column `bingo.room.rules`): songs start at the beginning or 20 to 80 seconds in, play on or for 10, 5 or 2 seconds (the host's browser stops them), mixed, easy or hard songs, the nearest year counts when nobody has the exact one, a joker that swaps one player's colour once a round, hints after 20 and 40 seconds (`lib/bingo/hint.ts`, for the colour each player guesses), two squares for the song after one nobody got, and a player who is behind picking the list of the next song.
- Three rules hold for a whole round and change only in the lobby: the card (3, 4 or 5 a side), what wins (a line, four corners, both diagonals, the whole card) and teams. A team shares one card, copied to each of its players' rows; all of them guess, and one right guess earns the team's square.
- `lib/bingo/draw.ts` picks the song: first what this host has not played in any room (`bingo.host_song`, which the host can clear with "Allow all songs again"), and by difficulty, which comes from how often a song was got (`bingo.result`, counted when a spin ends).
- The song starts when the dial rests, by the action `play`, which also plays it again.
- A reveal goes in steps in the browser (`components/bingo/use-stage.ts`): the guesses, the song with its cover, who was right; guessed years stand on a line (`lib/bingo/timeline.ts`).
- After a round the lobby and the television show its summary (`lib/bingo/summary.ts`).
- Emojis go across every screen and are not stored.

## Phone and TV Views

- On a phone the room shows one screen per moment (`data-moment` in `bingo.module.css`), stays awake and vibrates.
- A television shows a room at `/games/bingo/{CODE}/tv` (or `/games/bingo/tv`, which asks for the code): everyone's card, rounds won, right songs and the last songs, without a seat or a sign-in (`components/bingo/tv.tsx`, `TvView`).
