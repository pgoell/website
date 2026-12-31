import postgres, { type Sql } from "postgres";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { listen } from "../events";
import { migrate } from "../schema";
import list from "../songs.json";
import {
  act,
  coverOf,
  createRoom,
  dropSong,
  isHost,
  joinRoom,
  knownSongs,
  lacksCover,
  saveCover,
  setPlaylist,
  songToPlay as trackToPlay,
  viewRoom,
} from "../store";
import { type Color, PLAYERS_MAX, type RoomView, RULES } from "../types";

// A throwaway database of its own, as in lib/trips. Never the shared one.
const url = process.env.TEST_DATABASE_URL;
const OWN = "bingo_store_test";

const HOST = "Pascal@x.de";

// The lists and songs the database starts with.
const GENRES = [
  { id: "pop", name: "Pop" },
  { id: "rock", name: "Rock" },
  { id: "hiphop", name: "Hip-hop" },
  { id: "dance", name: "Dance" },
  { id: "soul", name: "Soul & Disco" },
  { id: "deutsch", name: "Deutsch" },
  { id: "indie", name: "Indie" },
  { id: "oldies", name: "Oldies" },
];
const decadesOf = (genre: string) =>
  [
    ...new Set(
      list
        .filter((s) => s.genre === genre)
        .map((s) => Math.floor(s.year / 10) * 10),
    ),
  ].sort();
const songOf = (id: string) => {
  const found = list.find((song) => song.id === id);
  return found
    ? { title: found.title, artist: found.artist, year: found.year }
    : null;
};

const songToPlay = async (sql: Sql, code: string) =>
  (await trackToPlay(sql, code))?.id ?? null;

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
    await act(sql, code, { type: "spin", music: false }, HOST);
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

  const seat = {
    team: null,
    marked: 0,
    bingo: false,
    wins: 0,
    won: false,
    points: 0,
    answered: false,
    answer: null,
    right: null,
    closest: false,
    joker: null,
    needs: [],
    appeal: null,
    mark: null,
  };

  it("joins a lobby and shows each player only their own seat", async () => {
    const ana = await join("Ana");
    await join("Ben");
    const v = await view(ana);
    expect(v).toEqual({
      code,
      phase: "lobby",
      host: false,
      players: [
        { ...seat, name: "Ana", me: true },
        { ...seat, name: "Ben", me: false },
      ],
      spin: null,
      song: null,
      revealIn: null,
      hint: null,
      hintIn: null,
      cover: null,
      double: false,
      pick: null,
      round: 0,
      heard: [],
      genreList: GENRES.map((g) => ({
        ...g,
        decades: decadesOf(g.id),
      })),
      genres: GENRES.map((g) => g.id),
      decades: { all: [], lists: {} },
      playlist: null,
      spotifyYear: false,
      rules: RULES,
      songs: list.length,
      fresh: list.length,
      me: null,
      tv: null,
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
    expect(await act(sql, code, { type: "spin", music: false }, HOST)).toBe(
      "refused",
    );
    expect(await act(sql, code, { type: "start" }, null)).toBe("forbidden");
    expect(await act(sql, code, { type: "start" }, "ana@x.de")).toBe(
      "forbidden",
    );
    expect(await act(sql, "ZZZZ", { type: "start" }, HOST)).toBe("missing");
    expect(await act(sql, code, { type: "start" }, HOST)).toBeNull();
    expect(
      await act(sql, code, { type: "spin", music: false }, "ana@x.de"),
    ).toBe("forbidden");

    const v = await view(ana);
    expect(v.phase).toBe("playing");
    expect(v.me?.card).toHaveLength(25);
    expect(v.me?.marks).toEqual(Array(25).fill(false));
    expect(v.me?.open).toEqual([]);

    const { v: after } = await spun(ana);
    expect(after.spin?.n).toBe(1);
    expect(after.me?.open).not.toEqual([]);
    await act(sql, code, { type: "spin", music: false }, HOST);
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
    expect(marked.me?.open).toEqual([]);
    expect(marked.players[0]?.marked).toBe(1);
    const seen = await view(ben);
    expect(seen.players[0]).toEqual({
      ...seat,
      name: "Ana",
      marked: 1,
      points: 1,
      bingo: false,
      me: false,
      mark: "done",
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

  // The countdown is over: no test waits five seconds.
  const pass = () =>
    sql`UPDATE bingo.room SET reveal_at = now() WHERE code = ${code}`;

  it("keeps the song and the guesses from everyone until the reveal", async () => {
    const ana = await join("Ana");
    const ben = await join("Ben");
    await act(sql, code, { type: "start" }, HOST);
    await act(sql, code, { type: "genres", genres: ["deutsch"] }, HOST);
    expect(await act(sql, code, { type: "reveal" }, HOST)).toBe("refused");
    await act(sql, code, { type: "spin", music: true }, HOST);
    const id = (await songToPlay(sql, code)) as string;
    const song = songOf(id);
    const guess = (player: string, text: string) =>
      act(sql, code, { type: "answer", player, text }, null);

    expect(await guess(ana, "my secret guess")).toBeNull();
    for (const v of [
      await view(ben),
      await view(ben, HOST),
      await view(null),
    ]) {
      expect(v.song).toBe("hidden");
      expect(v.revealIn).toBeNull();
      expect(v.players.map((p) => p.answered)).toEqual([true, false]);
      expect(JSON.stringify(v)).not.toContain(id);
      expect(JSON.stringify(v)).not.toContain(song?.title);
      expect(JSON.stringify(v)).not.toContain("my secret guess");
    }
    expect((await view(ana)).me?.answer).toBe("my secret guess");
    expect((await view(ana)).me?.open).toEqual([]);

    expect(await act(sql, code, { type: "reveal" }, "ana@x.de")).toBe(
      "forbidden",
    );
    await pass();
    expect((await view(ben)).song).toEqual(song);
    expect(await guess(ben, "too late")).toBe("refused");
  });

  it("counts down once everyone has guessed, then checks the guesses", async () => {
    const ana = await join("Ana");
    const ben = await join("Ben");
    await act(sql, code, { type: "start" }, HOST);
    await act(sql, code, { type: "spin", music: true }, HOST);
    const song = songOf((await songToPlay(sql, code)) as string);
    const color = (await view(ana)).spin?.color;
    const right =
      color === "yellow"
        ? song?.artist
        : color === "green"
          ? song?.title
          : String(song?.year);
    const guess = (player: string, text: string) =>
      act(sql, code, { type: "answer", player, text }, null);

    await guess(ana, right as string);
    expect((await view(ana)).revealIn).toBeNull();
    await guess(ben, "1901");
    const counting = await view(ana);
    expect(counting.song).toBe("hidden");
    expect(counting.revealIn).toBeGreaterThan(3000);
    expect(await act(sql, code, { type: "reveal" }, HOST)).toBe("refused");

    await pass();
    const shown = await view(ana);
    expect(shown.revealIn).toBeNull();
    expect(shown.players.map((p) => [p.answer, p.right])).toEqual([
      [right, true],
      ["1901", false],
    ]);
    expect(shown.me?.open).not.toEqual([]);
    expect((await view(ben)).me?.open).toEqual([]);
    const cell = (shown.me?.card ?? []).indexOf(color as never);
    const benCell = ((await view(ben)).me?.card ?? []).indexOf(color as never);
    const mark = (player: string, at: number) =>
      act(sql, code, { type: "mark", player, cell: at }, null);
    expect(await mark(ben, benCell)).toBe("refused");
    expect(await mark(ana, cell)).toBeNull();

    // The host overrules the checker.
    expect(
      await act(sql, code, { type: "judge", seat: 1, right: true }, "ben@x.de"),
    ).toBe("forbidden");
    expect(
      await act(sql, code, { type: "judge", seat: 1, right: true }, HOST),
    ).toBeNull();
    expect((await view(ben)).players[1]?.right).toBe(true);
    expect(await mark(ben, benCell)).toBeNull();
  });

  it("lets the others vote, unseen, on an appeal against the checker", async () => {
    const ana = await join("Ana");
    const ben = await join("Ben");
    const cem = await join("Cem");
    await act(sql, code, { type: "start" }, HOST);
    await act(sql, code, { type: "spin", music: true }, HOST);
    const appeal = (player: string) =>
      act(sql, code, { type: "appeal", player }, null);
    const vote = (player: string, seat: number, v: "yes" | "no" | "pass") =>
      act(sql, code, { type: "vote", player, seat, vote: v }, null);
    for (const player of [ana, ben, cem])
      await act(sql, code, { type: "answer", player, text: "1901" }, null);
    expect(await appeal(ana)).toBe("refused");
    await pass();

    expect(await appeal(ana)).toBeNull();
    expect(await appeal(ana)).toBe("refused");
    expect(await vote(ana, 0, "yes")).toBe("refused");
    expect(await vote(ben, 1, "yes")).toBe("refused");
    expect(await vote(ben, 0, "no")).toBeNull();
    expect(await vote(ben, 0, "pass")).toBeNull();

    const open = await view(cem);
    expect(open.players[0]?.appeal).toEqual({
      state: "open",
      cast: 1,
      of: 2,
      mine: null,
    });
    expect((await view(ben)).players[0]?.appeal?.mine).toBe("pass");
    expect(open.players[0]?.right).toBe(false);
    expect(JSON.stringify(open)).not.toContain(ben);

    // Nobody against it: it counts.
    expect(await vote(cem, 0, "pass")).toBeNull();
    const granted = await view(ana);
    expect(granted.players[0]?.appeal?.state).toBe("granted");
    expect(granted.players[0]?.right).toBe(true);
    expect(granted.me?.open).not.toEqual([]);
    expect(await vote(cem, 0, "no")).toBe("refused");

    // More against than for: it does not.
    await appeal(ben);
    await vote(ana, 1, "no");
    await vote(cem, 1, "pass");
    const denied = await view(ben);
    expect(denied.players[1]?.appeal?.state).toBe("denied");
    expect(denied.me?.open).toEqual([]);

    // The host has the last word, and a new spin clears it all.
    await act(sql, code, { type: "judge", seat: 0, right: false }, HOST);
    expect((await view(ana)).players[0]?.right).toBe(false);
    await act(sql, code, { type: "spin", music: true }, HOST);
    expect((await view(ana)).players.map((p) => p.appeal)).toEqual([
      null,
      null,
      null,
    ]);
  });

  it("shows the big screen who got what, and who won the round", async () => {
    const ana = await join("Ana");
    const ben = await join("Ben");
    const tv = () => viewRoom(sql, code, null, null, true);
    expect((await view(ana)).tv).toBeNull();
    await act(sql, code, { type: "start" }, HOST);

    await act(sql, code, { type: "spin", music: true }, HOST);
    const song = songOf((await songToPlay(sql, code)) as string);
    await act(sql, code, { type: "answer", player: ana, text: "x" }, null);
    expect(JSON.stringify(await tv())).not.toContain(song?.title);
    await pass();
    await act(sql, code, { type: "judge", seat: 0, right: true }, HOST);
    expect((await view(ana)).players.map((p) => p.points)).toEqual([1, 0]);

    await act(sql, code, { type: "spin", music: false }, HOST);
    const after = await tv();
    expect(after?.round).toBe(1);
    expect(after?.tv?.cards[0]?.card).toEqual((await view(ana)).me?.card);
    expect(after?.heard).toMatchObject([{ song, right: [0] }]);
    expect(JSON.stringify(after)).not.toContain(ana);

    // Ana and Ben fill their top row in the same spin; both win the round.
    const color = (await view(ana)).spin?.color;
    const row = [color, "pink", "pink", "pink", "pink"];
    const card = [...row, ...Array(20).fill("blue")];
    const marks = card.map((_, i) => i > 0 && i < 5);
    await sql`
      UPDATE bingo.player
      SET card = ${sql.json(card)}, marks = ${sql.json(marks)}`;
    for (const player of [ana, ben])
      expect(
        await act(sql, code, { type: "mark", player, cell: 0 }, null),
      ).toBeNull();
    const won = (await view(ana)).players;
    expect(won.map((p) => [p.wins, p.won, p.points])).toEqual([
      [1, true, 2],
      [1, true, 1],
    ]);

    // A new round keeps the score and starts without a winner.
    await act(sql, code, { type: "lobby", keep: true }, HOST);
    expect((await view(ana)).players[0]).toMatchObject({
      won: true,
      points: 2,
    });
    await act(sql, code, { type: "start" }, HOST);
    expect((await tv())?.heard).toEqual([]);
    expect((await view(ana)).players[0]).toMatchObject({
      wins: 1,
      won: false,
      points: 2,
    });
  });

  it("goes back to the lobby, removes a player and closes", async () => {
    const ana = await join("Ana");
    const ben = await join("Ben");
    await act(sql, code, { type: "start" }, HOST);
    await act(sql, code, { type: "spin", music: false }, HOST);
    for (const action of [
      { type: "lobby", keep: true },
      { type: "kick", seat: 0 },
      { type: "close" },
    ] as const)
      expect(await act(sql, code, action, "ana@x.de")).toBe("forbidden");

    await act(sql, code, { type: "lobby", keep: true }, HOST);
    const lobby = await view(ana);
    expect(lobby.phase).toBe("lobby");
    expect(lobby.spin).toBeNull();
    expect(lobby.me).toBeNull();
    expect(lobby.players.map((p) => p.name)).toEqual(["Ana", "Ben"]);

    expect(await act(sql, code, { type: "kick", seat: 5 }, HOST)).toBe(
      "refused",
    );
    await act(sql, code, { type: "kick", seat: 0 }, HOST);
    expect((await view(ana)).players.map((p) => [p.name, p.me])).toEqual([
      ["Ben", false],
    ]);

    await act(sql, code, { type: "lobby", keep: false }, HOST);
    expect((await view(ben)).players).toEqual([]);

    await act(sql, code, { type: "close" }, HOST);
    expect(await viewRoom(sql, code, null, HOST)).toBeNull();
  });

  it("lets a player with a guess give the others ten seconds", async () => {
    const ana = await join("Ana");
    const ben = await join("Ben");
    await act(sql, code, { type: "start" }, HOST);
    await act(sql, code, { type: "spin", music: true }, HOST);
    const hurry = (player: string) =>
      act(sql, code, { type: "hurry", player }, null);
    const guess = (player: string) =>
      act(sql, code, { type: "answer", player, text: "1901" }, null);

    expect(await hurry(ana)).toBe("refused");
    await guess(ana);
    expect(await hurry(ben)).toBe("refused");
    expect(await hurry(ana)).toBeNull();
    expect(await hurry(ana)).toBe("refused");
    expect((await view(ben)).revealIn).toBeGreaterThan(8000);

    // The last guess still gets in, and cuts the wait to the countdown.
    expect(await guess(ben)).toBeNull();
    const all = await view(ben);
    expect(all.song).toBe("hidden");
    expect(all.revealIn).toBeLessThanOrEqual(5000);
    await pass();
    expect(await hurry(ana)).toBe("refused");
    expect((await view(ben)).players.map((p) => p.answer)).toEqual([
      "1901",
      "1901",
    ]);
  });

  it("lets the host start the countdown before everyone has guessed", async () => {
    await join("Ana");
    await act(sql, code, { type: "start" }, HOST);
    await act(sql, code, { type: "spin", music: true }, HOST);
    expect(await act(sql, code, { type: "reveal" }, HOST)).toBeNull();
    expect((await view(null)).revealIn).toBeGreaterThan(3000);
    await pass();
    expect((await view(null)).players[0]?.right).toBe(false);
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
      await act(sql, code, { type: "spin", music: true }, HOST);
      heard.add((await songToPlay(sql, code)) as string);
    }
    expect(heard.size).toBe(12);

    await act(sql, code, { type: "spin", music: false }, HOST);
    expect((await view(null)).song).toBeNull();
  });

  it("plays from the chosen decades, for all lists or for one", async () => {
    await act(sql, code, { type: "start" }, HOST);
    const decades = (all: number[], lists = {}) =>
      act(sql, code, { type: "decades", decades: { all, lists } }, HOST);
    const count = (fits: (s: (typeof list)[number]) => boolean) =>
      list.filter(fits).length;
    const from = (s: { year: number }, decade: number) =>
      Math.floor(s.year / 10) * 10 === decade;
    expect(
      await act(
        sql,
        code,
        { type: "decades", decades: { all: [], lists: {} } },
        "ana@x.de",
      ),
    ).toBe("forbidden");

    await act(sql, code, { type: "genres", genres: ["pop", "rock"] }, HOST);
    await decades([1980]);
    expect((await view(null)).songs).toBe(
      count((s) => ["pop", "rock"].includes(s.genre) && from(s, 1980)),
    );

    await decades([1980], { rock: [1990] });
    expect((await view(null)).songs).toBe(
      count(
        (s) =>
          (s.genre === "pop" && from(s, 1980)) ||
          (s.genre === "rock" && from(s, 1990)),
      ),
    );
    for (let i = 0; i < 10; i++) {
      await act(sql, code, { type: "spin", music: true }, HOST);
      const id = await songToPlay(sql, code);
      const drawn = list.find((s) => s.id === id);
      expect(drawn && from(drawn, drawn.genre === "pop" ? 1980 : 1990)).toBe(
        true,
      );
    }

    await decades([1900]);
    expect((await view(null)).songs).toBe(0);
  });

  it("draws a song that is on two lists from either", async () => {
    const [song] = await sql<{ id: string }[]>`
      SELECT song_id AS id FROM bingo.song_genre WHERE genre_id = 'pop' LIMIT 1`;
    const id = song?.id as string;
    await sql`DELETE FROM bingo.genre WHERE id = 'rock'`;
    await sql`INSERT INTO bingo.genre (id, name) VALUES ('rock', 'Rock')`;
    await sql`
      INSERT INTO bingo.song_genre (song_id, genre_id) VALUES (${id}, 'rock')`;
    await act(sql, code, { type: "start" }, HOST);
    await act(sql, code, { type: "genres", genres: ["rock"] }, HOST);
    await act(sql, code, { type: "spin", music: true }, HOST);
    expect(await songToPlay(sql, code)).toBe(id);
  });

  const rules = (part: Partial<typeof RULES>) =>
    act(sql, code, { type: "rules", rules: { ...RULES, ...part } }, HOST);
  /** Spins with music, then makes it this colour. */
  const spinTo = async (color: Color) => {
    await act(sql, code, { type: "spin", music: true }, HOST);
    await sql`UPDATE bingo.room SET spin_color = ${color} WHERE code = ${code}`;
    return songOf((await songToPlay(sql, code)) as string) as {
      title: string;
      artist: string;
      year: number;
    };
  };
  const answer = (player: string, text: string | number) =>
    act(sql, code, { type: "answer", player, text: String(text) }, null);

  it("lets the nearest year count when nobody has it, if the rules say so", async () => {
    const ana = await join("Ana");
    const ben = await join("Ben");
    await join("Cem");
    await act(sql, code, { type: "start" }, HOST);
    const rights = async () =>
      (await view(ana)).players.map((p) => [p.right, p.closest]);

    let song = await spinTo("pink");
    await answer(ana, song.year + 2);
    await answer(ben, song.year - 5);
    await pass();
    expect(await rights()).toEqual(Array(3).fill([false, false]));

    await rules({ closest: true });
    expect(await rights()).toEqual([
      [true, true],
      [false, false],
      [false, false],
    ]);
    expect((await view(ana)).me?.open).not.toEqual([]);
    // The host's no stands, and the next one is nearest.
    await act(sql, code, { type: "judge", seat: 0, right: false }, HOST);
    expect(await rights()).toEqual([
      [false, false],
      [true, true],
      [false, false],
    ]);

    // Someone has it, so near is not enough; the other colours stay strict.
    song = await spinTo("pink");
    await answer(ana, song.year + 1);
    await answer(ben, song.year);
    await pass();
    expect((await rights()).map(([right]) => right)).toEqual([
      false,
      true,
      false,
    ]);
    song = await spinTo("blue");
    await answer(ana, song.year + 4);
    await pass();
    expect((await rights())[0]).toEqual([false, false]);
  });

  it("swaps the colour for one player with a joker, once a round", async () => {
    const ana = await join("Ana");
    const ben = await join("Ben");
    await act(sql, code, { type: "start" }, HOST);
    const joker = (player: string, color: Color) =>
      act(sql, code, { type: "joker", player, color }, null);
    let song = await spinTo("green");
    expect(await joker(ana, "yellow")).toBe("refused");

    await rules({ joker: true });
    expect((await view(ana)).me?.joker).toBe(true);
    await answer(ana, "no idea");
    expect(await joker(ana, "green")).toBe("refused");
    expect(await joker(ana, "yellow")).toBeNull();
    const swapped = await view(ana);
    expect(swapped.me).toMatchObject({
      color: "yellow",
      joker: false,
      answer: null,
    });
    expect(swapped.players.map((p) => p.joker)).toEqual(["yellow", null]);

    await answer(ana, song.artist);
    await answer(ben, song.title);
    await pass();
    expect((await view(ana)).players.map((p) => p.right)).toEqual([true, true]);
    const card = (await view(ana)).me?.card ?? [];
    const mark = (color: Color) =>
      act(
        sql,
        code,
        { type: "mark", player: ana, cell: card.indexOf(color) },
        null,
      );
    expect(await mark("green")).toBe("refused");
    expect(await mark("yellow")).toBeNull();

    song = await spinTo("green");
    expect((await view(ana)).me?.color).toBe("green");
    expect(await joker(ana, "blue")).toBe("refused");
    await act(sql, code, { type: "start" }, HOST);
    await spinTo("green");
    expect(await joker(ana, "blue")).toBeNull();
  });

  it("plays songs in the next room that the host has not had", async () => {
    await act(sql, code, { type: "start" }, HOST);
    await act(sql, code, { type: "genres", genres: ["oldies"] }, HOST);
    const { songs, fresh } = await view(null);
    expect(fresh).toBe(songs);
    const half = Math.ceil(songs / 2);
    const drawn = new Set<string | null>();
    const spins = async (n: number) => {
      for (let i = 0; i < n; i++) {
        await act(sql, code, { type: "spin", music: true }, HOST);
        drawn.add(await songToPlay(sql, code));
      }
    };
    await spins(half);
    expect((await view(null)).fresh).toBe(songs - half);
    // Spotify failed: the song is still to come.
    const lost = (await songToPlay(sql, code)) as string;
    await dropSong(sql, code, lost);
    expect((await view(null)).song).toBeNull();
    expect((await view(null)).fresh).toBe(songs - half + 1);
    drawn.delete(lost);

    code = await createRoom(sql, HOST);
    await act(sql, code, { type: "start" }, HOST);
    await act(sql, code, { type: "genres", genres: ["oldies"] }, HOST);
    await spins(songs - half + 1);
    expect(drawn.size).toBe(songs);
    // All had: it starts over instead of falling silent.
    await spins(1);
    expect(await songToPlay(sql, code)).not.toBeNull();

    // Forgotten on request, by the host only.
    expect((await view(null)).fresh).toBe(0);
    expect(await act(sql, code, { type: "forget" }, "ana@x.de")).toBe(
      "forbidden",
    );
    expect(await act(sql, code, { type: "forget" }, HOST)).toBeNull();
    expect((await view(null)).fresh).toBe(songs);

    code = await createRoom(sql, "alicia@x.de");
    await act(sql, code, { type: "genres", genres: ["oldies"] }, "alicia@x.de");
    expect((await view(null)).fresh).toBe(songs);
  });

  it("keeps a song that will not replay once someone has guessed", async () => {
    const ana = await join("Ana");
    await act(sql, code, { type: "start" }, HOST);
    const play = (email: string | null) =>
      act(sql, code, { type: "play", device: "d" }, email);
    expect(await play(HOST)).toBe("refused");
    await spinTo("blue");
    expect(await play("ana@x.de")).toBe("forbidden");
    expect(await play(HOST)).toBeNull();
    await answer(ana, 1990);
    await dropSong(sql, code, (await songToPlay(sql, code)) as string);
    expect((await view(ana)).song).toBe("hidden");
  });

  it("counts once per spin who got a song", async () => {
    const ana = await join("Ana");
    await join("Ben");
    await act(sql, code, { type: "start" }, HOST);
    const song = await spinTo("yellow");
    const id = await songToPlay(sql, code);
    await answer(ana, song.artist);
    await pass();
    await act(sql, code, { type: "lobby", keep: true }, HOST);
    await act(sql, code, { type: "start" }, HOST);
    // Never revealed: says nothing about the song.
    await spinTo("blue");
    await act(sql, code, { type: "close" }, HOST);
    expect([...(await sql`SELECT * FROM bingo.result`)]).toEqual([
      { song_id: id, color: "yellow", asked: 2, got: 1 },
    ]);
  });

  it("starts at a random point only when the rules say so", async () => {
    await act(sql, code, { type: "start" }, HOST);
    await spinTo("blue");
    expect((await trackToPlay(sql, code))?.startMs).toBe(0);
    await rules({ start: "random" });
    await spinTo("blue");
    expect((await trackToPlay(sql, code))?.startMs).toBeGreaterThanOrEqual(
      20_000,
    );
  });

  const reveal = async (song: { year: number }, ...guesses: string[]) => {
    for (const player of guesses) await answer(player, song.year);
    await pass();
  };
  const cellOf = async (player: string, color: Color) => {
    const me = (await view(player)).me;
    return me?.card.findIndex((c, i) => c === color && !me.marks[i]) ?? -1;
  };
  const markOf = async (player: string, color: Color) =>
    act(
      sql,
      code,
      { type: "mark", player, cell: await cellOf(player, color) },
      null,
    );
  const setDown = async (round: Partial<typeof RULES>, ...names: string[]) => {
    await rules(round);
    const ids = [];
    for (const name of names) ids.push(await join(name));
    await act(sql, code, { type: "start" }, HOST);
    return ids as [string, string, string];
  };

  it("makes the song after one nobody got worth two squares", async () => {
    const [ana, ben] = await setDown({}, "Ana", "Ben");
    await spinTo("pink");
    await pass();
    expect((await view(ana)).double).toBe(false);
    const song = await spinTo("pink");
    expect((await view(ana)).double).toBe(true);
    await reveal(song, ana);
    expect(await markOf(ana, "pink")).toBeNull();
    expect((await view(ana)).me?.open).toEqual(["pink"]);
    expect(await markOf(ana, "pink")).toBeNull();
    expect(await markOf(ana, "pink")).toBe("refused");
    expect(await markOf(ben, "pink")).toBe("refused");
    expect((await view(ana)).players[0]?.marked).toBe(2);
    // Someone got it: back to one. And never after a song nobody was asked.
    await spinTo("pink");
    expect((await view(ana)).double).toBe(false);
    await spinTo("pink");
    expect((await view(ana)).double).toBe(false);
    await pass();
    await rules({ double: false });
    await spinTo("pink");
    expect((await view(ana)).double).toBe(false);
  });

  it("gives hints once the song has played a while", async () => {
    const [ana, ben] = await setDown({ joker: true }, "Ana", "Ben");
    const song = await spinTo("pink");
    const decade = Math.floor(song.year / 10) * 10;
    const since = (seconds: number) =>
      sql`UPDATE bingo.room SET play_at = now() - make_interval(secs => ${seconds})`;
    // Not before the song plays.
    expect((await view(ana)).hintIn).toBeNull();
    await act(sql, code, { type: "play", device: "d" }, HOST);
    const first = await view(ana);
    expect(first.hint).toBeNull();
    expect(first.hintIn).toBeGreaterThan(19_000);
    await since(21);
    expect((await view(ana)).hint).toEqual({ from: decade, to: decade + 9 });
    expect((await view(ana)).hintIn).toBeLessThan(20_000);
    // Hearing it again does not start the wait over.
    await act(sql, code, { type: "play", device: "d" }, HOST);
    expect((await view(ana)).hint).not.toBeNull();
    // Each for their own colour; the big screen for the spin's.
    await act(sql, code, { type: "joker", player: ben, color: "yellow" }, null);
    expect((await view(ben)).hint).toMatchObject({
      letters: expect.stringContaining("•"),
    });
    expect((await view(null)).hint).toEqual({ from: decade, to: decade + 9 });
    await since(41);
    expect((await view(ana)).hint).not.toEqual({
      from: decade,
      to: decade + 9,
    });
    expect((await view(ana)).hintIn).toBeNull();
    await rules({ hints: false });
    expect((await view(ana)).hint).toBeNull();
    await rules({});
    await pass();
    expect((await view(ana)).hint).toBeNull();
  });

  it("lets a team share a card, and one right guess earn its square", async () => {
    await rules({ teams: 2 });
    const [ana, ben, cem] = [
      await join("Ana"),
      await join("Ben"),
      await join("Cem"),
    ];
    const teams = async () => (await view(ana)).players.map((p) => p.team);
    const team = (player: string, n: number) =>
      act(sql, code, { type: "team", player, team: n }, null);
    expect(await teams()).toEqual([0, 1, 0]);
    expect(await team(cem, 2)).toBe("refused");
    expect(await team(ben, 0)).toBeNull();
    // Ana stays in the team that Ben joined.
    expect(await teams()).toEqual([0, 0, 0]);
    expect(await team(cem, 1)).toBeNull();
    expect(await teams()).toEqual([0, 0, 1]);
    await act(sql, code, { type: "start" }, HOST);
    expect(await team(ben, 1)).toBe("refused");
    expect((await view(ana)).me?.card).toEqual((await view(ben)).me?.card);
    expect((await view(ana)).me?.card).not.toEqual((await view(cem)).me?.card);

    const song = await spinTo("pink");
    await answer(ana, song.year);
    // Within the team a guess is no secret.
    expect((await view(ben)).players[0]?.answer).toBe(String(song.year));
    expect((await view(cem)).players[0]?.answer).toBeNull();
    await answer(ben, 1901);
    await pass();
    const seen = await view(ben);
    expect(seen.players.map((p) => p.right)).toEqual([true, false, false]);
    expect(seen.me?.open).toEqual(["pink"]);
    expect((await view(cem)).me?.open).toEqual([]);
    expect(await markOf(ben, "pink")).toBeNull();
    expect(await markOf(ana, "pink")).toBe("refused");
    expect((await view(cem)).players.map((p) => p.marked)).toEqual([1, 1, 0]);

    // Someone late takes the card of the smaller team, a bingo wins for all.
    const dan = await join("Dan");
    expect(await teams()).toEqual([0, 0, 1, 1]);
    expect((await view(dan)).me?.card).toEqual((await view(cem)).me?.card);
    const card = (await view(cem)).me?.card ?? [];
    const marks = card.map((_, i) => i > 0 && i < 5);
    await sql`UPDATE bingo.player SET marks = ${sql.json(marks)} WHERE team = 1`;
    const last = card[0] as Color;
    const next = await spinTo(last);
    await answer(
      dan,
      last === "yellow"
        ? next.artist
        : last === "green"
          ? next.title
          : next.year,
    );
    await pass();
    expect(
      await act(sql, code, { type: "mark", player: cem, cell: 0 }, null),
    ).toBeNull();
    expect((await view(ana)).players.map((p) => p.won)).toEqual([
      false,
      false,
      true,
      true,
    ]);

    // The teams hold for the round.
    await rules({ teams: 0, size: 3, hints: false });
    expect((await view(ana)).rules).toMatchObject({
      teams: 2,
      size: 5,
      hints: false,
    });
  });

  it("tells who still has a square to mark for this spin", async () => {
    await rules({ double: false });
    const ana = await join("Ana");
    const ben = await join("Ben");
    const marks = async () => (await view(ana)).players.map((p) => p.mark);
    expect(await marks()).toEqual([null, null]);
    await act(sql, code, { type: "start" }, HOST);

    let song = await spinTo("pink");
    await answer(ana, song.year);
    await answer(ben, 1901);
    expect(await marks()).toEqual([null, null]);
    await pass();
    expect(await marks()).toEqual(["pending", null]);
    expect(await markOf(ana, "pink")).toBeNull();
    expect(await marks()).toEqual(["done", null]);

    song = await spinTo("pink");
    const card = (await view(ana)).me?.card ?? [];
    const full = card.map((c) => c === "pink");
    await sql`UPDATE bingo.player SET marks = ${sql.json(full)} WHERE id = ${ana}`;
    await reveal(song, ana);
    expect((await view(ana)).players[0]?.right).toBe(true);
    expect(await marks()).toEqual([null, null]);
  });

  it("waits for both squares of a double spin", async () => {
    const [ana] = await setDown({}, "Ana", "Ben");
    await spinTo("pink");
    await pass();
    const song = await spinTo("pink");
    await reveal(song, ana);
    const mine = async () => (await view(ana)).players[0]?.mark;
    expect(await mine()).toBe("pending");
    expect(await markOf(ana, "pink")).toBeNull();
    expect(await mine()).toBe("pending");
    expect(await markOf(ana, "pink")).toBeNull();
    expect(await mine()).toBe("done");
  });

  it("marks a team done when one of it marks", async () => {
    const [ana, ben, cem] = await setDown({ teams: 2 }, "Ana", "Ben", "Cem");
    const marks = async () => (await view(ben)).players.map((p) => p.mark);
    expect((await view(ana)).players.map((p) => p.team)).toEqual([0, 1, 0]);
    const song = await spinTo("pink");
    await answer(ana, song.year);
    await answer(ben, 1901);
    await answer(cem, 1901);
    await pass();
    expect(await marks()).toEqual(["pending", null, "pending"]);
    expect(await markOf(cem, "pink")).toBeNull();
    expect(await marks()).toEqual(["done", null, "done"]);
  });

  it("waits for a mark once an appeal or the host lets a guess count", async () => {
    const [ana, ben, cem] = await setDown({}, "Ana", "Ben", "Cem");
    const marks = async () => (await view(cem)).players.map((p) => p.mark);
    await spinTo("pink");
    for (const player of [ana, ben, cem]) await answer(player, 1901);
    await pass();
    expect(await marks()).toEqual([null, null, null]);

    await act(sql, code, { type: "appeal", player: ana }, null);
    const vote = (player: string) =>
      act(sql, code, { type: "vote", player, seat: 0, vote: "yes" }, null);
    await vote(ben);
    expect(await marks()).toEqual([null, null, null]);
    await vote(cem);
    expect(await marks()).toEqual(["pending", null, null]);
    expect(await markOf(ana, "pink")).toBeNull();
    expect(await marks()).toEqual(["done", null, null]);

    await act(sql, code, { type: "judge", seat: 1, right: true }, HOST);
    expect(await marks()).toEqual(["done", "pending", null]);
    expect(await markOf(ben, "pink")).toBeNull();
    expect(await marks()).toEqual(["done", "done", null]);
  });

  it("opens the colour of a teammate's joker to the team", async () => {
    const [ana, ben] = await setDown(
      { teams: 2, joker: true },
      "Ana",
      "Ben",
      "Cem",
    );
    const cem = (await sql`SELECT id FROM bingo.player WHERE name = 'Cem'`)[0]
      ?.id as string;
    const song = await spinTo("green");
    await act(sql, code, { type: "joker", player: cem, color: "pink" }, null);
    await answer(cem, song.year);
    await pass();
    expect((await view(ana)).me?.open).toEqual(["pink"]);
    expect((await view(ben)).me?.open).toEqual([]);
  });

  it("plays other sizes and patterns", async () => {
    const [ana] = await setDown({ size: 3, pattern: "corners" }, "Ana");
    expect((await view(ana)).me?.card).toHaveLength(9);
    const card = ["blue", ...Array(8).fill("pink")];
    const mark = async (corners: number[]) => {
      const marks = card.map((_, i) => corners.includes(i));
      await sql`
        UPDATE bingo.player
        SET card = ${sql.json(card)}, marks = ${sql.json(marks)}`;
      return (await view(ana)).players[0];
    };
    expect(await mark([0, 1, 2])).toMatchObject({ bingo: false, needs: [] });
    expect(await mark([2, 6, 8])).toMatchObject({ needs: ["blue"] });
    const song = await spinTo("blue");
    await reveal(song, ana);
    expect(await markOf(ana, "blue")).toBeNull();
    expect((await view(ana)).players[0]).toMatchObject({
      bingo: true,
      won: true,
      wins: 1,
    });
  });

  it("lets a player who is behind pick the next list", async () => {
    const [ana, ben] = await setDown({ pick: true }, "Ana", "Ben");
    const pick = (player: string, genre: string) =>
      act(sql, code, { type: "pick", player, genre }, null);
    await act(sql, code, { type: "genres", genres: ["pop", "oldies"] }, HOST);
    await sql`
      UPDATE bingo.player SET marks = jsonb_set(marks, '{0}', 'true')
      WHERE id = ${ana}`;
    await spinTo("pink");
    expect((await view(ana)).pick).toBeNull();
    expect(await pick(ben, "oldies")).toBe("refused");
    await pass();
    expect((await view(ana)).pick).toEqual({ seat: 1, genre: null });
    expect(await pick(ana, "oldies")).toBe("refused");
    expect(await pick(ben, "rock")).toBe("refused");
    expect(await pick(ben, "oldies")).toBeNull();
    expect((await view(ana)).pick).toEqual({ seat: 1, genre: "oldies" });
    await spinTo("pink");
    const id = await songToPlay(sql, code);
    expect(list.find((s) => s.id === id)?.genre).toBe("oldies");
    // Not the same player twice running, and one pick holds for one song.
    await pass();
    expect((await view(ana)).pick).toEqual({ seat: 0, genre: null });
  });

  it("keeps the songs of the round for its summary", async () => {
    const [ana, ben] = await setDown({}, "Ana", "Ben");
    const first = await spinTo("pink");
    await act(sql, code, { type: "play", device: "d" }, HOST);
    await answer(ana, first.year);
    await sql`
      UPDATE bingo.player SET answer_at = answer_at + interval '9 seconds'`;
    await answer(ben, first.year);
    await pass();
    expect((await view(ana)).heard).toEqual([]);
    const second = await spinTo("pink");
    await pass();
    await act(sql, code, { type: "lobby", keep: true }, HOST);
    const { heard, round } = await view(ana);
    expect(round).toBe(1);
    expect(heard).toMatchObject([
      { song: second, right: [], all: false, fastest: null },
      { song: first, right: [0, 1], all: true, fastest: { seat: 1 } },
    ]);
    expect(heard[1]?.fastest?.ms).toBeLessThan(5000);
  });

  it("shows the cover only with the song", async () => {
    const [ana] = await setDown({}, "Ana");
    await spinTo("pink");
    const id = (await songToPlay(sql, code)) as string;
    expect(await lacksCover(sql, id)).toBe(true);
    await saveCover(sql, id, "https://i.scdn.co/image/x");
    expect(await lacksCover(sql, id)).toBe(false);
    expect((await view(ana)).cover).toBeNull();
    expect(await coverOf(sql, code)).toBeNull();
    await pass();
    expect((await view(ana)).cover).toBe(
      `/api/bingo/rooms/${code}/cover?spin=1`,
    );
    expect(await coverOf(sql, code)).toBe("https://i.scdn.co/image/x");
  });

  it("tells whoever listens that the room changed, and sends emojis", async () => {
    const heard: unknown[] = [];
    const stop = await listen(sql, code, (event) => heard.push(event));
    const ana = await join("Ana");
    await vi.waitFor(() => expect(heard).toEqual([null]));
    const react = (player: string) =>
      act(sql, code, { type: "react", player, emoji: "🔥" }, null);
    expect(await react("nobody")).toBe("forbidden");
    expect(await react(ana)).toBeNull();
    await act(sql, code, { type: "start" }, "ana@x.de");
    await act(sql, code, { type: "start" }, HOST);
    await vi.waitFor(() =>
      expect(heard).toEqual([null, { name: "Ana", emoji: "🔥" }, null]),
    );
    stop();
    await act(sql, code, { type: "start" }, HOST);
    await new Promise((done) => setTimeout(done, 100));
    expect(heard).toHaveLength(3);
  });

  it("plays from a Spotify playlist instead of our lists", async () => {
    const ana = await join("Ana");
    const ben = await join("Ben");
    const playlist = {
      id: "3cEYpjA9oz9GiPac4AsH4n",
      name: "Party Mix",
      songs: [
        {
          id: "playlistTrack111111111",
          title: "Unknown Gem",
          artist: "The Band",
          year: 1984,
          cover: "https://i.scdn.co/image/gem",
          known: false,
        },
        {
          id: "playlistTrack222222222",
          title: "Curated Hit",
          artist: "Famous Act",
          year: 1999,
          cover: "https://i.scdn.co/image/hit",
          known: true,
        },
      ],
    };

    expect(await knownSongs(sql)).toHaveLength(list.length);
    expect(await setPlaylist(sql, "ZZZZ", playlist, HOST)).toBe("missing");
    expect(await setPlaylist(sql, code, playlist, "ana@x.de")).toBe(
      "forbidden",
    );
    expect(await setPlaylist(sql, code, playlist, HOST)).toBeNull();

    const lobby = await view(ana);
    expect(lobby.playlist).toEqual({
      id: playlist.id,
      name: "Party Mix",
      decades: [1980, 1990],
      known: 1,
      total: 2,
    });
    expect(lobby.songs).toBe(2);
    expect(lobby.fresh).toBe(2);
    // Track titles stay hidden until spun and revealed.
    expect(JSON.stringify(lobby)).not.toContain("Unknown Gem");

    // Decade filter applies to the playlist, and pick stays off.
    await rules({ closest: true, pick: true });
    await act(
      sql,
      code,
      { type: "decades", decades: { all: [1980], lists: {} } },
      HOST,
    );
    expect((await view(ana)).songs).toBe(1);
    expect((await view(ana)).fresh).toBe(1);

    await act(sql, code, { type: "start" }, HOST);
    await act(sql, code, { type: "spin", music: true }, HOST);
    await sql`UPDATE bingo.room SET spin_color = 'pink' WHERE code = ${code}`;
    expect(await songToPlay(sql, code)).toBe("playlistTrack111111111");
    expect((await view(ana)).fresh).toBe(0);
    expect((await view(ana)).spotifyYear).toBe(false);
    expect(await coverOf(sql, code)).toBeNull();

    // Closest year works against the playlist track's year, and no FK error on settle.
    await answer(ana, 1986);
    await answer(ben, 1995);
    await pass();
    const revealed = await view(ana);
    expect(revealed.song).toEqual({
      title: "Unknown Gem",
      artist: "The Band",
      year: 1984,
    });
    expect(revealed.spotifyYear).toBe(true);
    expect(revealed.cover).toBe(`/api/bingo/rooms/${code}/cover?spin=1`);
    expect(await coverOf(sql, code)).toBe("https://i.scdn.co/image/gem");
    expect(revealed.pick).toBeNull();
    expect(revealed.players.map((p) => [p.right, p.closest])).toEqual([
      [true, true],
      [false, false],
    ]);

    // Switching back to our lists keeps the revealed spin intact and restores lists.
    expect(await setPlaylist(sql, code, null, HOST)).toBeNull();
    const back = await view(ana);
    expect(back.playlist).toBeNull();
    expect(back.song).toEqual({
      title: "Unknown Gem",
      artist: "The Band",
      year: 1984,
    });
    expect(back.songs).toBe(list.length);

    // Settling a playlist spin does not pollute bingo.result or bingo.host_song.
    await act(sql, code, { type: "spin", music: false }, HOST);
    expect([...(await sql`SELECT * FROM bingo.result`)]).toEqual([]);
    expect([...(await sql`SELECT * FROM bingo.host_song`)]).toEqual([]);

    // Dropping a playlist song before any guess restores its freshness.
    await setPlaylist(sql, code, playlist, HOST);
    await act(sql, code, { type: "forget" }, HOST);
    expect((await view(ana)).fresh).toBe(2);
    await act(sql, code, { type: "spin", music: true }, HOST);
    const id = (await songToPlay(sql, code)) as string;
    expect((await view(ana)).fresh).toBe(1);
    await dropSong(sql, code, id);
    expect((await view(ana)).fresh).toBe(2);
  });
});
