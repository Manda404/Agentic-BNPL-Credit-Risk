// Server-only: the Python backend (make web-api-dev) is reached from Next.js, never from the browser.
import "server-only";
import type { NextRequest } from "next/server";

export const SESSION_COOKIE = "bnpl_session";
const BACKEND = process.env.BNPL_BACKEND_URL ?? "http://127.0.0.1:8001";

export function sessionToken(request: NextRequest): string | undefined {
  return request.cookies.get(SESSION_COOKIE)?.value;
}

/** Call the backend; a backend that is down becomes a 503 the page can explain. */
export async function backend(path: string, init: RequestInit = {}, token?: string): Promise<Response> {
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body) headers.set("Content-Type", "application/json");
  try {
    return await fetch(`${BACKEND}${path}`, { ...init, headers, cache: "no-store" });
  } catch {
    return Response.json(
      { detail: "Le service des agents ne répond pas. Lancez make web-api-dev, puis réessayez." },
      { status: 503 },
    );
  }
}
