import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, backend } from "@/lib/backend";

const TWELVE_HOURS = 12 * 3600;

export async function POST(request: NextRequest) {
  const response = await backend("/api/session", {
    method: "POST",
    body: JSON.stringify(await request.json()),
  });
  const body = await response.json();
  if (!response.ok) return NextResponse.json(body, { status: response.status });
  const result = NextResponse.json({ user: body.user });
  result.cookies.set(SESSION_COOKIE, body.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: TWELVE_HOURS,
  });
  return result;
}

export async function DELETE() {
  const result = NextResponse.json({ ok: true });
  result.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  return result;
}
