/**
 * Song bingo rooms in Postgres. Every change locks the room's row first, so
 * two requests for one room take turns. Server only. Relative imports only,
 * as in schema.ts.
 */

import type { Sql } from "postgres";
import { isRight } from "./answer";
import { dealCard, hasBingo, mayMark, roomCode } from "./card";
import {
  type Action,
  type Appeal,
  type Card,
  COLORS,
  COUNTDOWN_MS,
  type Color,
  type Decades,
  HURRY_MS,
  type Marks,
  type Phase,
  PLAYERS_MAX,
  type RoomGenre,
  type RoomView,
  type Song,
  type Spin,
  type Vote,
} from "./types";

/** Why a request was turned down: 404, 403 and 409 in the routes. */
export type Refusal = "missing" | "forbidden" | "refused";

type RoomRow = {
  code: string;
  host_email: string;
  phase: Phase;
  spin_n: number;
  spin_color: Color | null;
  genres: string[];
  decades: Decades;
  song_id: string | null;
  /** The song of the spin, from the lists. */
  title: string | null;
  artist: string | null;
  year: number | null;
  /** The time to show the song has come. */
  revealed: boolean;
  /** Milliseconds until then, while the countdown runs. */
  reveal_in: number | null;
  played: string[];
  round: number;
  won_spin: number | null;
  heard: {
    round: number;
    color: Color;
    song: Song | null;
    right: string[];
  }[];
};
type PlayerRow = {
  id: string;
  name: string;
  card: Card | null;
  marks: Marks | null;
  marked_spin: number | null;
  answer: string | null;
  answer_spin: number | null;
  ruling: boolean | null;
  appeal: { spin: number; votes: Record<string, Vote> } | null;
  wins: number;
  won_round: number | null;
};

const ROOM_HOURS = 24;

/**
 * Whether `song` is on a list `room` plays from, in a decade that list plays:
 * the list's own decades, or else those for all.
 */
const FITS = `EXISTS (
  SELECT 1 FROM bingo.song_genre AS x,
    coalesce(room.decades->'lists'->x.genre_id, room.decades->'all') AS decades
  WHERE x.song_id = song.id
    AND (room.genres = '[]' OR room.genres ? x.genre_id)
    AND (decades = '[]' OR decades @> to_jsonb(song.year / 10 * 10)))`;

/** A room with the song of its spin beside it. */
const ROOM = `
  SELECT code, host_email, phase, spin_n, spin_color, genres, decades,
    song_id, played, round, won_spin, heard,
    coalesce(reveal_at <= now(), false) AS revealed,
    CASE WHEN reveal_at > now()
      THEN (extract(epoch FROM reveal_at - now()) * 1000)::int END AS reveal_in,
    song.title, song.artist, song.year
  FROM bingo.room LEFT JOIN bingo.song ON song.id = room.song_id`;

const songOf = (room: RoomRow): Song | null =>
  room.title !== null && room.artist !== null && room.year !== null
    ? { title: room.title, artist: room.artist, year: room.year }
    : null;

const spinOf = (room: RoomRow): Spin | null =>
  room.spin_color ? { n: room.spin_n, color: room.spin_color } : null;

/** A spin whose song still plays unnamed: nobody marks yet. */
const hidden = (room: RoomRow): boolean =>
  room.song_id !== null && !room.revealed;

/** The player's guess for the room's current spin. */
const guessOf = (room: RoomRow, player: PlayerRow): string | null =>
  player.answer_spin === room.spin_n ? player.answer : null;

/**
 * The player's appeal for this spin, as `asker` sees it: the others vote, and
 * once all have, it is granted unless more said no than yes.
 */
function appealOf(
  room: RoomRow,
  player: PlayerRow,
  players: PlayerRow[],
  asker?: PlayerRow,
): Appeal | null {
  if (player.appeal?.spin !== room.spin_n) return null;
  const votes = players
    .filter((p) => p !== player)
    .map((p) => player.appeal?.votes[p.id]);
  const cast = votes.filter(Boolean).length;
  const count = (vote: Vote) => votes.filter((v) => v === vote).length;
  return {
    state:
      cast < votes.length
        ? "open"
        : count("no") > count("yes")
          ? "denied"
          : "granted",
    cast,
    of: votes.length,
    mine: (asker && player.appeal.votes[asker.id]) ?? null,
  };
}

/**
 * Whether the guess counts, once the song shows: the host's ruling first,
 * then a decided appeal, then the checker.
 */
function rightOf(
  room: RoomRow,
  player: PlayerRow,
  players: PlayerRow[],
): boolean | null {
  const song = room.revealed ? songOf(room) : null;
  const guess = guessOf(room, player);
  if (!song || !room.spin_color) return null;
  if (player.ruling !== null) return player.ruling;
  const appeal = appealOf(room, player, players)?.state;
  if (appeal === "granted") return true;
  return guess !== null && isRight(room.spin_color, guess, song);
}

/** Whether the player got this spin: a right guess, or without music a mark. */
const gotIt = (
  room: RoomRow,
  player: PlayerRow,
  players: PlayerRow[],
): boolean =>
  room.song_id
    ? rightOf(room, player, players) === true
    : room.spin_color !== null && player.marked_spin === room.spin_n;

/** The spins that are over, with the current one if it is shown and ends now. */
const heardBy = (room: RoomRow, players: PlayerRow[]): RoomRow["heard"] =>
  room.spin_color === null || hidden(room)
    ? room.heard
    : [
        ...room.heard,
        {
          round: room.round,
          color: room.spin_color,
          song: songOf(room),
          right: players
            .filter((p) => gotIt(room, p, players))
            .map((p) => p.id),
        },
      ];

/** Opens a room for the signed-in host and answers its code. */
export async function createRoom(sql: Sql, hostEmail: string): Promise<string> {
  await sql`
    DELETE FROM bingo.room
    WHERE created_at < now() - make_interval(hours => ${ROOM_HOURS})`;
  for (;;) {
    const [row] = await sql<{ code: string }[]>`
      INSERT INTO bingo.room (code, host_email)
      VALUES (${roomCode()}, ${hostEmail.toLowerCase()})
      ON CONFLICT (code) DO NOTHING
      RETURNING code`;
    if (row) return row.code;
  }
}

/** Takes a seat and answers the player's secret id. */
export async function joinRoom(
  sql: Sql,
  code: string,
  name: string,
): Promise<{ playerId: string } | Refusal> {
  return sql.begin(async (tx) => {
    const [room] = await tx<RoomRow[]>`
      SELECT phase FROM bingo.room WHERE code = ${code} FOR UPDATE`;
    if (!room) return "missing";
    const [{ count } = { count: 0 }] = await tx<{ count: number }[]>`
      SELECT count(*)::int AS count FROM bingo.player WHERE room_code = ${code}`;
    if (count >= PLAYERS_MAX) return "refused";
    const card = room.phase === "playing" ? dealCard() : null;
    const [row] = await tx<{ id: string }[]>`
      INSERT INTO bingo.player (room_code, name, card, marks)
      VALUES (${code}, ${name}, ${card && tx.json(card)},
        ${card && tx.json(card.map(() => false))})
      RETURNING id`;
    return { playerId: (row as { id: string }).id };
  });
}

/** The room as one player sees it: their own card, the others' counts only. */
export async function viewRoom(
  sql: Sql,
  code: string,
  playerId: string | null,
  email: string | null,
  tv = false,
): Promise<RoomView | null> {
  const [room] = await sql<RoomRow[]>`
    ${sql.unsafe(ROOM)} WHERE code = ${code}`;
  if (!room) return null;
  const players = await sql<PlayerRow[]>`
    SELECT id, name, card, marks, marked_spin, answer, answer_spin, ruling,
      appeal, wins, won_round
    FROM bingo.player
    WHERE room_code = ${code} ORDER BY joined_at, id`;
  // A list without a song has nothing to play.
  const genreList = await sql<RoomGenre[]>`
    SELECT genre.id, name,
      array_agg(DISTINCT year / 10 * 10 ORDER BY year / 10 * 10) AS decades
    FROM bingo.genre
    JOIN bingo.song_genre ON genre_id = genre.id
    JOIN bingo.song ON song.id = song_id
    GROUP BY genre.id ORDER BY genre.created_at, genre.id`;
  const [fitting] = await sql<{ songs: number }[]>`
    SELECT count(*)::int AS songs FROM bingo.song, bingo.room
    WHERE code = ${code} AND ${sql.unsafe(FITS)}`;
  const spin = spinOf(room);
  const mine = players.find((p) => p.id === playerId);
  const heard = heardBy(room, players);
  return {
    code: room.code,
    phase: room.phase,
    host: email !== null && email.toLowerCase() === room.host_email,
    players: players.map((p) => ({
      name: p.name,
      marked: p.marks?.filter(Boolean).length ?? 0,
      bingo: p.marks ? hasBingo(p.marks) : false,
      wins: p.wins,
      won: room.round > 0 && p.won_round === room.round,
      points: heard.filter((h) => h.right.includes(p.id)).length,
      me: p === mine,
      answered: hidden(room) && guessOf(room, p) !== null,
      answer: room.song_id && room.revealed ? guessOf(room, p) : null,
      right: rightOf(room, p, players),
      appeal: appealOf(room, p, players, mine),
    })),
    spin,
    song: !room.song_id ? null : room.revealed ? songOf(room) : "hidden",
    revealIn: hidden(room) ? room.reveal_in : null,
    genreList: [...genreList],
    genres: room.genres.length > 0 ? room.genres : genreList.map((g) => g.id),
    decades: room.decades,
    songs: fitting?.songs ?? 0,
    me:
      mine?.card && mine.marks
        ? {
            card: mine.card,
            marks: mine.marks,
            canMark:
              room.phase === "playing" &&
              spin !== null &&
              !hidden(room) &&
              rightOf(room, mine, players) !== false &&
              mine.marked_spin !== spin.n,
            answer: room.song_id ? guessOf(room, mine) : null,
          }
        : null,
    tv: tv
      ? {
          round: room.round,
          cards: players.map(({ card, marks }) =>
            card && marks ? { card, marks } : null,
          ),
          heard: room.heard
            .filter((h) => h.round === room.round)
            .reverse()
            .map(({ color, song, right }) => ({
              color,
              song,
              right: players.flatMap((p, i) => (right.includes(p.id) ? i : [])),
            })),
        }
      : null,
  };
}

/** Does a host's or player's action, or says why not. */
export async function act(
  sql: Sql,
  code: string,
  action: Action,
  email: string | null,
): Promise<Refusal | null> {
  return sql.begin(async (tx) => {
    const [room] = await tx<RoomRow[]>`
      ${tx.unsafe(ROOM)} WHERE code = ${code} FOR UPDATE OF room`;
    if (!room) return "missing";
    const host = email !== null && email.toLowerCase() === room.host_email;

    const players = await tx<PlayerRow[]>`
      SELECT id, name, card, marks, marked_spin, answer, answer_spin, ruling,
      appeal, wins, won_round
      FROM bingo.player
      WHERE room_code = ${code} ORDER BY joined_at, id FOR UPDATE`;

    if (action.type === "start") {
      if (!host) return "forbidden";
      for (const { id } of players) {
        const card = dealCard();
        await tx`
          UPDATE bingo.player
          SET card = ${tx.json(card)}, marks = ${tx.json(card.map(() => false))},
            marked_spin = NULL
          WHERE id = ${id}`;
      }
      await tx`
        UPDATE bingo.room
        SET phase = 'playing', spin_color = NULL, song_id = NULL,
          round = round + 1, won_spin = NULL,
          heard = ${tx.json(heardBy(room, players))}
        WHERE code = ${code}`;
      return null;
    }

    if (action.type === "close") {
      if (!host) return "forbidden";
      await tx`DELETE FROM bingo.room WHERE code = ${code}`;
      return null;
    }

    if (action.type === "lobby") {
      if (!host) return "forbidden";
      if (action.keep)
        await tx`
          UPDATE bingo.player SET card = NULL, marks = NULL, marked_spin = NULL
          WHERE room_code = ${code}`;
      else await tx`DELETE FROM bingo.player WHERE room_code = ${code}`;
      // Nobody left who won or got anything: the count starts over.
      await tx`
        UPDATE bingo.room
        SET phase = 'lobby', spin_color = NULL, song_id = NULL,
          heard = ${tx.json(action.keep ? heardBy(room, players) : [])},
          round = ${action.keep ? room.round : 0}
        WHERE code = ${code}`;
      return null;
    }

    if (action.type === "decades") {
      if (!host) return "forbidden";
      await tx`
        UPDATE bingo.room SET decades = ${tx.json({ ...action.decades })}
        WHERE code = ${code}`;
      return null;
    }

    if (action.type === "genres") {
      if (!host) return "forbidden";
      await tx`
        UPDATE bingo.room SET genres = ${tx.json(action.genres)}
        WHERE code = ${code}`;
      return null;
    }

    if (action.type === "reveal") {
      if (!host) return "forbidden";
      if (!hidden(room) || room.reveal_in !== null) return "refused";
      await tx`
        UPDATE bingo.room SET reveal_at = now() + make_interval(secs => ${COUNTDOWN_MS / 1000}) WHERE code = ${code}`;
      return null;
    }

    if (action.type === "spin") {
      if (!host) return "forbidden";
      if (room.phase !== "playing") return "refused";
      const color = COLORS[Math.floor(Math.random() * COLORS.length)] as Color;
      // A song of the chosen lists and decades the room has not heard; once
      // all have played, any of them.
      const [drawn] = action.device
        ? await tx<{ id: string }[]>`
            SELECT id FROM bingo.song, bingo.room
            WHERE code = ${code} AND ${tx.unsafe(FITS)}
            ORDER BY id = ANY(${room.played}), random() LIMIT 1`
        : [];
      const song = drawn?.id ?? null;
      await tx`
        UPDATE bingo.room
        SET spin_n = spin_n + 1, spin_color = ${color}, song_id = ${song},
          reveal_at = NULL,
          played = ${tx.json(song ? [...room.played, song] : room.played)},
          heard = ${tx.json(heardBy(room, players))}
        WHERE code = ${code}`;
      await tx`UPDATE bingo.player SET ruling = NULL WHERE room_code = ${code}`;
      return null;
    }

    if (action.type === "kick") {
      if (!host) return "forbidden";
      const seat = players[action.seat];
      if (!seat) return "refused";
      await tx`DELETE FROM bingo.player WHERE id = ${seat.id}`;
      return null;
    }

    if (action.type === "judge") {
      if (!host) return "forbidden";
      const seat = players[action.seat];
      if (!seat || !room.song_id || !room.revealed) return "refused";
      await tx`
        UPDATE bingo.player SET ruling = ${action.right} WHERE id = ${seat.id}`;
      return null;
    }

    const me = players.find((p) => p.id === action.player);
    if (!me) return "forbidden";

    if (action.type === "appeal") {
      if (
        guessOf(room, me) === null ||
        me.ruling !== null ||
        rightOf(room, me, players) !== false ||
        me.appeal?.spin === room.spin_n
      )
        return "refused";
      const appeal = { spin: room.spin_n, votes: {} };
      await tx`
        UPDATE bingo.player SET appeal = ${tx.json(appeal)} WHERE id = ${me.id}`;
      return null;
    }

    if (action.type === "vote") {
      const asked = players[action.seat];
      if (
        !asked?.appeal ||
        asked === me ||
        appealOf(room, asked, players)?.state !== "open"
      )
        return "refused";
      const appeal = {
        ...asked.appeal,
        votes: { ...asked.appeal.votes, [me.id]: action.vote },
      };
      await tx`
        UPDATE bingo.player SET appeal = ${tx.json(appeal)}
        WHERE id = ${asked.id}`;
      return null;
    }

    if (action.type === "answer") {
      if (!hidden(room)) return "refused";
      await tx`
        UPDATE bingo.player
        SET answer = ${action.text}, answer_spin = ${room.spin_n}, ruling = NULL
        WHERE id = ${me.id}`;
      const waiting = players.some(
        (p) => p !== me && guessOf(room, p) === null,
      );
      // All in: the last seconds start, unless less than that is left.
      if (!waiting)
        await tx`
          UPDATE bingo.room SET reveal_at = least(reveal_at,
            now() + make_interval(secs => ${COUNTDOWN_MS / 1000}))
          WHERE code = ${code}`;
      return null;
    }

    if (action.type === "hurry") {
      if (
        !hidden(room) ||
        room.reveal_in !== null ||
        guessOf(room, me) === null
      )
        return "refused";
      await tx`
        UPDATE bingo.room
        SET reveal_at = now() + make_interval(secs => ${HURRY_MS / 1000})
        WHERE code = ${code}`;
      return null;
    }

    if (
      room.phase !== "playing" ||
      hidden(room) ||
      rightOf(room, me, players) === false ||
      !me.card ||
      !me.marks ||
      !mayMark(me.card, me.marks, me.marked_spin, spinOf(room), action.cell)
    )
      return "refused";
    const marks = me.marks.map((m, i) => m || i === action.cell);
    await tx`
      UPDATE bingo.player SET marks = ${tx.json(marks)}, marked_spin = ${room.spin_n}
      WHERE id = ${me.id}`;
    // The first bingo wins the round, and so does everyone else's in that spin.
    if (
      hasBingo(marks) &&
      !hasBingo(me.marks) &&
      (room.won_spin === null || room.won_spin === room.spin_n)
    ) {
      await tx`
        UPDATE bingo.player SET wins = wins + 1, won_round = ${room.round}
        WHERE id = ${me.id}`;
      await tx`
        UPDATE bingo.room SET won_spin = ${room.spin_n} WHERE code = ${code}`;
    }
    return null;
  });
}

/** The Spotify track of the room's current spin, for the route to start. */
export async function songToPlay(
  sql: Sql,
  code: string,
): Promise<string | null> {
  const [room] = await sql<{ song_id: string | null }[]>`
    SELECT song_id FROM bingo.room WHERE code = ${code}`;
  return room?.song_id ?? null;
}

/** The song did not start: the spin stays, as a colour only. */
export async function dropSong(sql: Sql, code: string): Promise<void> {
  await sql`UPDATE bingo.room SET song_id = NULL WHERE code = ${code}`;
}

/** Whether this signed-in person opened the room. */
export async function isHost(
  sql: Sql,
  code: string,
  email: string,
): Promise<boolean> {
  const [room] = await sql`
    SELECT 1 FROM bingo.room
    WHERE code = ${code} AND host_email = ${email.toLowerCase()}`;
  return room !== undefined;
}
