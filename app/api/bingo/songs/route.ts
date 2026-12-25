import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  changeLibrary,
  parseLibraryAction,
  readLibrary,
} from "@/lib/bingo/library";
import { readSession, SESSION_COOKIE } from "@/lib/trips/auth";
import { db } from "@/lib/trips/db";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };
const answer = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: NO_STORE });

const signedIn = async () =>
  (await readSession((await cookies()).get(SESSION_COOKIE)?.value)) !== null;

// The song lists, for anyone to read. Someone signed in is an admin and gets
// the waiting suggestions too.
export async function GET() {
  return answer(await readLibrary(await db(), await signedIn()));
}

// One change to the lists, by an admin; answers them as they are now.
export async function POST(req: Request) {
  if (!(await signedIn())) return answer({ error: "signed out" }, 401);
  const action = parseLibraryAction(await req.json().catch(() => null));
  if (!action) return answer({ error: "bad change" }, 400);
  const sql = await db();
  if (!(await changeLibrary(sql, action)))
    return answer({ error: "not allowed" }, 409);
  return answer(await readLibrary(sql, true));
}
