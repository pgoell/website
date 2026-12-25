import { NextResponse } from "next/server";
import { cleanName } from "@/lib/bingo/card";
import { joinRoom } from "@/lib/bingo/store";
import { db } from "@/lib/trips/db";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

// Take a seat with a name. Anyone with the code may.
export async function POST(
  req: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const body = await req.json().catch(() => null);
  const name = cleanName(body?.name);
  if (!name)
    return NextResponse.json(
      { error: "bad name" },
      { status: 400, headers: NO_STORE },
    );
  const joined = await joinRoom(
    await db(),
    (await params).code.toUpperCase(),
    name,
  );
  if (joined === "missing")
    return NextResponse.json(
      { error: "no such room" },
      { status: 404, headers: NO_STORE },
    );
  if (typeof joined === "string")
    return NextResponse.json(
      { error: "the room is full" },
      { status: 409, headers: NO_STORE },
    );
  return NextResponse.json(joined, { headers: NO_STORE });
}
