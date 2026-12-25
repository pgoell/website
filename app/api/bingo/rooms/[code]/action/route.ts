import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { parseAction } from "@/lib/bingo/card";
import { act, viewRoom } from "@/lib/bingo/store";
import { readSession, SESSION_COOKIE } from "@/lib/trips/auth";
import { db } from "@/lib/trips/db";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

const REFUSED = {
  missing: [404, "no such room"],
  forbidden: [403, "not yours to do"],
  refused: [409, "not allowed now"],
} as const;

// Start, spin or mark. Answers the room as the asker sees it: the marking
// player, or for the host's start and spin the `player` in the query, as in GET.
export async function POST(
  req: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const action = parseAction(await req.json().catch(() => null));
  if (!action)
    return NextResponse.json(
      { error: "bad action" },
      { status: 400, headers: NO_STORE },
    );
  const user = await readSession((await cookies()).get(SESSION_COOKIE)?.value);
  const email = user?.email ?? null;
  const code = (await params).code.toUpperCase();
  const sql = await db();
  const refusal = await act(sql, code, action, email);
  if (refusal) {
    const [status, error] = REFUSED[refusal];
    return NextResponse.json({ error }, { status, headers: NO_STORE });
  }
  const player =
    action.type === "mark"
      ? action.player
      : new URL(req.url).searchParams.get("player");
  return NextResponse.json(await viewRoom(sql, code, player, email), {
    headers: NO_STORE,
  });
}
