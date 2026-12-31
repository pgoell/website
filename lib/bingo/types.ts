/**
 * Song bingo, played together: a host opens a room, the others join with its
 * code, everyone gets a card of coloured squares, and each spin picks the
 * colour, which is the thing to guess about the song that plays next.
 *
 * This file is the contract between the server (`lib/bingo/store.ts`,
 * `app/api/bingo/`) and the browser (`components/bingo/`).
 */

export const COLORS = ["blue", "pink", "yellow", "green", "purple"] as const;
export type Color = (typeof COLORS)[number];

/** What a colour asks for. */
export const CATEGORY = {
  blue: "yearRange", // the release year, three years either way
  pink: "year", // the exact release year
  yellow: "artist",
  green: "title", // the exact song name
  purple: "decade", // 70s, 80s, ...
} as const satisfies Record<Color, string>;
export type Category = (typeof CATEGORY)[Color];

/** A card is a square of this many squares a side, as evenly coloured as it goes. */
export const SIZES = [3, 4, 5] as const;
export type Size = (typeof SIZES)[number];
/** The squares, row by row. */
export type Card = Color[];
/** What makes a bingo: five in a line, the corners, both diagonals, all. */
export const PATTERNS = ["line", "corners", "cross", "full"] as const;
export type Pattern = (typeof PATTERNS)[number];
/** How many teams; 0 is everyone for themselves. */
export const TEAMS = [0, 2, 3, 4, 5, 6] as const;
/** One flag per square of the card, in the same order. */
export type Marks = boolean[];

export const CODE_LENGTH = 4;
/** Room codes: capital letters without the ones that read alike (no I, O). */
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export const NAME_MAX = 20;
export const PLAYERS_MAX = 20;
export const ANSWER_MAX = 60;
/** How long everyone waits between the last guess and the reveal. */
export const COUNTDOWN_MS = 5000;
/** How long the others have once a player with a guess hurries them. */
export const HURRY_MS = 10000;
/** How long a song has played when each of its hints comes. */
export const HINTS_MS = [20000, 40000] as const;
/** What a player can send across every screen in the room. */
export const REACTIONS = ["😂", "🔥", "👏", "😱", "❤️", "🙈"] as const;
export type Reaction = (typeof REACTIONS)[number];

/** A list of songs to play from, kept in the database (`bingo.genre`). */
export interface Genre {
  id: string;
  name: string;
}

/** A song of the list, as shown once the host reveals it. */
export interface Song {
  title: string;
  artist: string;
  /** The year it first came out. */
  year: number;
}

/**
 * The decades a room plays from, as their first years. No entry means every
 * decade. A list with an entry of its own goes by that instead of `all`.
 */
export interface Decades {
  all: number[];
  lists: Record<string, number[]>;
}

/** A list as a room offers it, with the decades it has songs from. */
export interface RoomGenre extends Genre {
  decades: number[];
}

/** A track from a Spotify playlist loaded into a room. */
export interface PlaylistSong extends Song {
  id: string;
  cover: string | null;
  /** True when our lists know the song, so its year is the original one. */
  known: boolean;
}

/** A Spotify playlist stored on a room instead of our lists. */
export interface RoomPlaylist {
  id: string;
  name: string;
  songs: PlaylistSong[];
}

/** What everyone in the room sees about the loaded Spotify playlist. */
export interface PlaylistView {
  id: string;
  name: string;
  /** Every decade that has at least one song in this playlist. */
  decades: number[];
  /** How many of its songs matched our lists for their original year. */
  known: number;
  /** How many playable songs were loaded from the playlist. */
  total: number;
}

/** One of the host's own Spotify playlists, for one-tap picking. */
export interface HostPlaylist {
  id: string;
  name: string;
  tracks: number;
}

export const STARTS = ["beginning", "random"] as const;
/** Seconds a song plays before the reveal; 0 is as long as it takes. */
export const CLIPS = [0, 10, 5, 2] as const;
export const LEVELS = ["mixed", "easy", "hard"] as const;
export type Level = (typeof LEVELS)[number];

/** How a room plays, as the host sets it. */
export interface Rules {
  /** Where in the song it starts. */
  start: (typeof STARTS)[number];
  clip: (typeof CLIPS)[number];
  /** Which songs, by how often people got them right so far. */
  level: Level;
  /** When nobody has the exact year, the nearest guess counts. */
  closest: boolean;
  /** Once a round each player may guess another colour than the spin's. */
  joker: boolean;
  /** While a song goes unguessed, hints come at `HINTS_MS`. */
  hints: boolean;
  /** After a song nobody got, the next one is worth two squares. */
  double: boolean;
  /** After each song, one player who is behind picks the list of the next. */
  pick: boolean;
  /** These three hold for a whole round, so they change only in the lobby. */
  pattern: Pattern;
  size: Size;
  /**
   * A team shares one card. Everyone in it guesses, and one right guess is
   * enough for the team's square.
   */
  teams: (typeof TEAMS)[number];
}
export const RULES: Rules = {
  start: "beginning",
  clip: 0,
  level: "mixed",
  closest: false,
  joker: false,
  hints: true,
  double: true,
  pick: false,
  pattern: "line",
  size: 5,
  teams: 0,
};

export type Phase = "lobby" | "playing";

/** The spin everyone sees. `n` counts up, so a new spin is a new `n`. */
export interface Spin {
  n: number;
  color: Color;
}

export const VOTES = ["yes", "no", "pass"] as const;
/** A vote on an appeal: let the guess count, do not, or no opinion. */
export type Vote = (typeof VOTES)[number];

/**
 * A player asks the others to let a guess count that the checker called
 * wrong. Every other player votes, and nobody sees who voted what. It is
 * decided once all have voted: granted unless more say no than yes.
 */
export interface Appeal {
  state: "open" | "granted" | "denied";
  /** How many of the other players have voted, and how many there are. */
  cast: number;
  of: number;
  /** The asker's own vote on it. */
  mine: Vote | null;
}

/** A player as the others see them. */
export interface PlayerView {
  name: string;
  /** Their team, from 0, or null when everyone plays alone. */
  team: number | null;
  /** How many squares they have marked. */
  marked: number;
  /** Their card has what the rules ask for (`Pattern`). */
  bingo: boolean;
  /** Rounds won in this room, and whether the current one is among them. */
  wins: number;
  won: boolean;
  /** Songs they got right in this room; without music, squares marked. */
  points: number;
  /** True for the player who asked. */
  me: boolean;
  /** They have typed a guess for the song of this spin. */
  answered: boolean;
  /** Their guess, once the song is revealed; their team sees it before. */
  answer: string | null;
  /**
   * Whether the guess is right, once the song is revealed: the host's
   * ruling, else a decided appeal, else the checker's verdict, else being
   * nearest to the exact year where that counts.
   */
  right: boolean | null;
  /** It is right only because nobody was nearer to the year. */
  closest: boolean;
  /** The colour they swapped this spin's for, with their joker. */
  joker: Color | null;
  /** One square short of a bingo: the colours that would bring it. */
  needs: Color[];
  /** Their appeal against the checker for this spin. */
  appeal: Appeal | null;
  /** Whether they still need to mark a square for this spin, or already did. */
  mark: "pending" | "done" | null;
}

/**
 * The asking player's card, which a team has in common. Null in the lobby,
 * before cards are dealt.
 */
export interface MyCard {
  card: Card;
  marks: Marks;
  /**
   * The colours of the squares they may mark now. Empty before a spin, while
   * its song is still hidden, after a wrong guess, and once all squares it is
   * worth are marked. In a team, the colours its right guesses were for.
   */
  open: Color[];
  /** The colour they guess and mark for this spin, joker included. */
  color: Color | null;
  /** They may play their joker on this spin. */
  joker: boolean;
  /** Their own guess for the song of this spin. */
  answer: string | null;
}

/** What only the big screen shows, which everyone looks at anyway. */
export interface TvView {
  /** Every player's card, in the order of `players`. Null in the lobby. */
  cards: ({ card: Card; marks: Marks } | null)[];
}

/** A spin that is over. */
export interface Heard {
  color: Color;
  /** Null for a spin without music. */
  song: Song | null;
  /** The seats of those who got it. */
  right: number[];
  /** Nobody who played then missed it. */
  all: boolean;
  /** The first right guess: whose, and how long after the song began. */
  fastest: { seat: number; ms: number } | null;
}

/**
 * Help with the song that plays, for the colour the asker guesses: the shape
 * of a name ("B••••• J•••"), or the years it is from, both included.
 */
export type Hint = { letters: string } | { from: number; to: number };

/**
 * `GET /api/bingo/rooms/{code}?player={playerId}`: the room as one player
 * sees it. Asked for on every event of the room, and polled every 1.5 seconds
 * while there is no event stream. 404 `{ error }` when there is no such
 * room. `player` is optional: without it (or with an unknown id) `me` is null.
 * With `tv=1`, for the big screen, `tv` is filled in; otherwise it is null.
 */
export interface RoomView {
  code: string;
  phase: Phase;
  /** The asker is signed in as the person who opened the room. */
  host: boolean;
  players: PlayerView[];
  spin: Spin | null;
  /**
   * The song of this spin: "hidden" while it plays and nobody may know it,
   * the song once it is revealed, null when the spin came without music.
   */
  song: Song | "hidden" | null;
  /**
   * Milliseconds until the hidden song is revealed, while the countdown
   * runs: it starts when every player has guessed or the host says so.
   */
  revealIn: number | null;
  /** The latest hint for the hidden song, and milliseconds until the next. */
  hint: Hint | null;
  hintIn: number | null;
  /** Where the cover of the revealed song is, on this site. */
  cover: string | null;
  /** This spin is worth two squares, because nobody got the last song. */
  double: boolean;
  /**
   * Who picks the list of the next song, by seat, and what they picked. Null
   * until the song is revealed, and where the rules do not have it.
   */
  pick: { seat: number; genre: string | null } | null;
  /** Counts the rounds dealt; 0 before the first. */
  round: number;
  /** The spins of this round that are over, latest first. */
  heard: Heard[];
  /** Every song list there is, and the ids of those the host plays from. */
  genreList: RoomGenre[];
  genres: string[];
  decades: Decades;
  /** A Spotify playlist the room plays from instead of our lists, if set. */
  playlist: PlaylistView | null;
  /** True once revealed when the song's year came unverified from Spotify. */
  spotifyYear: boolean;
  rules: Rules;
  /** How many songs fit the chosen lists (or playlist) and decades. */
  songs: number;
  /** How many of those have not been played yet (for lists, by this host). */
  fresh: number;
  me: MyCard | null;
  tv: TvView | null;
}

/**
 * `POST /api/bingo/rooms`: open a room. Signed-in people only (401
 * otherwise). No body. Answers `{ code }`.
 */
export interface CreateResponse {
  code: string;
}

/**
 * `POST /api/bingo/rooms/{code}/join` with `{ name }`: take a seat. Answers
 * `{ playerId }`, a secret the browser keeps in localStorage and sends with
 * every later call. Joining a game that already plays deals a card at once,
 * or shares that of the smallest team.
 * 400 on a bad name, 409 when the room is full.
 */
export interface JoinRequest {
  name: string;
}
export interface JoinResponse {
  playerId: string;
}

/**
 * `POST /api/bingo/rooms/{code}/action?player={playerId}`. Answers the new
 * `RoomView` for the asker (`player` as in the GET).
 *
 * - `start` (host): deal a card to every player and begin.
 * - `lobby` (host): end the round and go back to the lobby, where people can
 *   join and the lists can change. With `keep` the players stay seated;
 *   without it every seat is cleared and everyone joins again.
 * - `kick` (host): remove the player in seat `seat`. They can join again.
 * - `close` (host): end the room for good. Answers 404, as every later call
 *   does.
 * - `genres` (host): the genres to play from, at least one.
 * - `decades` (host): the decades to play from, for all lists and per list.
 * - `rules` (host): how the room plays. While a round plays, its pattern, card
 *   size and teams stay as they were.
 * - `team` (a player, in the lobby of a room with teams): join this team.
 * - `pick` (the player whose turn it is, or their team, until the next spin):
 *   the next song comes from this list.
 * - `react` (a player): send an emoji across every screen. It is not kept:
 *   whoever listens to the room's events gets it, once.
 * - `spin` (host, while playing): pick a colour at random. With `music` also
 *   pick a song of the chosen genres and decades, one the host has not played
 *   before while there are any (`draw.ts`).
 * - `forget` (host): forget which songs the host has played, in this room and
 *   all before, so every song may come again.
 * - `play` (host, while the song is hidden): start it on `device`, the id of
 *   the Spotify player in the host's browser, from the point it was given.
 *   Sent when the dial rests, and again to hear it once more. 502 when Spotify
 *   does not start it; before the first guess the spin then stands without a
 *   song.
 * - `joker` (a player, once a round, where the rules have it and the song is
 *   hidden, or without a song before they mark): guess `color` instead of the
 *   colour of the spin. A guess already sent is gone.
 * - `answer` (a player, while the song is hidden): their guess, which they
 *   may change until the reveal. The last player's guess starts the
 *   countdown.
 * - `hurry` (a player who has guessed, while no countdown runs): give the
 *   others ten seconds more. They can guess until it ends.
 * - `reveal` (host): start the countdown now, whoever has not guessed.
 * - `judge` (host, once revealed): overrule the checker, and any appeal, for
 *   the player in seat `seat` (their place in `players`).
 * - `appeal` (a player, once revealed, whose guess the checker called wrong):
 *   ask the others to let it count. Once per spin.
 * - `vote` (another player, while that appeal is open): their vote on the
 *   appeal of the player in seat `seat`. It can be changed until all voted.
 * - `mark` (a player, while playing): mark square `cell`, counted from 0.
 *   Allowed when it is not marked yet and has one of the colours open to them
 *   (`MyCard.open`). Without a song players judge themselves.
 *
 * 403 when the asker may not do it, 409 when the rules forbid it.
 */
export type Action =
  | { type: "start" }
  | { type: "lobby"; keep: boolean }
  | { type: "kick"; seat: number }
  | { type: "close" }
  | { type: "genres"; genres: string[] }
  | { type: "decades"; decades: Decades }
  | { type: "rules"; rules: Rules }
  | { type: "forget" }
  | { type: "spin"; music: boolean }
  | { type: "play"; device: string }
  | { type: "joker"; player: string; color: Color }
  | { type: "reveal" }
  | { type: "answer"; player: string; text: string }
  | { type: "judge"; seat: number; right: boolean }
  | { type: "hurry"; player: string }
  | { type: "team"; player: string; team: number }
  | { type: "pick"; player: string; genre: string }
  | { type: "react"; player: string; emoji: Reaction }
  | { type: "appeal"; player: string }
  | { type: "vote"; player: string; seat: number; vote: Vote }
  | { type: "mark"; player: string; cell: number };

/**
 * `GET /api/bingo/rooms/{code}/events`: server-sent events, for as long as
 * someone looks at the room. An unnamed event says that the room changed, so
 * ask for it again; `react` carries an emoji as JSON.
 */
export interface ReactEvent {
  name: string;
  emoji: Reaction;
}

export interface ApiError {
  error: string;
}

/**
 * `GET /api/bingo/rooms/{code}/spotify`: a Spotify access token for the
 * player in the host's browser. The host of this room only (403 otherwise);
 * 503 without Spotify keys. `GET /api/bingo/songs/spotify` answers the same
 * to anyone signed in, for listening on the lists page.
 */
export interface TokenResponse {
  token: string;
}

export const GENRE_NAME_MAX = 30;

/** A song as the editor shows it. `id` is its Spotify track id. */
export interface LibrarySong extends Song {
  id: string;
  /** The lists it is on, at least one. */
  genres: string[];
  /** How many players had to guess it in a game, and how many got it. */
  asked: number;
  got: number;
}

/** A song someone wants on a list, waiting for an admin. */
export interface Suggestion extends Song {
  /** Its number, for accepting or rejecting it. */
  n: number;
  /** The Spotify track id. */
  id: string;
  /** The lists it was suggested for, those that are still there. */
  genres: string[];
  /** Who suggested it, in their own words. */
  by: string;
}

export const SUGGESTIONS_MAX = 200;

/**
 * `GET /api/bingo/songs`: every list and every song, for the page at
 * `/games/bingo/songs`, which anyone may read. `admin` is true for someone
 * signed in, who may change the lists and gets the waiting suggestions.
 */
export interface Library {
  admin: boolean;
  genres: Genre[];
  songs: LibrarySong[];
  /** Empty for someone who is not an admin. */
  suggestions: Suggestion[];
  /** The rejected ones, latest first. Also empty for everyone else. */
  rejected: Suggestion[];
}

/**
 * `POST /api/bingo/songs`: change the lists. Signed-in people only (401
 * otherwise). Answers the new `Library`.
 * 409 when the rules forbid it (a list of that name, a list that is gone, a
 * song the lists have as another Spotify track).
 *
 * - `addSong`: put a Spotify track on the list `genre`. `year` is the year
 *   the song first came out, which Spotify often gets wrong. A track the
 *   lists know already keeps its title, artist and year.
 * - `editSong`: correct its title, artist or year, on every list at once.
 * - `listSong`: put a song on one more list (`on`), or take it off one. A
 *   song taken off its last list is gone.
 * - `acceptSuggestion`: put suggestion `n` on the lists `genres`, with the
 *   title, artist and year as the admin corrected them.
 * - `acceptSuggestions`: accept these as they are. One that the lists have by
 *   now as another track, or that has no list left, stays waiting.
 * - `rejectSuggestion`: say no. The song is kept as rejected, and nobody
 *   can suggest it again.
 * - `restoreSuggestion`: let a rejected one wait again.
 * - `addGenre`: a new, empty list.
 * - `renameGenre`.
 * - `removeGenre`: the list, and the songs that were on no other.
 */
export type LibraryAction =
  | ({ type: "addSong"; id: string; genre: string } & Song)
  | ({ type: "editSong"; id: string } & Song)
  | { type: "listSong"; id: string; genre: string; on: boolean }
  | ({ type: "acceptSuggestion"; n: number; genres: string[] } & Song)
  | { type: "acceptSuggestions"; ns: number[] }
  | { type: "rejectSuggestion"; n: number }
  | { type: "restoreSuggestion"; n: number }
  | { type: "addGenre"; name: string }
  | { type: "renameGenre"; id: string; name: string }
  | { type: "removeGenre"; id: string };

/**
 * `GET /api/bingo/songs/search?q=`: tracks on Spotify for the words typed,
 * each with the year of the album it sits on, as a first guess. Signed-in
 * people only (403 otherwise), because Spotify allows few searches. A pasted
 * link to a Spotify track finds that track, for anyone and also while Spotify
 * refuses searches. 429 when people who are not signed in look up too
 * many, or when Spotify has had enough of us.
 */
export type SearchResponse = (Song & { id: string })[];

/**
 * `POST /api/bingo/suggestions`: anyone suggests a Spotify track for a list.
 * Answers `{}`. 409 when it breaks a rule (`rules.ts`), the song is on that
 * list, suggested already or was rejected, or too many suggestions wait.
 */
export interface SuggestRequest extends Song {
  /** The Spotify track id. */
  id: string;
  genre: string;
  /** The suggester's name. */
  by: string;
}
