import { NextResponse } from "next/server";
import { REFERRAL_COOKIE, REFERRAL_COOKIE_MAX_AGE } from "@/lib/referrals/cookie";
import { normaliseReferralCode } from "@/lib/referrals/service";

type Context = { params: Promise<{ code: string }> };

/** A referral link: remembers the code in this browser for 30 days and opens the sign-up page. */
export async function GET(request: Request, { params }: Context): Promise<Response> {
  const code = normaliseReferralCode((await params).code);
  const response = NextResponse.redirect(new URL(code ? "/register" : "/pricing", request.url));
  if (code) {
    response.cookies.set(REFERRAL_COOKIE, code, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: REFERRAL_COOKIE_MAX_AGE,
      path: "/",
    });
  }
  response.headers.set("cache-control", "no-store");
  return response;
}
