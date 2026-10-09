import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { isProviderConfigured, linkOAuthAccount, userIdForAccount } from "@/lib/oauth";
import { DEVICE_CHECK_MS, deviceLabel, registerDevice, sessionStillValid } from "@/lib/security/devices";
import { browserId } from "@/lib/security/browser";
import { saltedHash } from "@/lib/security/hash";
import { clearRateHits, isRateLimited, recordRateHit } from "@/lib/security/rate-limit";
import { requestIpHash } from "@/lib/security/request";

const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
  remember: z.enum(["true", "false"]).optional(),
});

const DAY_SECONDS = 24 * 60 * 60;
/** "Remember me" sessions; also the default for sign-up and OAuth. */
export const LONG_SESSION_SECONDS = 30 * DAY_SECONDS;
/** Hard cap for sessions without "Remember me" (the cookie itself also ends with the browser session). */
export const SHORT_SESSION_SECONDS = DAY_SECONDS;

/** Providers without keys are left out, so a missing key can never break sign-in for everyone else. */
const oauthProviders = [...(isProviderConfigured("google") ? [Google] : [])];

function isEmailVerified(provider: string, profile: Record<string, unknown> | undefined) {
  if (provider === "google") return profile?.email_verified === true;
  return false;
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: { strategy: "jwt", maxAge: LONG_SESSION_SECONDS },
  pages: { signIn: "/login", error: "/login" },
  providers: [
    Credentials({
      credentials: { email: {}, password: {}, remember: {} },
      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;
        const { email } = parsed.data;
        const ipHash = await requestIpHash();
        if ((await isRateLimited("loginEmail", email)) || (await isRateLimited("loginIp", ipHash))) {
          console.warn(JSON.stringify({ event: "security.rate_limited", limit: "login" }));
          return null;
        }
        const failed = async () => {
          await Promise.all([recordRateHit("loginEmail", email), recordRateHit("loginIp", ipHash)]);
          return null;
        };

        const user = await db.user.findUnique({ where: { email } });
        if (!user?.passwordHash || user.suspendedAt) return failed();

        const ok = await bcrypt.compare(parsed.data.password, user.passwordHash);
        if (!ok) return failed();
        await clearRateHits("loginEmail", email);

        return { id: user.id, email: user.email, name: user.name, remember: parsed.data.remember !== "false" };
      },
    }),
    ...oauthProviders,
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      if (!account || account.type === "credentials") return true;
      const result = await linkOAuthAccount({
        provider: account.provider,
        providerAccountId: account.providerAccountId,
        email: user.email ?? null,
        emailVerified: isEmailVerified(account.provider, profile as Record<string, unknown> | undefined),
        name: user.name ?? null,
        image: user.image ?? null,
      });
      if (!result.ok) return `/login?error=${result.error}`;
      const suspended = await db.user.findUnique({ where: { id: result.userId }, select: { suspendedAt: true } });
      return suspended?.suspendedAt ? "/login?error=Suspended" : true;
    },
    async jwt({ token, user, account }) {
      // How this session began; a password session ends if the account's password is later removed.
      if (account) token.method = account.type === "credentials" ? "credentials" : account.provider;
      if (account && account.type !== "credentials") {
        // token.sub must be our user id, not the provider's.
        const userId = await userIdForAccount(account.provider, account.providerAccountId);
        if (userId) token.sub = userId;
        else delete token.sub;
      } else if (user?.id) {
        token.sub = user.id;
        if ((user as { remember?: boolean }).remember === false) {
          token.expiresAt = Math.floor(Date.now() / 1000) + SHORT_SESSION_SECONDS;
        }
      }
      // The JWT itself is re-issued with the long maxAge, so short sessions are enforced here.
      if (typeof token.expiresAt === "number" && Date.now() / 1000 > token.expiresAt) return null;
      if (!token.sub) return token;
      if (account || user) {
        const h = await headers().catch(() => null);
        const ip = h?.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
        const device = await registerDevice(token.sub, {
          label: deviceLabel(h?.get("user-agent") ?? null),
          ipHash: ip ? saltedHash(`ip:${ip}`) : null,
          browserId: await browserId(),
        });
        token.deviceKey = device.deviceKey;
        token.sessionVersion = device.sessionVersion;
        token.checkedAt = Date.now();
        return token;
      }
      // Signed out on another device, or "sign out of all devices": checked every few minutes.
      if (typeof token.checkedAt !== "number" || Date.now() - token.checkedAt > DEVICE_CHECK_MS) {
        const valid = await sessionStillValid(
          token.sub,
          typeof token.deviceKey === "string" ? token.deviceKey : undefined,
          typeof token.sessionVersion === "number" ? token.sessionVersion : 0,
        );
        if (!valid) return null;
        token.checkedAt = Date.now();
      }
      return token;
    },
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      if (typeof token.method === "string") session.authMethod = token.method;
      if (typeof token.deviceKey === "string") session.deviceKey = token.deviceKey;
      return session;
    },
  },
});
