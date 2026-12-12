import { NextRequest } from "next/server";
import { backend, sessionToken } from "@/lib/backend";

export async function GET(request: NextRequest) {
  const response = await backend("/api/me", {}, sessionToken(request));
  return Response.json(await response.json(), { status: response.status });
}
