/**
 * Song bingo rooms in Postgres. Every change locks the room's row first, so
 * two requests for one room take turns. Server only. Relative imports only,
 * as in schema.ts.
 */

import type { Sql } from "postgres";
import { dealCard, hasBingo, mayMark, roomCode } from "./card";
import {
  type Action,
  type Card,
  COLORS,
  type Color,
  type Marks,
  type Phase,
  PLAYERS_MAX,
  type RoomView,
  type Spin,
} from "./types";

/** Why a request was turned down: 404, 403 and 409 in the routes. */
export type Refusal = "missing" | "forbidden" | "refused";

type RoomRow = {
  code: string;
  host_email: string;
  phase: Phase;
  spin_n: number;
  spin_color: Color | null;
};
type PlayerRow = {
  id: string;
  name: string;
  card: Card | null;
  marks: Marks | null;
  marked_spin: number | null;
};

const ROOM_HOURS = 24;

const spinOf = (room: RoomRow): Spin | null =>
  room.spin_color ? { n: room.spin_n, color: room.spin_color } : null;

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
): Promise<RoomView | null> {
  const [room] = await sql<RoomRow[]>`
    SELECT code, host_email, phase, spin_n, spin_color
    FROM bingo.room WHERE code = ${code}`;
  if (!room) return null;
  const players = await sql<PlayerRow[]>`
    SELECT id, name, card, marks, marked_spin FROM bingo.player
    WHERE room_code = ${code} ORDER BY joined_at, id`;
  const spin = spinOf(room);
  const mine = players.find((p) => p.id === playerId);
  return {
    code: room.code,
    phase: room.phase,
    host: email !== null && email.toLowerCase() === room.host_email,
    players: players.map((p) => ({
      name: p.name,
      marked: p.marks?.filter(Boolean).length ?? 0,
      bingo: p.marks ? hasBingo(p.marks) : false,
      me: p === mine,
    })),
    spin,
    me:
      mine?.card && mine.marks
        ? {
            card: mine.card,
            marks: mine.marks,
            canMark:
              room.phase === "playing" &&
              spin !== null &&
              mine.marked_spin !== spin.n,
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
      SELECT code, host_email, phase, spin_n, spin_color
      FROM bingo.room WHERE code = ${code} FOR UPDATE`;
    if (!room) return "missing";
    const host = email !== null && email.toLowerCase() === room.host_email;

    if (action.type === "start") {
      if (!host) return "forbidden";
      const players = await tx<{ id: string }[]>`
        SELECT id FROM bingo.player WHERE room_code = ${code}`;
      for (const { id } of players) {
        const card = dealCard();
        await tx`
          UPDATE bingo.player
          SET card = ${tx.json(card)}, marks = ${tx.json(card.map(() => false))},
            marked_spin = NULL
          WHERE id = ${id}`;
      }
      await tx`
        UPDATE bingo.room SET phase = 'playing', spin_color = NULL
        WHERE code = ${code}`;
      return null;
    }

    if (action.type === "spin") {
      if (!host) return "forbidden";
      if (room.phase !== "playing") return "refused";
      const color = COLORS[Math.floor(Math.random() * COLORS.length)] as Color;
      await tx`
        UPDATE bingo.room SET spin_n = spin_n + 1, spin_color = ${color}
        WHERE code = ${code}`;
      return null;
    }

    const players = await tx<PlayerRow[]>`
      SELECT id, name, card, marks, marked_spin FROM bingo.player
      WHERE room_code = ${code} FOR UPDATE`;
    const me = players.find((p) => p.id === action.player);
    if (!me) return "forbidden";
    if (
      room.phase !== "playing" ||
      !me.card ||
      !me.marks ||
      !mayMark(me.card, me.marks, me.marked_spin, spinOf(room), action.cell)
    )
      return "refused";
    const marks = me.marks.map((m, i) => m || i === action.cell);
    await tx`
      UPDATE bingo.player SET marks = ${tx.json(marks)}, marked_spin = ${room.spin_n}
      WHERE id = ${me.id}`;
    return null;
  });
}
