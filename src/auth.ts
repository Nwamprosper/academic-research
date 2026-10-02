import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Facebook from "next-auth/providers/facebook";
import Google from "next-auth/providers/google";
import Twitter from "next-auth/providers/twitter";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { isProviderConfigured, linkOAuthAccount, userIdForAccount } from "@/lib/oauth";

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
const oauthProviders = [
  ...(isProviderConfigured("google") ? [Google] : []),
  ...(isProviderConfigured("facebook") ? [Facebook] : []),
  ...(isProviderConfigured("twitter") ? [Twitter] : []),
];

function isEmailVerified(provider: string, profile: Record<string, unknown> | undefined) {
  if (provider === "google") return profile?.email_verified === true;
  // Facebook only returns confirmed email addresses.
  if (provider === "facebook") return true;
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

        const user = await db.user.findUnique({ where: { email: parsed.data.email } });
        if (!user?.passwordHash) return null;

        const ok = await bcrypt.compare(parsed.data.password, user.passwordHash);
        if (!ok) return null;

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
      return result.ok ? true : `/login?error=${result.error}`;
    },
    async jwt({ token, user, account }) {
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
      return token;
    },
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      return session;
    },
  },
});
