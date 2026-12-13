import { NextRequest } from "next/server";
import { backend, sessionToken } from "@/lib/backend";

/** The signed-in analyst's conversations, the last active first. */
export async function GET(request: NextRequest) {
  const response = await backend("/api/conversations", {}, sessionToken(request));
  return Response.json(await response.json(), { status: response.status });
}
