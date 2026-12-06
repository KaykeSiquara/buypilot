import { NextResponse, type NextRequest } from "next/server";
import { hasLocale } from "@/i18n/locales";

/**
 * The language choice: remembers it for a year and opens, in that language,
 * the page the person asked for. The choice screen is shown at that page's own
 * address, so the Referer says which page it was.
 */
export function GET(request: NextRequest) {
  const to = request.nextUrl.searchParams.get("to") ?? "";
  if (!hasLocale(to)) return NextResponse.redirect(new URL("/", request.url));
  let path = "";
  try {
    const from = new URL(request.headers.get("referer") ?? "");
    if (from.origin === request.nextUrl.origin && from.pathname !== "/") path = from.pathname + from.search;
  } catch {
    // No Referer, or not a URL: the home page.
  }
  const response = NextResponse.redirect(new URL(`/${to}${path}`, request.url));
  response.cookies.set("lang", to, { path: "/", maxAge: 31_536_000, sameSite: "lax" });
  return response;
}
