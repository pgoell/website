/**
 * Song bingo rooms in Postgres. Every change locks the room's row first, so
 * two requests for one room take turns. Server only. Relative imports only,
 * as in schema.ts.
 */

import type { Sql, TransactionSql } from "postgres";
import { isRight, yearOf } from "./answer";
import { dealCard, hasBingo, needs, roomCode, sidesOf, teamsOf } from "./card";
import { type Candidate, drawSong } from "./draw";
import { tell } from "./events";
import { hintFor } from "./hint";
import {
  type KnownSong,
  matchingPlaylistSongs,
  playlistView,
} from "./playlist";
import {
  type Action,
  type Appeal,
  CATEGORY,
  type Card,
  COLORS,
  COUNTDOWN_MS,
  type Color,
  type Decades,
  HINTS_MS,
  HURRY_MS,
  type Marks,
  type MyCard,
  type Phase,
  PLAYERS_MAX,
  type PlaylistSong,
  type RoomGenre,
  type RoomPlaylist,
  type RoomView,
  RULES,
  type Rules,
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
  rules: Partial<Rules>;
  song_id: string | null;
  playlist: RoomPlaylist | null;
  spin_song: PlaylistSong | null;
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
    /** How many played. This and `fastest` came later than the rest. */
    of?: number;
    fastest?: { id: string; ms: number } | null;
  }[];
  /** How long ago the song of the spin first played, in milliseconds. */
  playing_ms: number | null;
  double: boolean;
  picker: string | null;
  pick: string | null;
  cover: string | null;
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
  joker: { round: number; spin: number; color: Color } | null;
  team: number | null;
  marked_times: number;
  /** When their guess came, in milliseconds since the song first played. */
  answer_ms: number | null;
};

const ROOM_HOURS = 24;

/** A random start is this far in, in milliseconds: past the intro, with room
 * for the rest of even a short song. */
const RANDOM_START = [20_000, 80_000] as const;

/**
 * Whether `song` is on a list `room` plays from (or on the one a player
 * picked), in a decade that list plays:
 * the list's own decades, or else those for all.
 */
const fits = (list: string) => `EXISTS (
  SELECT 1 FROM bingo.song_genre AS x,
    coalesce(room.decades->'lists'->x.genre_id, room.decades->'all') AS decades
  WHERE x.song_id = song.id
    AND ${list}
    AND (decades = '[]' OR decades @> to_jsonb(song.year / 10 * 10)))`;
const FITS = fits("(room.genres = '[]' OR room.genres ? x.genre_id)");
const FITS_PICK = fits("x.genre_id = room.pick");

/** A room with the song of its spin beside it. */
const ROOM = `
  SELECT code, host_email, phase, spin_n, spin_color, genres, decades, rules,
    song_id, playlist, spin_song, played, round, won_spin, heard, double,
    picker, pick, coalesce(spin_song->>'cover', song.cover) AS cover,
    (extract(epoch FROM now() - play_at) * 1000)::int AS playing_ms,
    coalesce(reveal_at <= now(), false) AS revealed,
    CASE WHEN reveal_at > now()
      THEN (extract(epoch FROM reveal_at - now()) * 1000)::int END AS reveal_in,
    song.title, song.artist, song.year
  FROM bingo.room LEFT JOIN bingo.song ON song.id = room.song_id`;

/** The players of a room with their guesses, in the order they sat down. */
const PLAYERS = `
  SELECT player.id, name, card, marks, marked_spin, marked_times, answer,
    answer_spin, ruling, appeal, wins, won_round, joker, team,
    (extract(epoch FROM answer_at - play_at) * 1000)::int AS answer_ms
  FROM bingo.player JOIN bingo.room ON room.code = room_code`;

const songOf = (room: RoomRow): Song | null =>
  room.spin_song
    ? {
        title: room.spin_song.title,
        artist: room.spin_song.artist,
        year: room.spin_song.year,
      }
    : room.title !== null && room.artist !== null && room.year !== null
      ? { title: room.title, artist: room.artist, year: room.year }
      : null;

const spinOf = (room: RoomRow): Spin | null =>
  room.spin_color ? { n: room.spin_n, color: room.spin_color } : null;

const rulesOf = (room: RoomRow): Rules => ({ ...RULES, ...room.rules });

/** The colour this player guesses and marks: the spin's, or their joker's. */
const colorOf = (room: RoomRow, player: PlayerRow): Color | null =>
  room.spin_color && player.joker?.spin === room.spin_n
    ? player.joker.color
    : room.spin_color;

/** Whether the player may swap the colour of this spin now. */
const mayJoke = (room: RoomRow, player: PlayerRow): boolean =>
  rulesOf(room).joker &&
  room.phase === "playing" &&
  room.spin_color !== null &&
  player.joker?.round !== room.round &&
  (room.song_id ? hidden(room) : player.marked_spin !== room.spin_n);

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
 * Whether the guess is right, once the song shows: the host's ruling first,
 * then a decided appeal, then the checker.
 */
function judged(
  room: RoomRow,
  player: PlayerRow,
  players: PlayerRow[],
): boolean | null {
  const song = room.revealed ? songOf(room) : null;
  const guess = guessOf(room, player);
  const color = colorOf(room, player);
  if (!song || !color) return null;
  if (player.ruling !== null) return player.ruling;
  const appeal = appealOf(room, player, players)?.state;
  if (appeal === "granted") return true;
  return guess !== null && isRight(color, guess, song);
}

/**
 * Whether the player gets the square for being nearest: nobody who had to
 * name the exact year has it. A tie goes to all of them.
 */
function isClosest(
  room: RoomRow,
  player: PlayerRow,
  players: PlayerRow[],
): boolean {
  if (!rulesOf(room).closest || !room.revealed) return false;
  const rivals = players.filter((p) => {
    const color = colorOf(room, p);
    return color && CATEGORY[color] === "year";
  });
  if (rivals.some((p) => judged(room, p, players))) return false;
  const targetYear = songOf(room)?.year ?? null;
  const off = (p: PlayerRow): number => {
    const year = yearOf(guessOf(room, p) ?? "");
    // The host said no to this one.
    return year === null || targetYear === null || p.ruling === false
      ? Number.POSITIVE_INFINITY
      : Math.abs(year - targetYear);
  };
  return (
    rivals.includes(player) &&
    Number.isFinite(off(player)) &&
    off(player) === Math.min(...rivals.map(off))
  );
}

/** Whether the player may mark for this spin's song, once it shows. */
const rightOf = (
  room: RoomRow,
  player: PlayerRow,
  players: PlayerRow[],
): boolean | null =>
  judged(room, player, players) === false
    ? isClosest(room, player, players)
    : judged(room, player, players);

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
function heardBy(room: RoomRow, players: PlayerRow[]): RoomRow["heard"] {
  if (room.spin_color === null || hidden(room)) return room.heard;
  const right = players.filter((p) => gotIt(room, p, players));
  // By a guess of their own, not by a kind vote for none.
  const [first] = right
    .flatMap((p) =>
      guessOf(room, p) !== null && p.answer_ms !== null && p.answer_ms >= 0
        ? { id: p.id, ms: p.answer_ms }
        : [],
    )
    .sort((a, b) => a.ms - b.ms);
  return [
    ...room.heard,
    {
      round: room.round,
      color: room.spin_color,
      song: songOf(room),
      right: right.map((p) => p.id),
      of: players.length,
      fastest: (room.song_id && first) || null,
    },
  ];
}

/** Everyone who shares this player's card, the player included. */
const teamOf = (
  room: RoomRow,
  player: PlayerRow,
  players: PlayerRow[],
): PlayerRow[] =>
  rulesOf(room).teams === 0
    ? [player]
    : players.filter((p) => p.team === player.team);

/** The colours of the squares the player may mark now (`MyCard.open`). */
function openTo(
  room: RoomRow,
  player: PlayerRow,
  players: PlayerRow[],
): Color[] {
  const { card, marks } = player;
  const marked = player.marked_spin === room.spin_n ? player.marked_times : 0;
  if (
    room.phase !== "playing" ||
    room.spin_color === null ||
    hidden(room) ||
    marked >= (room.double ? 2 : 1)
  )
    return [];
  // One right guess in the team is enough, and only for what it was about.
  const earned = teamOf(room, player, players)
    .filter((p) => rightOf(room, p, players) !== false)
    .map((p) => colorOf(room, p));
  return COLORS.filter(
    (color) =>
      earned.includes(color) &&
      card?.some((c, i) => c === color && !marks?.[i]),
  );
}

function markOf(
  room: RoomRow,
  player: PlayerRow,
  players: PlayerRow[],
): "pending" | "done" | null {
  if (room.phase !== "playing" || room.spin_color === null || hidden(room))
    return null;
  const open = openTo(room, player, players).length > 0;
  const marked = player.marked_spin === room.spin_n;
  if (room.song_id !== null) return open ? "pending" : marked ? "done" : null;
  return marked && !open ? "done" : null;
}

/** Whose turn it is to pick: of those furthest behind anyone, not twice running. */
function nextPicker(room: RoomRow, players: PlayerRow[]): string | null {
  const others = players.filter((p) => p.id !== room.picker);
  const from = others.length > 0 ? others : players;
  const count = (p: PlayerRow) => p.marks?.filter(Boolean).length ?? 0;
  const least = Math.min(...from.map(count));
  const behind = from.filter((p) => count(p) === least);
  return behind[Math.floor(Math.random() * behind.length)]?.id ?? null;
}

/** Whether a player may pick the list of the next song now. */
const mayPick = (room: RoomRow): boolean =>
  rulesOf(room).pick &&
  room.phase === "playing" &&
  room.song_id !== null &&
  !hidden(room) &&
  room.playlist === null &&
  room.genres.length !== 1;

/** Counts who got the song of a spin that ends now, for its difficulty. */
async function settle(
  tx: TransactionSql,
  room: RoomRow,
  players: PlayerRow[],
): Promise<void> {
  if (!room.revealed || !songOf(room) || room.spin_song !== null) return;
  for (const color of COLORS) {
    const asked = players.filter((p) => colorOf(room, p) === color);
    if (asked.length === 0) continue;
    const got = asked.filter((p) => judged(room, p, players)).length;
    await tx`
      INSERT INTO bingo.result (song_id, color, asked, got)
      VALUES (${room.song_id}, ${color}, ${asked.length}, ${got})
      ON CONFLICT (song_id, color) DO UPDATE
      SET asked = result.asked + excluded.asked, got = result.got + excluded.got`;
  }
}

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
      SELECT phase, rules FROM bingo.room WHERE code = ${code} FOR UPDATE`;
    if (!room) return "missing";
    const players = await tx<PlayerRow[]>`
      ${tx.unsafe(PLAYERS)} WHERE code = ${code} ORDER BY joined_at, player.id`;
    if (players.length >= PLAYERS_MAX) return "refused";
    const { size, teams } = rulesOf(room);
    const playing = room.phase === "playing";
    const team = playing
      ? (teamsOf([...players.map((p) => p.team), null], teams).at(-1) ?? null)
      : null;
    // Into a team that plays already: its card, as far as it has come.
    const mate =
      team === null ? undefined : players.find((p) => p.team === team);
    const card = playing ? (mate?.card ?? dealCard(size)) : null;
    const marks = card && (mate?.marks ?? card.map(() => false));
    const [row] = await tx<{ id: string }[]>`
      INSERT INTO bingo.player
        (room_code, name, card, marks, team, marked_spin, marked_times)
      VALUES (${code}, ${name}, ${card && tx.json(card)},
        ${marks && tx.json(marks)}, ${team}, ${mate?.marked_spin ?? null},
        ${mate?.marked_times ?? 1})
      RETURNING id`;
    await tell(tx, code);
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
    ${sql.unsafe(PLAYERS)} WHERE code = ${code} ORDER BY joined_at, player.id`;
  // A list without a song has nothing to play.
  const genreList = await sql<RoomGenre[]>`
    SELECT genre.id, name,
      array_agg(DISTINCT year / 10 * 10 ORDER BY year / 10 * 10) AS decades
    FROM bingo.genre
    JOIN bingo.song_genre ON genre_id = genre.id
    JOIN bingo.song ON song.id = song_id
    GROUP BY genre.id ORDER BY genre.created_at, genre.id`;
  let songs = 0;
  let fresh = 0;
  if (room.playlist) {
    const matching = matchingPlaylistSongs(room.playlist, room.decades.all);
    songs = matching.length;
    fresh = matching.filter((s) => !room.played.includes(s.id)).length;
  } else {
    const [fitting] = await sql<{ songs: number; fresh: number }[]>`
      SELECT count(*)::int AS songs,
        (count(*) FILTER (WHERE NOT EXISTS (
          SELECT 1 FROM bingo.host_song AS had
          WHERE had.host_email = room.host_email AND had.song_id = song.id
        )))::int AS fresh
      FROM bingo.song, bingo.room
      WHERE code = ${code} AND ${sql.unsafe(FITS)}`;
    songs = fitting?.songs ?? 0;
    fresh = fitting?.fresh ?? 0;
  }
  const spin = spinOf(room);
  const mine = players.find((p) => p.id === playerId);
  const heard = heardBy(room, players);
  const rules = rulesOf(room);
  // In the lobby those who chose none are shown where they would end up.
  const teams = teamsOf(
    players.map((p) => p.team),
    rules.teams,
  );
  const open = mine ? openTo(room, mine, players) : [];
  const me: MyCard | null =
    mine?.card && mine.marks
      ? {
          card: mine.card,
          marks: mine.marks,
          open,
          color: colorOf(room, mine),
          joker: mayJoke(room, mine),
          answer: room.song_id ? guessOf(room, mine) : null,
        }
      : null;
  const song = songOf(room);
  const waited = rules.hints && hidden(room) ? room.playing_ms : null;
  const step =
    waited === null ? 0 : HINTS_MS.filter((ms) => ms <= waited).length;
  const nextHint = HINTS_MS[step];
  const hintColor = mine ? colorOf(room, mine) : room.spin_color;
  const picker = players.findIndex((p) => p.id === room.picker);
  const seatOf = (id: string) => players.findIndex((p) => p.id === id);
  return {
    code: room.code,
    phase: room.phase,
    host: email !== null && email.toLowerCase() === room.host_email,
    players: players.map((p, i) => ({
      name: p.name,
      team: teams[i] ?? null,
      marked: p.marks?.filter(Boolean).length ?? 0,
      bingo: p.marks ? hasBingo(p.marks, rules.pattern) : false,
      wins: p.wins,
      won: room.round > 0 && p.won_round === room.round,
      points: heard.filter((h) => h.right.includes(p.id)).length,
      me: p === mine,
      answered: hidden(room) && guessOf(room, p) !== null,
      answer:
        room.song_id &&
        (room.revealed ||
          (mine &&
            rules.teams > 0 &&
            room.phase === "playing" &&
            p.team === mine.team))
          ? guessOf(room, p)
          : null,
      right: rightOf(room, p, players),
      closest:
        judged(room, p, players) === false && isClosest(room, p, players),
      joker: p.joker?.spin === room.spin_n ? colorOf(room, p) : null,
      needs: p.card && p.marks ? needs(p.card, p.marks, rules.pattern) : [],
      appeal: appealOf(room, p, players, mine),
      mark: markOf(room, p, players),
    })),
    spin,
    song: !room.song_id ? null : room.revealed ? songOf(room) : "hidden",
    revealIn: hidden(room) ? room.reveal_in : null,
    hint:
      step > 0 && song && hintColor
        ? hintFor(hintColor, song, step, room.spin_n)
        : null,
    hintIn:
      waited !== null && nextHint !== undefined ? nextHint - waited : null,
    cover:
      room.revealed && room.cover
        ? `/api/bingo/rooms/${room.code}/cover?spin=${room.spin_n}`
        : null,
    double: spin !== null && room.double,
    pick:
      mayPick(room) && picker >= 0 ? { seat: picker, genre: room.pick } : null,
    round: room.round,
    // In the lobby the last spin of the round is over too.
    heard: room.heard
      .filter((h) => h.round === room.round)
      .reverse()
      .map(({ color, song: played, right, of, fastest }) => ({
        color,
        song: played,
        right: players.flatMap((p, i) => (right.includes(p.id) ? i : [])),
        all: of !== undefined && of > 0 && right.length === of,
        fastest:
          fastest && seatOf(fastest.id) >= 0
            ? { seat: seatOf(fastest.id), ms: fastest.ms }
            : null,
      })),
    genreList: [...genreList],
    genres: room.genres.length > 0 ? room.genres : genreList.map((g) => g.id),
    decades: room.decades,
    playlist: room.playlist ? playlistView(room.playlist) : null,
    spotifyYear: Boolean(
      room.revealed && room.spin_song && !room.spin_song.known,
    ),
    rules,
    songs,
    fresh,
    me,
    tv: tv
      ? {
          cards: players.map(({ card, marks }) =>
            card && marks ? { card, marks } : null,
          ),
        }
      : null,
  };
}

/** Does a host's or player's action and tells the room, or says why not. */
export async function act(
  sql: Sql,
  code: string,
  action: Action,
  email: string | null,
): Promise<Refusal | null> {
  if (action.type === "react") return react(sql, code, action);
  const refusal = await change(sql, code, action, email);
  if (!refusal) await tell(sql, code);
  return refusal;
}

/** Sends an emoji across every screen in the room. Nothing is kept. */
async function react(
  sql: Sql,
  code: string,
  { player, emoji }: Extract<Action, { type: "react" }>,
): Promise<Refusal | null> {
  const [seat] = await sql<{ name: string }[]>`
    SELECT name FROM bingo.player
    WHERE room_code = ${code} AND id::text = ${player}`;
  if (!seat) return "forbidden";
  await tell(sql, code, { name: seat.name, emoji });
  return null;
}

async function change(
  sql: Sql,
  code: string,
  action: Exclude<Action, { type: "react" }>,
  email: string | null,
): Promise<Refusal | null> {
  return sql.begin(async (tx) => {
    const [room] = await tx<RoomRow[]>`
      ${tx.unsafe(ROOM)} WHERE code = ${code} FOR UPDATE OF room`;
    if (!room) return "missing";
    const host = email !== null && email.toLowerCase() === room.host_email;

    const players = await tx<PlayerRow[]>`
      ${tx.unsafe(PLAYERS)}
      WHERE code = ${code} ORDER BY joined_at, player.id FOR UPDATE OF player`;

    if (action.type === "start") {
      if (!host) return "forbidden";
      const { size, teams } = rulesOf(room);
      const team = teamsOf(
        players.map((p) => p.team),
        teams,
      );
      for (const side of sidesOf(team.map((t) => ({ team: t })))) {
        const card = dealCard(size);
        // The choice of a team outlives a round without teams.
        await tx`
          UPDATE bingo.player
          SET card = ${tx.json(card)}, marks = ${tx.json(card.map(() => false))},
            marked_spin = NULL, team = coalesce(${side.team}, team)
          WHERE id = ANY(${side.seats.map((i) => (players[i] as PlayerRow).id)}::uuid[])`;
      }
      await settle(tx, room, players);
      await tx`
        UPDATE bingo.room
        SET phase = 'playing', spin_color = NULL, song_id = NULL,
          spin_song = NULL, round = round + 1, won_spin = NULL,
          picker = NULL, pick = NULL,
          heard = ${tx.json(heardBy(room, players))}
        WHERE code = ${code}`;
      return null;
    }

    if (action.type === "close") {
      if (!host) return "forbidden";
      await settle(tx, room, players);
      await tx`DELETE FROM bingo.room WHERE code = ${code}`;
      return null;
    }

    if (action.type === "lobby") {
      if (!host) return "forbidden";
      await settle(tx, room, players);
      if (action.keep)
        await tx`
          UPDATE bingo.player SET card = NULL, marks = NULL, marked_spin = NULL
          WHERE room_code = ${code}`;
      else await tx`DELETE FROM bingo.player WHERE room_code = ${code}`;
      // Nobody left who won or got anything: the count starts over.
      await tx`
        UPDATE bingo.room
        SET phase = 'lobby', spin_color = NULL, song_id = NULL,
          spin_song = NULL,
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

    if (action.type === "forget") {
      if (!host) return "forbidden";
      await tx`
        DELETE FROM bingo.host_song WHERE host_email = ${room.host_email}`;
      await tx`UPDATE bingo.room SET played = '[]' WHERE code = ${code}`;
      return null;
    }

    if (action.type === "rules") {
      if (!host) return "forbidden";
      const { pattern, size, teams } = rulesOf(room);
      const rules =
        room.phase === "playing"
          ? { ...action.rules, pattern, size, teams }
          : action.rules;
      await tx`
        UPDATE bingo.room SET rules = ${tx.json({ ...rules })}
        WHERE code = ${code}`;
      return null;
    }

    if (action.type === "genres") {
      if (!host) return "forbidden";
      await tx`
        UPDATE bingo.room SET genres = ${tx.json(action.genres)}, pick = NULL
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
      await settle(tx, room, players);
      const rules = rulesOf(room);
      let song: string | null = null;
      let spinSong: PlaylistSong | null = null;
      if (action.music && room.playlist) {
        const pool = matchingPlaylistSongs(room.playlist, room.decades.all);
        const ids = pool.map((s) => s.id);
        const results =
          ids.length > 0
            ? await tx<{ song_id: string; results: Candidate["results"] }[]>`
                SELECT song_id, json_agg(result) AS results
                FROM bingo.result
                WHERE song_id = ANY(${ids})
                GROUP BY song_id`
            : [];
        const bySong = new Map(results.map((r) => [r.song_id, r.results]));
        song = drawSong(
          pool.map((s) => ({
            id: s.id,
            artist: s.artist,
            year: s.year,
            played: room.played.includes(s.id),
            last: null,
            results: bySong.get(s.id) ?? [],
          })),
          rules.level,
        );
        spinSong = song ? (pool.find((s) => s.id === song) ?? null) : null;
      } else if (action.music) {
        const draw = async (fitting: string) =>
          drawSong(
            await tx<Candidate[]>`
              SELECT id, artist, year, id = ANY(${room.played}) AS played,
                (SELECT to_char(played_at, 'YYYY-MM-DD') FROM bingo.host_song
                  WHERE host_email = room.host_email AND song_id = id) AS last,
                (SELECT coalesce(json_agg(result), '[]') FROM bingo.result
                  WHERE song_id = id) AS results
              FROM bingo.song, bingo.room
              WHERE code = ${code} AND ${tx.unsafe(fitting)}`,
            rules.level,
          );
        // The picked list may have no song from the decades that are left.
        const picked = rules.pick && room.pick ? await draw(FITS_PICK) : null;
        song = picked ?? (await draw(FITS));
      }
      const double =
        rules.double &&
        room.song_id !== null &&
        room.revealed &&
        players.length > 0 &&
        !players.some((p) => gotIt(room, p, players));
      const [from, to] = RANDOM_START;
      const startMs =
        rules.start === "random"
          ? Math.floor(from + Math.random() * (to - from))
          : 0;
      if (song && !spinSong)
        await tx`
          INSERT INTO bingo.host_song (host_email, song_id)
          VALUES (${room.host_email}, ${song})
          ON CONFLICT (host_email, song_id) DO UPDATE SET played_at = now()`;
      await tx`
        UPDATE bingo.room
        SET spin_n = spin_n + 1, spin_color = ${color}, song_id = ${song},
          spin_song = ${spinSong && tx.json(spinSong)},
          reveal_at = NULL, start_ms = ${startMs}, play_at = NULL,
          double = ${double}, pick = NULL,
          picker = ${nextPicker(room, players)},
          played = ${tx.json(song ? [...room.played, song] : room.played)},
          heard = ${tx.json(heardBy(room, players))}
        WHERE code = ${code}`;
      await tx`UPDATE bingo.player SET ruling = NULL WHERE room_code = ${code}`;
      return null;
    }

    // The route starts it.
    if (action.type === "play") {
      if (!host) return "forbidden";
      if (!hidden(room)) return "refused";
      await tx`
        UPDATE bingo.room SET play_at = coalesce(play_at, now())
        WHERE code = ${code}`;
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

    if (action.type === "team") {
      if (room.phase !== "lobby" || action.team >= rulesOf(room).teams)
        return "refused";
      // The others stay where they are shown, or joining someone's team could
      // move them out of it.
      const shown = teamsOf(
        players.map((p) => p.team),
        rulesOf(room).teams,
      );
      for (const [i, p] of players.entries())
        await tx`
          UPDATE bingo.player SET team = ${p === me ? action.team : (shown[i] ?? null)}
          WHERE id = ${p.id}`;
      return null;
    }

    if (action.type === "pick") {
      const mates = teamOf(room, me, players);
      if (!mayPick(room) || !mates.some((p) => p.id === room.picker))
        return "refused";
      if (room.genres.length > 0 && !room.genres.includes(action.genre))
        return "refused";
      await tx`
        UPDATE bingo.room SET pick = ${action.genre} WHERE code = ${code}`;
      return null;
    }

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

    if (action.type === "joker") {
      if (!mayJoke(room, me) || action.color === room.spin_color)
        return "refused";
      const joker = {
        round: room.round,
        spin: room.spin_n,
        color: action.color,
      };
      await tx`
        UPDATE bingo.player SET joker = ${tx.json(joker)}, answer_spin = NULL
        WHERE id = ${me.id}`;
      return null;
    }

    if (action.type === "answer") {
      if (!hidden(room)) return "refused";
      await tx`
        UPDATE bingo.player
        SET answer = ${action.text}, answer_spin = ${room.spin_n}, ruling = NULL,
          answer_at = now()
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

    const color = me.card?.[action.cell];
    if (
      !color ||
      !me.marks ||
      me.marks[action.cell] ||
      !openTo(room, me, players).includes(color)
    )
      return "refused";
    const marks = me.marks.map((m, i) => m || i === action.cell);
    const { pattern } = rulesOf(room);
    const again = me.marked_spin === room.spin_n;
    // The first bingo wins the round, and so does everyone else's in that spin.
    const wins =
      hasBingo(marks, pattern) &&
      !hasBingo(me.marks, pattern) &&
      (room.won_spin === null || room.won_spin === room.spin_n);
    await tx`
      UPDATE bingo.player
      SET marks = ${tx.json(marks)}, marked_spin = ${room.spin_n},
        marked_times = ${again ? me.marked_times + 1 : 1},
        wins = wins + ${wins ? 1 : 0},
        won_round = ${wins ? room.round : tx`won_round`}
      WHERE id = ANY(${teamOf(room, me, players).map((p) => p.id)}::uuid[])`;
    if (wins)
      await tx`
        UPDATE bingo.room SET won_spin = ${room.spin_n} WHERE code = ${code}`;
    return null;
  });
}

/** The Spotify track of the room's current spin, for the route to start. */
export async function songToPlay(
  sql: Sql,
  code: string,
): Promise<{ id: string; startMs: number } | null> {
  const [room] = await sql<{ id: string | null; startMs: number }[]>`
    SELECT song_id AS id, start_ms AS "startMs"
    FROM bingo.room WHERE code = ${code}`;
  return room?.id ? { id: room.id, startMs: room.startMs } : null;
}

/**
 * The song did not start: the spin stays, as a colour only, and the host has
 * not heard it. Once someone has guessed it did start before, so it stays.
 */
export async function dropSong(
  sql: Sql,
  code: string,
  song: string,
): Promise<void> {
  await sql`
    WITH dropped AS (
      UPDATE bingo.room
      SET song_id = NULL, spin_song = NULL,
        played = (
          SELECT coalesce(jsonb_agg(item), '[]'::jsonb)
          FROM jsonb_array_elements_text(played) AS item
          WHERE item <> ${song})
      WHERE code = ${code} AND song_id = ${song} AND NOT EXISTS (
        SELECT 1 FROM bingo.player
        WHERE room_code = code AND answer_spin = spin_n)
      RETURNING host_email)
    DELETE FROM bingo.host_song USING dropped
    WHERE host_song.host_email = dropped.host_email AND song_id = ${song}`;
  await tell(sql, code);
}

/** Whether a song still needs its cover looked up. */
export async function lacksCover(sql: Sql, song: string): Promise<boolean> {
  const [row] = await sql`
    SELECT 1 FROM bingo.song WHERE id = ${song} AND cover IS NULL`;
  return row !== undefined;
}

export async function saveCover(
  sql: Sql,
  song: string,
  url: string,
): Promise<void> {
  await sql`UPDATE bingo.song SET cover = ${url} WHERE id = ${song}`;
}

/** The address of the cover of the room's song, once that is revealed. */
export async function coverOf(sql: Sql, code: string): Promise<string | null> {
  const [room] = await sql<{ cover: string | null }[]>`
    SELECT coalesce(room.spin_song->>'cover', song.cover) AS cover
    FROM bingo.room LEFT JOIN bingo.song ON song.id = song_id
    WHERE code = ${code} AND reveal_at <= now()`;
  return room?.cover ?? null;
}

/** Every song in our curated lists, for matching playlist tracks to original years. */
export async function knownSongs(sql: Sql): Promise<KnownSong[]> {
  const rows = await sql<KnownSong[]>`
    SELECT id, title, artist, year, cover FROM bingo.song`;
  return [...rows];
}

/** Sets or clears the Spotify playlist a room plays from. Host only. */
export async function setPlaylist(
  sql: Sql,
  code: string,
  playlist: RoomPlaylist | null,
  email: string | null,
): Promise<Refusal | null> {
  const refusal = await sql.begin(async (tx) => {
    const [room] = await tx<{ host_email: string }[]>`
      SELECT host_email FROM bingo.room WHERE code = ${code} FOR UPDATE`;
    if (!room) return "missing";
    if (!email || email.toLowerCase() !== room.host_email) return "forbidden";
    const empty: Decades = { all: [], lists: {} };
    await tx`
      UPDATE bingo.room
      SET playlist = ${playlist && tx.json(playlist)},
        decades = ${tx.json(empty)},
        pick = NULL
      WHERE code = ${code}`;
    return null;
  });
  if (!refusal) await tell(sql, code);
  return refusal;
}

/** Whether there is such a room. */
export async function hasRoom(sql: Sql, code: string): Promise<boolean> {
  const [room] = await sql`SELECT 1 FROM bingo.room WHERE code = ${code}`;
  return room !== undefined;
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
