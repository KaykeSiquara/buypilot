import { NextResponse, type NextRequest } from "next/server";
import { hasLocale, LOCALES } from "@/i18n/locales";

// Every page lives under /pt or /en. A path without one goes to the language
// the person chose before (the `lang` cookie); on a first visit it shows the
// language choice first, at the same address.
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === "/language" || LOCALES.some((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`))) return;
  const saved = request.cookies.get("lang")?.value;
  const url = request.nextUrl.clone();
  if (saved && hasLocale(saved)) {
    url.pathname = `/${saved}${pathname === "/" ? "" : pathname}`;
    return NextResponse.redirect(url);
  }
  url.pathname = "/language";
  return NextResponse.rewrite(url);
}

export const config = {
  // Not the API, Next's own files or anything with an extension (icons, the model).
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};
