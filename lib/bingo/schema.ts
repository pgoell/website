/**
 * The bingo tables in Postgres, in a schema of their own beside `trips`. Each
 * migration runs once, in order, and the number of the last one sits in
 * `bingo.migration`. Add a migration at the end; never change one that has run.
 */

import type { Sql } from "postgres";

const MIGRATIONS: string[] = [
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
      await tx.unsafe(MIGRATIONS[i] as string);
      await tx`INSERT INTO bingo.migration (version) VALUES (${i + 1})`;
    }
  });
}
