import { NextResponse } from "next/server";
import { parseSuggestion, suggest } from "@/lib/bingo/library";
import { db } from "@/lib/trips/db";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const answer = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: NO_STORE });

// Anyone suggests a song for a list; an admin accepts or rejects it later.
export async function POST(req: Request) {
  const ask = parseSuggestion(await req.json().catch(() => null));
  if (!ask) return answer({ error: "bad suggestion" }, 400);
  if (!(await suggest(await db(), ask)))
    return answer({ error: "not allowed" }, 409);
  return answer({});
}
