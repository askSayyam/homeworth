import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic route guard (Next 16 "proxy", formerly middleware): anonymous
 * visitors are sent to /login before any private page renders. The real
 * check is the JWT on every API call; this only avoids a flash of the app.
 */
export function proxy(request: NextRequest) {
  if (!request.cookies.get("hw_session")) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/app/:path*", "/admin/:path*"],
};
