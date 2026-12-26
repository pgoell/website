import { listen, type RoomEvent } from "@/lib/bingo/events";
import { hasRoom } from "@/lib/bingo/store";
import { db } from "@/lib/trips/db";

export const dynamic = "force-dynamic";

const BEAT_MS = 25_000;

// Tells a browser the moment something happens in the room, as server-sent
// events. It says only that the room changed; what the asker may see of it
// comes from the room's own GET.
export async function GET(
  req: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const sql = await db();
  const code = (await params).code.toUpperCase();
  if (!(await hasRoom(sql, code)))
    return Response.json({ error: "no such room" }, { status: 404 });

  let end = () => {};
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (text: string) =>
        controller.enqueue(new TextEncoder().encode(text));
      const stop = await listen(sql, code, (event: RoomEvent) =>
        send(
          event
            ? `event: react\ndata: ${JSON.stringify(event)}\n\n`
            : "data: changed\n\n",
        ),
      );
      // Now and then a sign of life, or proxies take the line for dead.
      const beat = setInterval(() => send(": here\n\n"), BEAT_MS);
      end = () => {
        end = () => {};
        clearInterval(beat);
        stop();
      };
      const hangUp = () => {
        end();
        controller.close();
      };
      if (req.signal.aborted) return hangUp();
      req.signal.addEventListener("abort", hangUp, { once: true });
      // Also makes up for what changed before we listened.
      send("data: changed\n\n");
    },
    cancel: () => end(),
  });
  return new Response(body, {
    headers: {
      "Content-Type": "text/event-stream",
      // no-transform: compressing would hold events back.
      "Cache-Control": "no-store, no-transform",
    },
  });
}
