import postgres, { type Sql } from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migrate } from "../schema";
import { songOf } from "../songs";
import {
  act,
  createRoom,
  isHost,
  joinRoom,
  songToPlay,
  viewRoom,
} from "../store";
import { GENRES, PLAYERS_MAX, type RoomView } from "../types";

// A throwaway database of its own, as in lib/trips. Never the shared one.
const url = process.env.TEST_DATABASE_URL;
const OWN = "bingo_store_test";

const HOST = "Pascal@x.de";

describe.skipIf(!url)("bingo rooms in Postgres", () => {
  let sql: Sql;
  let code: string;

  const join = async (name: string) => {
    const joined = await joinRoom(sql, code, name);
    if (typeof joined === "string") throw new Error(joined);
    return joined.playerId;
  };
  const view = async (player: string | null, email: string | null = null) =>
    (await viewRoom(sql, code, player, email)) as RoomView;
  const spun = async (player: string) => {
    await act(sql, code, { type: "spin" }, HOST);
    const v = await view(player);
    return { v, color: v.spin?.color };
  };

  beforeAll(async () => {
    const admin = postgres(url ?? "", { max: 1, onnotice: () => {} });
    const [found] =
      await admin`SELECT 1 FROM pg_database WHERE datname = ${OWN}`;
    if (!found) await admin.unsafe(`CREATE DATABASE ${OWN}`);
    await admin.end();
    const own = new URL(url ?? "");
    own.pathname = `/${OWN}`;
    sql = postgres(own.toString(), { max: 3, onnotice: () => {} });
  });

  beforeEach(async () => {
    await sql`DROP SCHEMA IF EXISTS bingo CASCADE`;
    await migrate(sql);
    code = await createRoom(sql, HOST);
  });
  afterAll(() => sql.end());

  it("joins a lobby and shows each player only their own seat", async () => {
    const ana = await join("Ana");
    await join("Ben");
    const v = await view(ana);
    expect(v).toEqual({
      code,
      phase: "lobby",
      host: false,
      players: [
        { name: "Ana", marked: 0, bingo: false, me: true },
        { name: "Ben", marked: 0, bingo: false, me: false },
      ],
      spin: null,
      song: null,
      genres: [...GENRES],
      me: null,
    });
    expect((await view(null)).players.every((p) => !p.me)).toBe(true);
    expect(await viewRoom(sql, "ZZZZ", null, null)).toBeNull();
    expect(await joinRoom(sql, "ZZZZ", "Ana")).toBe("missing");
  });

  it("knows the host by the signed-in email", async () => {
    expect(await isHost(sql, code, "PASCAL@x.de")).toBe(true);
    expect(await isHost(sql, code, "alicia@x.de")).toBe(false);
    expect(await isHost(sql, "ZZZZ", HOST)).toBe(false);
    expect((await view(null, "pascal@x.de")).host).toBe(true);
    expect((await view(null, "alicia@x.de")).host).toBe(false);
    expect((await view(null)).host).toBe(false);
  });

  it("lets only the host start and spin", async () => {
    const ana = await join("Ana");
    expect(await act(sql, code, { type: "spin" }, HOST)).toBe("refused");
    expect(await act(sql, code, { type: "start" }, null)).toBe("forbidden");
    expect(await act(sql, code, { type: "start" }, "ana@x.de")).toBe(
      "forbidden",
    );
    expect(await act(sql, "ZZZZ", { type: "start" }, HOST)).toBe("missing");
    expect(await act(sql, code, { type: "start" }, HOST)).toBeNull();
    expect(await act(sql, code, { type: "spin" }, "ana@x.de")).toBe(
      "forbidden",
    );

    const v = await view(ana);
    expect(v.phase).toBe("playing");
    expect(v.me?.card).toHaveLength(25);
    expect(v.me?.marks).toEqual(Array(25).fill(false));
    expect(v.me?.canMark).toBe(false);

    const { v: after } = await spun(ana);
    expect(after.spin?.n).toBe(1);
    expect(after.me?.canMark).toBe(true);
    await act(sql, code, { type: "spin" }, HOST);
    expect((await view(ana)).spin?.n).toBe(2);
  });

  it("deals a card at once to someone joining a running game", async () => {
    await act(sql, code, { type: "start" }, HOST);
    const late = await join("Late");
    expect((await view(late)).me?.card).toHaveLength(25);
  });

  it("marks one square of the spun colour per spin", async () => {
    const ana = await join("Ana");
    const ben = await join("Ben");
    await act(sql, code, { type: "start" }, HOST);
    const mark = (player: string, cell: number) =>
      act(sql, code, { type: "mark", player, cell }, null);

    expect(await mark(ana, 0)).toBe("refused");

    const { v, color } = await spun(ana);
    const card = v.me?.card ?? [];
    const right = card.indexOf(color as never);
    const wrong = card.findIndex((c) => c !== color);
    expect(await mark(ana, wrong)).toBe("refused");
    expect(await mark(ana, right)).toBeNull();
    const second = card.indexOf(color as never, right + 1);
    expect(await mark(ana, second)).toBe("refused");

    const marked = await view(ana);
    expect(marked.me?.marks[right]).toBe(true);
    expect(marked.me?.canMark).toBe(false);
    expect(marked.players[0]?.marked).toBe(1);
    const seen = await view(ben);
    expect(seen.players[0]).toEqual({
      name: "Ana",
      marked: 1,
      bingo: false,
      me: false,
    });
    expect(JSON.stringify(seen)).not.toContain(ana);
    expect(seen.me?.card).not.toEqual(card);

    // The next spin of the same colour may not mark the same square again.
    let next = await spun(ana);
    while (next.color !== color) next = await spun(ana);
    expect(await mark(ana, right)).toBe("refused");
    expect(await mark(ana, second)).toBeNull();

    expect(await mark("not-a-player", right)).toBe("forbidden");
  });

  it("starts a new round with new cards, no marks and no spin", async () => {
    const ana = await join("Ana");
    await act(sql, code, { type: "start" }, HOST);
    const { v, color } = await spun(ana);
    const cell = v.me?.card.indexOf(color as never) ?? -1;
    await act(sql, code, { type: "mark", player: ana, cell }, null);
    await act(sql, code, { type: "start" }, HOST);
    const fresh = await view(ana);
    expect(fresh.spin).toBeNull();
    expect(fresh.me?.marks).toEqual(Array(25).fill(false));
    expect(fresh.players[0]?.marked).toBe(0);
  });

  it("keeps one mark per spin when two arrive together", async () => {
    const ana = await join("Ana");
    await act(sql, code, { type: "start" }, HOST);
    const { v, color } = await spun(ana);
    const cells = (v.me?.card ?? []).flatMap((c, i) =>
      c === color ? [i] : [],
    );
    const results = await Promise.all(
      cells.map((cell) =>
        act(sql, code, { type: "mark", player: ana, cell }, null),
      ),
    );
    expect(results.filter((r) => r === null)).toHaveLength(1);
    expect((await view(ana)).players[0]?.marked).toBe(1);
  });

  it("turns away a player past PLAYERS_MAX", async () => {
    for (let i = 0; i < PLAYERS_MAX; i++) await join(`P${i}`);
    expect(await joinRoom(sql, code, "One more")).toBe("refused");
  });

  it("clears rooms older than a day when a room opens", async () => {
    await join("Ana");
    await sql`
      UPDATE bingo.room SET created_at = now() - interval '25 hours'
      WHERE code = ${code}`;
    await createRoom(sql, HOST);
    expect(await viewRoom(sql, code, null, null)).toBeNull();
    const [left] = await sql`SELECT count(*)::int AS n FROM bingo.player`;
    expect(left?.n).toBe(0);
  });

  it("keeps the song of a spin from everyone until the host reveals it", async () => {
    const ana = await join("Ana");
    await act(sql, code, { type: "start" }, HOST);
    await act(sql, code, { type: "genres", genres: ["deutsch"] }, HOST);
    expect(await act(sql, code, { type: "reveal" }, HOST)).toBe("refused");
    await act(sql, code, { type: "spin", device: "d" }, HOST);

    const id = (await songToPlay(sql, code)) as string;
    const song = songOf(id);
    for (const v of [
      await view(ana),
      await view(ana, HOST),
      await view(null),
    ]) {
      expect(v.song).toBe("hidden");
      expect(JSON.stringify(v)).not.toContain(id);
      expect(JSON.stringify(v)).not.toContain(song?.title);
    }
    const before = await view(ana);
    expect(before.me?.canMark).toBe(false);
    const cell = (before.me?.card ?? []).indexOf(before.spin?.color as never);
    const mark = () =>
      act(sql, code, { type: "mark", player: ana, cell }, null);
    expect(await mark()).toBe("refused");

    expect(await act(sql, code, { type: "reveal" }, "ana@x.de")).toBe(
      "forbidden",
    );
    expect(await act(sql, code, { type: "reveal" }, HOST)).toBeNull();
    expect((await view(ana)).song).toEqual(song);
    expect(await mark()).toBeNull();
  });

  it("plays from the chosen genres and no song twice", async () => {
    await act(sql, code, { type: "start" }, HOST);
    expect(
      await act(sql, code, { type: "genres", genres: ["oldies"] }, "ana@x.de"),
    ).toBe("forbidden");
    await act(sql, code, { type: "genres", genres: ["oldies"] }, HOST);
    expect((await view(null)).genres).toEqual(["oldies"]);
    const heard = new Set<string>();
    for (let i = 0; i < 12; i++) {
      await act(sql, code, { type: "spin", device: "d" }, HOST);
      heard.add((await songToPlay(sql, code)) as string);
    }
    expect(heard.size).toBe(12);

    await act(sql, code, { type: "spin" }, HOST);
    expect((await view(null)).song).toBeNull();
  });
});
