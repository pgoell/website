/**
 * Song bingo rules: cards, room codes, names, bingos and actions. Pure logic,
 * no React. Relative imports only, as in `lib/trips/schema.ts`.
 */

import {
  type Action,
  ANSWER_MAX,
  type Card,
  CLIPS,
  CODE_ALPHABET,
  CODE_LENGTH,
  COLORS,
  type Color,
  type Decades,
  LEVELS,
  type Marks,
  NAME_MAX,
  PATTERNS,
  type Pattern,
  type PlayerView,
  REACTIONS,
  type Reaction,
  type Rules,
  SIZES,
  type Size,
  STARTS,
  TEAMS,
  VOTES,
  type Vote,
} from "./types";

type Random = () => number;

/** `size` by `size` squares, shuffled, with no colour more than one ahead. */
export function dealCard(size: Size = 5, random: Random = Math.random): Card {
  const shuffle = (card: Card): Card => {
    for (let i = card.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [card[i], card[j]] = [card[j] as Color, card[i] as Color];
    }
    return card;
  };
  // On a small card some colours come once more than others: any of them.
  const colors = shuffle([...COLORS]);
  return shuffle(
    Array.from(
      { length: size * size },
      (_, i) => colors[i % colors.length] as Color,
    ),
  );
}

export function roomCode(random: Random = Math.random): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++)
    code += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
  return code;
}

/** The sets of squares that each make a bingo. */
function goals(size: number, pattern: Pattern): number[][] {
  const side = Array.from({ length: size }, (_, i) => i);
  const down = side.map((i) => i * size + i);
  const up = side.map((i) => i * size + size - 1 - i);
  if (pattern === "corners")
    return [[0, size - 1, size * (size - 1), size * size - 1]];
  if (pattern === "cross") return [[...new Set([...down, ...up])]];
  if (pattern === "full")
    return [side.flatMap((r) => side.map((c) => r * size + c))];
  return [
    ...side.map((r) => side.map((c) => r * size + c)),
    ...side.map((c) => side.map((r) => r * size + c)),
    down,
    up,
  ];
}

const goalsOf = (marks: Marks, pattern: Pattern) =>
  goals(Math.sqrt(marks.length), pattern);

/** How many squares are still missing where the fewest are. */
export const toBingo = (marks: Marks, pattern: Pattern = "line"): number =>
  Math.min(
    ...goalsOf(marks, pattern).map(
      (goal) => goal.filter((i) => !marks[i]).length,
    ),
  );

export const hasBingo = (marks: Marks, pattern: Pattern = "line"): boolean =>
  toBingo(marks, pattern) === 0;

/** The colours whose next square makes a bingo; empty unless one is missing. */
export const needs = (
  card: Card,
  marks: Marks,
  pattern: Pattern = "line",
): Color[] =>
  hasBingo(marks, pattern)
    ? []
    : COLORS.filter((color) =>
        goalsOf(marks, pattern).some((goal) => {
          const open = goal.filter((i) => !marks[i]);
          return open.length === 1 && card[open[0] as number] === color;
        }),
      );

/**
 * Everyone's team. Whoever chose one of the `count` teams is in it; the others
 * fill the smallest, in the order they came. With no teams all are null.
 */
export function teamsOf(
  chosen: (number | null)[],
  count: number,
): (number | null)[] {
  const teams = chosen.map((t) => (t !== null && t < count ? t : null));
  if (count === 0) return teams;
  return teams.map((team, i) => {
    if (team !== null) return team;
    const sizes = Array.from(
      { length: count },
      (_, t) => teams.filter((other) => other === t).length,
    );
    teams[i] = sizes.indexOf(Math.min(...sizes));
    return teams[i] as number;
  });
}

/** The seats that share a card: each team that has someone, or each player. */
export function sidesOf(
  players: { team: number | null }[],
): { team: number | null; seats: number[] }[] {
  const sides = new Map<string, { team: number | null; seats: number[] }>();
  players.forEach(({ team }, seat) => {
    const key = team === null ? `seat ${seat}` : `team ${team}`;
    const side = sides.get(key);
    if (side) side.seats.push(seat);
    else sides.set(key, { team, seats: [seat] });
  });
  return [...sides.values()];
}

/** Whether the asker or someone in their team got the song; null before that. */
export const gotIt = (
  players: Pick<PlayerView, "me" | "team" | "right">[],
): boolean | null => {
  const me = players.find((p) => p.me);
  if (!me || me.right === null) return null;
  return (
    me.right ||
    players.some((p) => p.team !== null && p.team === me.team && p.right)
  );
};

/** The name trimmed, or null when it is empty or longer than NAME_MAX. */
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim();
  return name.length >= 1 && name.length <= NAME_MAX ? name : null;
}

const isDecades = (raw: unknown): raw is number[] =>
  Array.isArray(raw) &&
  raw.length <= 30 &&
  raw.every((d) => Number.isInteger(d) && d % 10 === 0);

/** The decades of a body, without lists that choose nothing. */
function decadesOf(raw: unknown): Decades | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { all, lists } = raw as Record<string, unknown>;
  if (!isDecades(all) || typeof lists !== "object" || lists === null)
    return null;
  const own = Object.entries(lists);
  if (own.length > 100 || !own.every(([, d]) => isDecades(d))) return null;
  return { all, lists: Object.fromEntries(own.filter(([, d]) => d.length)) };
}

function rulesOf(raw: unknown): Rules | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { start, clip, level, pattern, size, teams, ...rest } = raw as Rules;
  const { closest, joker, hints, double, pick } = rest;
  return STARTS.includes(start) &&
    CLIPS.includes(clip) &&
    LEVELS.includes(level) &&
    PATTERNS.includes(pattern) &&
    SIZES.includes(size) &&
    TEAMS.includes(teams) &&
    [closest, joker, hints, double, pick].every((v) => typeof v === "boolean")
    ? {
        start,
        clip,
        level,
        closest,
        joker,
        hints,
        double,
        pick,
        pattern,
        size,
        teams,
      }
    : null;
}

/** An action from a request body, or null when it is not one. */
export function parseAction(body: unknown): Action | null {
  if (typeof body !== "object" || body === null) return null;
  const b = body as Record<string, unknown>;
  if (
    b.type === "start" ||
    b.type === "reveal" ||
    b.type === "close" ||
    b.type === "forget"
  )
    return { type: b.type };
  if (b.type === "lobby" && typeof b.keep === "boolean")
    return { type: "lobby", keep: b.keep };
  if (b.type === "kick" && Number.isInteger(b.seat) && (b.seat as number) >= 0)
    return { type: "kick", seat: b.seat as number };
  if (b.type === "spin") return { type: "spin", music: b.music === true };
  if (b.type === "play" && typeof b.device === "string" && b.device)
    return { type: "play", device: b.device };
  if (b.type === "rules") {
    const rules = rulesOf(b.rules);
    return rules && { type: "rules", rules };
  }
  if (
    b.type === "joker" &&
    typeof b.player === "string" &&
    COLORS.includes(b.color as Color)
  )
    return { type: "joker", player: b.player, color: b.color as Color };
  if (
    b.type === "genres" &&
    Array.isArray(b.genres) &&
    b.genres.length > 0 &&
    b.genres.every((g) => typeof g === "string" && g)
  )
    return { type: "genres", genres: [...new Set(b.genres as string[])] };
  if (b.type === "decades") {
    const decades = decadesOf(b.decades);
    return decades && { type: "decades", decades };
  }
  if (
    b.type === "answer" &&
    typeof b.player === "string" &&
    typeof b.text === "string" &&
    b.text.trim().length > 0 &&
    b.text.trim().length <= ANSWER_MAX
  )
    return { type: "answer", player: b.player, text: b.text.trim() };
  if (
    (b.type === "appeal" || b.type === "hurry") &&
    typeof b.player === "string"
  )
    return { type: b.type, player: b.player };
  if (
    b.type === "team" &&
    typeof b.player === "string" &&
    Number.isInteger(b.team) &&
    (b.team as number) >= 0
  )
    return { type: "team", player: b.player, team: b.team as number };
  if (
    b.type === "pick" &&
    typeof b.player === "string" &&
    typeof b.genre === "string"
  )
    return { type: "pick", player: b.player, genre: b.genre };
  if (
    b.type === "react" &&
    typeof b.player === "string" &&
    REACTIONS.includes(b.emoji as Reaction)
  )
    return { type: "react", player: b.player, emoji: b.emoji as Reaction };
  if (
    b.type === "vote" &&
    typeof b.player === "string" &&
    Number.isInteger(b.seat) &&
    (b.seat as number) >= 0 &&
    VOTES.includes(b.vote as Vote)
  )
    return {
      type: "vote",
      player: b.player,
      seat: b.seat as number,
      vote: b.vote as Vote,
    };
  if (
    b.type === "judge" &&
    Number.isInteger(b.seat) &&
    (b.seat as number) >= 0 &&
    typeof b.right === "boolean"
  )
    return { type: "judge", seat: b.seat as number, right: b.right };
  if (
    b.type === "mark" &&
    typeof b.player === "string" &&
    Number.isInteger(b.cell) &&
    (b.cell as number) >= 0 &&
    (b.cell as number) < 25
  )
    return { type: "mark", player: b.player, cell: b.cell as number };
  return null;
}
