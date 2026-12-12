import { NextRequest, NextResponse } from "next/server";

// Optimistic check only: the backend verifies the session on every call.
export function proxy(request: NextRequest) {
  if (!request.cookies.has("bnpl_session")) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!login|api|_next|favicon.ico).*)"],
};
