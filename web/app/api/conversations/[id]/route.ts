import { NextRequest } from "next/server";
import { backend, sessionToken } from "@/lib/backend";

type Context = { params: Promise<{ id: string }> };

/** Only a number reaches the backend's path. */
async function path(ctx: Context): Promise<string | null> {
  const { id } = await ctx.params;
  return /^\d{1,18}$/.test(id) ? `/api/conversations/${id}` : null;
}

/** One conversation and its replies, in order. */
export async function GET(request: NextRequest, ctx: Context) {
  const to = await path(ctx);
  if (!to) return Response.json({ detail: "Conversation introuvable." }, { status: 404 });
  const response = await backend(to, {}, sessionToken(request));
  return Response.json(await response.json(), { status: response.status });
}

/** Delete it with its replies; the audit trail keeps its rows. */
export async function DELETE(request: NextRequest, ctx: Context) {
  const to = await path(ctx);
  if (!to) return Response.json({ detail: "Conversation introuvable." }, { status: 404 });
  const response = await backend(to, { method: "DELETE" }, sessionToken(request));
  if (response.status === 204) return new Response(null, { status: 204 });
  return Response.json(await response.json().catch(() => ({})), { status: response.status });
}
