import { NextResponse, type NextRequest } from "next/server";

import { hasAccessSession, requiresAccessPassword, sessionCookie } from "@/lib/access";

export function proxy(request: NextRequest) {
  if (!requiresAccessPassword()) return NextResponse.next();

  const cacheHeaders = { "Cache-Control": "private, no-store" };
  if (request.nextUrl.pathname !== "/login" && !hasAccessSession(request.cookies.get(sessionCookie)?.value)) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 401, headers: cacheHeaders });
    }
    const response = NextResponse.redirect(new URL("/login", request.url));
    response.headers.set("Cache-Control", cacheHeaders["Cache-Control"]);
    return response;
  }

  const response = NextResponse.next();
  response.headers.set("Cache-Control", cacheHeaders["Cache-Control"]);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static/|_next/image$|favicon\\.ico$|apple-icon\\.png$|icon\\.png$|manifest\\.webmanifest$|(?:zezinho-logo|pwa-icon-192|pwa-icon-512|pwa-icon-maskable-512)\\.png$).*)"],
};
