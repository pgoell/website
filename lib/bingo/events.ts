/**
 * What happens in a room, told to everyone who looks at it. Postgres carries
 * it (LISTEN and NOTIFY), so it reaches every process of the site. Server
 * only. Relative imports only, as in schema.ts.
 */

import type { Sql, TransactionSql } from "postgres";
import type { ReactEvent } from "./types";

const CHANNEL = "bingo_room";

/** Null: the room changed, ask for it again. */
export type RoomEvent = ReactEvent | null;
type Listener = (event: RoomEvent) => void;

const listeners = new Map<string, Set<Listener>>();
let listening: Promise<unknown> | undefined;

export async function tell(
  sql: Sql | TransactionSql,
  code: string,
  event: RoomEvent = null,
): Promise<void> {
  await sql`SELECT pg_notify(${CHANNEL}, ${JSON.stringify({ code, event })})`;
}

/** Calls `heard` on every event of the room, until the answer is called. */
export async function listen(
  sql: Sql,
  code: string,
  heard: Listener,
): Promise<() => void> {
  // One connection for all rooms, which postgres.js opens again when it drops.
  // Whatever was said meanwhile is lost, so then every room is looked at anew.
  listening ??= sql
    .listen(
      CHANNEL,
      (raw) => {
        const said = JSON.parse(raw) as { code: string; event: RoomEvent };
        for (const each of listeners.get(said.code) ?? []) each(said.event);
      },
      () => {
        for (const room of listeners.values())
          for (const each of room) each(null);
      },
    )
    .catch((err) => {
      listening = undefined;
      throw err;
    });
  await listening;
  const room = listeners.get(code) ?? new Set();
  listeners.set(code, room.add(heard));
  return () => {
    room.delete(heard);
    if (room.size === 0 && listeners.get(code) === room) listeners.delete(code);
  };
}
