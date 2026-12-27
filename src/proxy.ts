import { NextResponse, type NextRequest } from "next/server";

import { hasAccessSession, requiresAccessPassword, sessionCookie } from "@/lib/access";
import { generalItemsCookie, showGeneralItemsForCookie } from "@/lib/display-preferences";

export function proxy(request: NextRequest) {
  const passwordRequired = requiresAccessPassword();
  const isRead = request.method === "GET" || request.method === "HEAD";
  const { pathname } = request.nextUrl;
  const cacheHeaders = { "Cache-Control": "private, no-store" };
  if (passwordRequired && pathname !== "/login" && !hasAccessSession(request.cookies.get(sessionCookie)?.value)) {
    if (!isRead) {
      return new Response(null, { status: 401, headers: cacheHeaders });
    }
    return NextResponse.redirect(new URL("/login", request.url), { headers: cacheHeaders });
  }

  const hiddenItems = pathname === "/itens" &&
    !showGeneralItemsForCookie(request.cookies.get(generalItemsCookie)?.value);
  if (isRead && (pathname === "/medicamentos" || hiddenItems)) {
    // Keep Location fragment-free so old #novo-medicamento links retain their target.
    return NextResponse.redirect(new URL("/", request.url), { headers: cacheHeaders });
  }

  return passwordRequired ? NextResponse.next({ headers: cacheHeaders }) : NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static/|_next/image$|favicon\\.ico$|apple-icon\\.png$|icon\\.png$|manifest\\.webmanifest$|(?:zezinho-logo|pwa-icon-192|pwa-icon-512|pwa-icon-maskable-512)\\.png$).*)"],
};
