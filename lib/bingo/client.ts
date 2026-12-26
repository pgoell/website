import {
  type Action,
  CODE_ALPHABET,
  CODE_LENGTH,
  type CreateResponse,
  type HostPlaylist,
  type JoinResponse,
  type Library,
  type LibraryAction,
  NAME_MAX,
  type RoomView,
  type SearchResponse,
  type SuggestRequest,
  type TokenResponse,
} from "./types";

const PLAYER_KEY_PREFIX = "bingo.player.";
const NAME_KEY = "bingo.name";
const VOLUME_KEY = "bingo.volume";
const CODE_CHARS = new Set(CODE_ALPHABET);

export class BingoApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "BingoApiError";
    this.status = status;
  }
}

export function normalizeCode(raw: string): string {
  let out = "";
  for (const ch of raw.toUpperCase()) {
    if (CODE_CHARS.has(ch)) {
      out += ch;
      if (out.length >= CODE_LENGTH) break;
    }
  }
  return out;
}

async function readJson<T>(res: Response): Promise<T> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }

  if (!res.ok) {
    const message =
      typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof (body as { error: unknown }).error === "string"
        ? (body as { error: string }).error
        : res.statusText || `HTTP ${res.status}`;
    throw new BingoApiError(res.status, message);
  }

  return body as T;
}

export async function createRoom(): Promise<CreateResponse> {
  const res = await fetch("/api/bingo/rooms", { method: "POST" });
  return readJson<CreateResponse>(res);
}

export async function joinRoom(
  code: string,
  name: string,
): Promise<JoinResponse> {
  const res = await fetch(
    `/api/bingo/rooms/${encodeURIComponent(code.toUpperCase())}/join`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    },
  );
  return readJson<JoinResponse>(res);
}

export async function getRoom(
  code: string,
  playerId?: string | null,
  signal?: AbortSignal,
  tv = false,
): Promise<RoomView> {
  const params = tv
    ? "?tv=1"
    : playerId
      ? `?player=${encodeURIComponent(playerId)}`
      : "";
  const res = await fetch(
    `/api/bingo/rooms/${encodeURIComponent(code.toUpperCase())}${params}`,
    { cache: "no-store", signal },
  );
  return readJson<RoomView>(res);
}

export async function sendAction(
  code: string,
  action: Action,
  playerId?: string | null,
): Promise<RoomView> {
  const params = playerId ? `?player=${encodeURIComponent(playerId)}` : "";
  const res = await fetch(
    `/api/bingo/rooms/${encodeURIComponent(code.toUpperCase())}/action${params}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(action),
    },
  );
  return readJson<RoomView>(res);
}

export async function listHostPlaylists(code: string): Promise<HostPlaylist[]> {
  const res = await fetch(
    `/api/bingo/rooms/${encodeURIComponent(code.toUpperCase())}/playlist`,
    { cache: "no-store" },
  );
  return readJson<HostPlaylist[]>(res);
}

export async function loadRoomPlaylist(
  code: string,
  url: string,
  playerId?: string | null,
): Promise<RoomView> {
  const params = playerId ? `?player=${encodeURIComponent(playerId)}` : "";
  const res = await fetch(
    `/api/bingo/rooms/${encodeURIComponent(code.toUpperCase())}/playlist${params}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    },
  );
  return readJson<RoomView>(res);
}

export async function clearRoomPlaylist(
  code: string,
  playerId?: string | null,
): Promise<RoomView> {
  const params = playerId ? `?player=${encodeURIComponent(playerId)}` : "";
  const res = await fetch(
    `/api/bingo/rooms/${encodeURIComponent(code.toUpperCase())}/playlist${params}`,
    { method: "DELETE" },
  );
  return readJson<RoomView>(res);
}

/** For the host of the room `code`, or without one for an admin on the lists page. */
export async function spotifyToken(code: string | null): Promise<string> {
  const res = await fetch(
    code
      ? `/api/bingo/rooms/${encodeURIComponent(code.toUpperCase())}/spotify`
      : "/api/bingo/songs/spotify",
    { cache: "no-store" },
  );
  return (await readJson<TokenResponse>(res)).token;
}

export async function getLibrary(): Promise<Library> {
  return readJson<Library>(
    await fetch("/api/bingo/songs", { cache: "no-store" }),
  );
}

export async function changeLibrary(action: LibraryAction): Promise<Library> {
  const res = await fetch("/api/bingo/songs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(action),
  });
  return readJson<Library>(res);
}

export async function suggestSong(ask: SuggestRequest): Promise<void> {
  const res = await fetch("/api/bingo/suggestions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(ask),
  });
  await readJson<unknown>(res);
}

export async function searchSongs(q: string): Promise<SearchResponse> {
  const res = await fetch(
    `/api/bingo/songs/search?q=${encodeURIComponent(q)}`,
    { cache: "no-store" },
  );
  return readJson<SearchResponse>(res);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function playerKey(code: string): string {
  return `${PLAYER_KEY_PREFIX}${code.toUpperCase()}`;
}

export function loadPlayerId(code: string): string | null {
  try {
    const raw = localStorage.getItem(playerKey(code));
    return isNonEmptyString(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function savePlayerId(code: string, playerId: string): void {
  if (!isNonEmptyString(playerId)) return;
  try {
    localStorage.setItem(playerKey(code), playerId);
  } catch {
    // localStorage unavailable or full
  }
}

/** The player's volume, 0 to 1. */
export function loadVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_KEY);
    const volume = raw === null ? Number.NaN : Number(raw);
    return volume >= 0 && volume <= 1 ? volume : 0.8;
  } catch {
    return 0.8;
  }
}

export function saveVolume(volume: number): void {
  try {
    localStorage.setItem(VOLUME_KEY, String(volume));
  } catch {
    // localStorage unavailable or full
  }
}

export function loadPlayerName(): string {
  try {
    const raw = localStorage.getItem(NAME_KEY);
    if (!isNonEmptyString(raw)) return "";
    return raw.trim().slice(0, NAME_MAX);
  } catch {
    return "";
  }
}

export function savePlayerName(name: string): void {
  const trimmed = name.trim().slice(0, NAME_MAX);
  if (!trimmed) return;
  try {
    localStorage.setItem(NAME_KEY, trimmed);
  } catch {
    // localStorage unavailable or full
  }
}
