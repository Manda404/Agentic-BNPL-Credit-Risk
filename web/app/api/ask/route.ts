import { NextRequest } from "next/server";
import { backend, sessionToken } from "@/lib/backend";

// Several agents and model calls: an answer can take a few minutes.
export const maxDuration = 300;

export async function POST(request: NextRequest) {
  const response = await backend(
    "/api/ask",
    { method: "POST", body: JSON.stringify(await request.json()) },
    sessionToken(request),
  );
  return Response.json(await response.json(), { status: response.status });
}
