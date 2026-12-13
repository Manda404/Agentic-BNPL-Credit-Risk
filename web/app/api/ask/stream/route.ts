import { NextRequest } from "next/server";
import { backend, sessionToken } from "@/lib/backend";

// The backend stops a live question after 240 s; this leaves it room to say so.
export const maxDuration = 300;

/** The agents' steps as they happen (server-sent events), passed through unbuffered.
 * The browser leaving aborts the backend request, which stops the agents' work. */
export async function POST(request: NextRequest) {
  const upstream = await backend(
    "/api/ask/stream",
    { method: "POST", body: JSON.stringify(await request.json()), signal: request.signal },
    sessionToken(request),
  );
  if (!upstream.ok || !upstream.body) {
    return Response.json(await upstream.json(), { status: upstream.status });
  }
  return new Response(upstream.body, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
      Connection: "keep-alive",
    },
  });
}
