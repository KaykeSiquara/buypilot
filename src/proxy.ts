import { NextResponse, type NextRequest } from "next/server";
import { hasLocale, LOCALES, preferredLocale } from "@/i18n/locales";

// Every page lives under /pt or /en. A path without one goes to the language
// the person chose before (the `lang` cookie) or the browser's first choice.
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (LOCALES.some((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`))) return;
  const saved = request.cookies.get("lang")?.value;
  const locale = saved && hasLocale(saved) ? saved : preferredLocale(request.headers.get("accept-language"));
  request.nextUrl.pathname = `/${locale}${pathname === "/" ? "" : pathname}`;
  return NextResponse.redirect(request.nextUrl);
}

export const config = {
  // Not the API, Next's own files or anything with an extension (icons, the model).
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};
