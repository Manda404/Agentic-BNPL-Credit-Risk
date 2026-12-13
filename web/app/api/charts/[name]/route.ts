import { NextRequest } from "next/server";
import { backend, sessionToken } from "@/lib/backend";

export async function GET(request: NextRequest, ctx: { params: Promise<{ name: string }> }) {
  const { name } = await ctx.params;
  const response = await backend(`/api/charts/${encodeURIComponent(name)}`, {}, sessionToken(request));
  if (!response.ok) return new Response(null, { status: response.status });
  return new Response(response.body, {
    headers: { "Content-Type": "application/json", "Cache-Control": "private, max-age=3600" },
  });
}
