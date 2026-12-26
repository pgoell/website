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
  type Rules,
  SIZE,
  type Spin,
  STARTS,
  VOTES,
  type Vote,
} from "./types";

type Random = () => number;

/** Five squares of each colour, shuffled. */
export function dealCard(random: Random = Math.random): Card {
  const card = COLORS.flatMap((c) => Array<Card[number]>(SIZE).fill(c));
  for (let i = card.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [card[i], card[j]] = [card[j] as Card[number], card[i] as Card[number]];
  }
  return card;
}

export function roomCode(random: Random = Math.random): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++)
    code += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
  return code;
}

const LINES: number[][] = [
  ...Array.from({ length: SIZE }, (_, r) =>
    Array.from({ length: SIZE }, (_, c) => r * SIZE + c),
  ),
  ...Array.from({ length: SIZE }, (_, c) =>
    Array.from({ length: SIZE }, (_, r) => r * SIZE + c),
  ),
  Array.from({ length: SIZE }, (_, i) => i * SIZE + i),
  Array.from({ length: SIZE }, (_, i) => i * SIZE + SIZE - 1 - i),
];

/** How many squares the best line still needs. */
export const toBingo = (marks: Marks): number =>
  Math.min(...LINES.map((line) => line.filter((i) => !marks[i]).length));

/** A full row, column or diagonal. */
export const hasBingo = (marks: Marks): boolean => toBingo(marks) === 0;

/** The colours whose next square makes a bingo; empty unless one is missing. */
export const needs = (card: Card, marks: Marks): Color[] =>
  hasBingo(marks)
    ? []
    : COLORS.filter((color) =>
        LINES.some((line) => {
          const open = line.filter((i) => !marks[i]);
          return open.length === 1 && card[open[0] as number] === color;
        }),
      );

/** The name trimmed, or null when it is empty or longer than NAME_MAX. */
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim();
  return name.length >= 1 && name.length <= NAME_MAX ? name : null;
}

/** Whether the player may mark this square for this spin. */
export function mayMark(
  card: Card,
  marks: Marks,
  markedSpin: number | null,
  spin: Spin | null,
  cell: number,
): boolean {
  return (
    spin !== null &&
    markedSpin !== spin.n &&
    card[cell] === spin.color &&
    marks[cell] === false
  );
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
  const { start, clip, level, closest, joker } = raw as Rules;
  return STARTS.includes(start) &&
    CLIPS.includes(clip) &&
    LEVELS.includes(level) &&
    typeof closest === "boolean" &&
    typeof joker === "boolean"
    ? { start, clip, level, closest, joker }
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
    (b.cell as number) < SIZE * SIZE
  )
    return { type: "mark", player: b.player, cell: b.cell as number };
  return null;
}
