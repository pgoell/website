/**
 * The bingo tables in Postgres, in a schema of their own beside `trips`. Each
 * migration runs once, in order, and the number of the last one sits in
 * `bingo.migration`. Add a migration at the end; never change one that has run.
 */

import type { Sql, TransactionSql } from "postgres";
import seed from "./songs.json";

// The lists the song file was written with, before lists could be edited.
const SEED_GENRES: [string, string][] = [
  ["pop", "Pop"],
  ["rock", "Rock"],
  ["hiphop", "Hip-hop"],
  ["dance", "Dance"],
  ["soul", "Soul & Disco"],
  ["deutsch", "Deutsch"],
  ["indie", "Indie"],
  ["oldies", "Oldies"],
];

const MIGRATIONS: (string | ((tx: TransactionSql) => Promise<unknown>))[] = [
  `
  CREATE TABLE bingo.room (
    code text PRIMARY KEY,
    host_email text NOT NULL,
    phase text NOT NULL DEFAULT 'lobby' CHECK (phase IN ('lobby', 'playing')),
    spin_n integer NOT NULL DEFAULT 0,
    spin_color text,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE bingo.player (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    room_code text NOT NULL REFERENCES bingo.room(code) ON DELETE CASCADE,
    name text NOT NULL,
    -- Null in the lobby, before cards are dealt.
    card jsonb,
    marks jsonb,
    marked_spin integer,
    joined_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX ON bingo.player (room_code);
  `,
  `
  ALTER TABLE bingo.room
    -- Empty means every genre.
    ADD COLUMN genres jsonb NOT NULL DEFAULT '[]',
    -- The Spotify track of this spin, and whether everyone may see it.
    ADD COLUMN song_id text,
    ADD COLUMN revealed boolean NOT NULL DEFAULT false,
    -- Tracks this room has heard, so none comes twice.
    ADD COLUMN played jsonb NOT NULL DEFAULT '[]';
  `,
  `
  -- The song shows once this time has come: a countdown, not a switch.
  ALTER TABLE bingo.room DROP COLUMN revealed, ADD COLUMN reveal_at timestamptz;
  ALTER TABLE bingo.player
    -- The guess for the spin numbered answer_spin.
    ADD COLUMN answer text,
    ADD COLUMN answer_spin integer,
    -- The host's ruling on that guess, when it overrules the checker.
    ADD COLUMN ruling boolean;
  `,
  `
  -- { spin, votes: { voter's player id: yes | no | pass } }
  ALTER TABLE bingo.player ADD COLUMN appeal jsonb;
  `,
  `
  -- The song lists, edited at /games/bingo/songs.
  CREATE TABLE bingo.genre (
    id text PRIMARY KEY,
    name text NOT NULL UNIQUE,
    -- The lists show in the order they were made, also within one transaction.
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
  );
  CREATE TABLE bingo.song (
    -- The Spotify track id.
    id text PRIMARY KEY,
    title text NOT NULL,
    artist text NOT NULL,
    -- The year the song first came out.
    year integer NOT NULL,
    genre text NOT NULL REFERENCES bingo.genre(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX ON bingo.song (genre);
  `,
  // The lists start as the song file (scripts/bingo/songs.ts wrote it).
  async (tx) => {
    for (const [id, name] of SEED_GENRES)
      await tx`INSERT INTO bingo.genre (id, name) VALUES (${id}, ${name})`;
    await tx`INSERT INTO bingo.song ${tx(seed, "id", "title", "artist", "year", "genre")}`;
  },
  `
  -- A song can be on several lists.
  CREATE TABLE bingo.song_genre (
    song_id text NOT NULL REFERENCES bingo.song(id) ON DELETE CASCADE,
    genre_id text NOT NULL REFERENCES bingo.genre(id) ON DELETE CASCADE,
    PRIMARY KEY (song_id, genre_id)
  );
  CREATE INDEX ON bingo.song_genre (genre_id);
  INSERT INTO bingo.song_genre (song_id, genre_id)
    SELECT id, genre FROM bingo.song;
  ALTER TABLE bingo.song DROP COLUMN genre;
  `,
  `
  -- Songs people want on a list, until an admin accepts or rejects them.
  CREATE TABLE bingo.suggestion (
    n integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    song_id text NOT NULL,
    title text NOT NULL,
    artist text NOT NULL,
    year integer NOT NULL,
    genre_id text REFERENCES bingo.genre(id) ON DELETE SET NULL,
    by text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (song_id, genre_id)
  );
  `,
  // A rejected suggestion stays, so nobody suggests the song again.
  "ALTER TABLE bingo.suggestion ADD COLUMN rejected_at timestamptz;",
  `
  ALTER TABLE bingo.suggestion
    -- Every list it is meant for; genre_id is the first of them.
    ADD COLUMN genres text[] NOT NULL DEFAULT '{}',
    -- Put in by us, not by a visitor: does not count against their limit.
    ADD COLUMN ours boolean NOT NULL DEFAULT false;
  UPDATE bingo.suggestion SET genres = ARRAY[genre_id] WHERE genre_id IS NOT NULL;
  `,
  // `Decades` in types.ts.
  `ALTER TABLE bingo.room
    ADD COLUMN decades jsonb NOT NULL DEFAULT '{"all": [], "lists": {}}'`,
  `
  ALTER TABLE bingo.room
    -- Rounds dealt so far, and the spin that brought this round's first bingo.
    ADD COLUMN round integer NOT NULL DEFAULT 0,
    ADD COLUMN won_spin integer,
    -- [{ round, color, song, right: player ids }], one per spin that is over.
    ADD COLUMN heard jsonb NOT NULL DEFAULT '[]';
  ALTER TABLE bingo.player
    ADD COLUMN wins integer NOT NULL DEFAULT 0,
    ADD COLUMN won_round integer;
  `,
  `
  ALTER TABLE bingo.room
    -- Rules in types.ts; what is missing goes by the defaults there.
    ADD COLUMN rules jsonb NOT NULL DEFAULT '{}',
    -- Where in the song this spin starts.
    ADD COLUMN start_ms integer NOT NULL DEFAULT 0;
  -- { round, spin, color }: the joker last played.
  ALTER TABLE bingo.player ADD COLUMN joker jsonb;
  -- What a host has played, in any room, so the next evening has other songs.
  CREATE TABLE bingo.host_song (
    host_email text NOT NULL,
    song_id text NOT NULL REFERENCES bingo.song(id) ON DELETE CASCADE,
    played_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (host_email, song_id)
  );
  -- How many had to guess a song by a colour, and how many got it.
  CREATE TABLE bingo.result (
    song_id text NOT NULL REFERENCES bingo.song(id) ON DELETE CASCADE,
    color text NOT NULL,
    asked integer NOT NULL,
    got integer NOT NULL,
    PRIMARY KEY (song_id, color)
  );
  `,
  `
  ALTER TABLE bingo.room
    -- When the song of this spin first played; its hints count from here.
    ADD COLUMN play_at timestamptz,
    -- This spin is worth two squares.
    ADD COLUMN double boolean NOT NULL DEFAULT false,
    -- Whose turn it is to pick the list of the next song, and their pick.
    ADD COLUMN picker uuid,
    ADD COLUMN pick text;
  ALTER TABLE bingo.player
    -- Counted from 0. In the lobby only what they chose themselves.
    ADD COLUMN team integer,
    -- Squares marked for the spin in marked_spin.
    ADD COLUMN marked_times integer NOT NULL DEFAULT 1,
    -- When they sent the guess that stands.
    ADD COLUMN answer_at timestamptz;
  -- The picture on Spotify, looked up when the song first plays.
  ALTER TABLE bingo.song ADD COLUMN cover text;
  `,
  `
  ALTER TABLE bingo.room
    -- A Spotify playlist loaded for this room instead of our lists.
    ADD COLUMN playlist jsonb,
    -- The song of the current spin when it came from a playlist.
    ADD COLUMN spin_song jsonb;
  `,
  `
  -- Replace the remix linked for Rihanna's "Umbrella" with the original track.
  INSERT INTO bingo.song (id, title, artist, year)
    SELECT '49FYlytm3dAAraYgpoJZux', title, artist, year
    FROM bingo.song WHERE id = '2QYtXNABoSIyVXV2kaITS3'
    ON CONFLICT (id) DO NOTHING;
  INSERT INTO bingo.song_genre (song_id, genre_id)
    SELECT '49FYlytm3dAAraYgpoJZux', genre_id
    FROM bingo.song_genre WHERE song_id = '2QYtXNABoSIyVXV2kaITS3'
    ON CONFLICT DO NOTHING;
  UPDATE bingo.room SET song_id = '49FYlytm3dAAraYgpoJZux'
    WHERE song_id = '2QYtXNABoSIyVXV2kaITS3';
  DELETE FROM bingo.song WHERE id = '2QYtXNABoSIyVXV2kaITS3';
  `,
];

/** Brings the bingo schema up to date. Safe to call from several processes. */
export async function migrate(sql: Sql): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext('bingo.migrate'))`;
    await tx`CREATE SCHEMA IF NOT EXISTS bingo`;
    await tx`CREATE TABLE IF NOT EXISTS bingo.migration (version integer NOT NULL)`;
    const [row] = await tx<{ version: number }[]>`
      SELECT coalesce(max(version), 0) AS version FROM bingo.migration`;
    const done = row?.version ?? 0;
    for (let i = done; i < MIGRATIONS.length; i++) {
      const step = MIGRATIONS[i];
      if (typeof step === "string") await tx.unsafe(step);
      else await step?.(tx);
      await tx`INSERT INTO bingo.migration (version) VALUES (${i + 1})`;
    }
  });
}
