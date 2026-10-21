import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { adminRoleFor } from "@/lib/admin/access";
import { ADMIN_COOKIE, ADMIN_MAX_MS, issueAdminToken, readAdminToken } from "@/lib/admin/admin-cookie";
import { getCurrentUser } from "@/lib/session";

/** Admin activity keeps the two-step sign-in alive (30-minute idle limit); the 12-hour limit never moves. */
export async function POST() {
  const user = await getCurrentUser();
  if (!user || !user.emailVerified || !(await adminRoleFor(user.email))) return new NextResponse(null, { status: 404 });
  const jar = await cookies();
  const payload = readAdminToken(jar.get(ADMIN_COOKIE)?.value, user.id);
  if (!payload) return NextResponse.json({ active: false });
  const remaining = Math.max(0, Math.floor((payload.iat + ADMIN_MAX_MS - Date.now()) / 1000));
  jar.set(ADMIN_COOKIE, issueAdminToken(user.id, Date.now(), payload.iat), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: remaining,
  });
  return NextResponse.json({ active: true });
}
