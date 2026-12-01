import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { isApiPortalHost } from "@/lib/api-portal-host";

function isPublicOnApiPortal(pathname: string): boolean {
  if (pathname === "/") return true;
  if (pathname.startsWith("/api-portal")) return true;
  if (pathname.startsWith("/api/")) return true;
  if (pathname.startsWith("/_next/")) return true;
  if (pathname === "/docs" || pathname.startsWith("/docs/")) return true;
  if (pathname === "/favicon.ico") return true;
  if (pathname.startsWith("/inlift-logo")) return true;
  return false;
}

export function middleware(request: NextRequest) {
  const host = request.headers.get("host");
  if (!isApiPortalHost(host)) return NextResponse.next();

  const { pathname } = request.nextUrl;
  if (isPublicOnApiPortal(pathname)) {
    if (pathname === "/") {
      return NextResponse.redirect(new URL("/api-portal", request.url));
    }
    if (pathname === "/login") {
      return NextResponse.redirect(new URL("/api-portal/login", request.url));
    }
    return NextResponse.next();
  }

  return NextResponse.redirect(new URL("/api-portal", request.url));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:png|jpg|jpeg|webp|svg|ico|gif)$).*)"]
};