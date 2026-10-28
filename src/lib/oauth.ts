import "server-only";
import { db } from "@/lib/db";
import { sendWelcomeEmail } from "@/lib/email/send";
import { formatName } from "@/lib/format-name";
import { OAUTH_PROVIDERS, type OAuthProviderId } from "@/lib/oauth-providers";
import { attachReferralFromCookie } from "@/lib/referrals/cookie";

const ENV_PREFIX: Record<OAuthProviderId, string> = {
  google: "AUTH_GOOGLE",
};

export function isProviderConfigured(id: OAuthProviderId) {
  const prefix = ENV_PREFIX[id];
  return Boolean(process.env[`${prefix}_ID`] && process.env[`${prefix}_SECRET`]);
}

export function providerAvailability() {
  return Object.fromEntries(OAUTH_PROVIDERS.map((p) => [p.id, isProviderConfigured(p.id)])) as Record<
    OAuthProviderId,
    boolean
  >;
}

type OAuthIdentity = {
  provider: string;
  providerAccountId: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  image: string | null;
};

export type LinkResult = { ok: true; userId: string } | { ok: false; error: "OAuthAccountNotLinked" };

/**
 * Finds or creates the user for an OAuth identity. An existing user is linked only through a
 * provider-verified email; an unverified email is never stored, so it cannot claim someone's address.
 * Linking to an account whose email was never verified clears its password and pending tokens first.
 */
export async function linkOAuthAccount(identity: OAuthIdentity): Promise<LinkResult> {
  const { provider, providerAccountId } = identity;
  const linked = await db.account.findUnique({
    where: { provider_providerAccountId: { provider, providerAccountId } },
    select: { userId: true },
  });
  if (linked) {
    // The provider has just proved the address again.
    if (identity.emailVerified) await db.user.updateMany({ where: { id: linked.userId, reverifyRequiredAt: { not: null } }, data: { reverifyRequiredAt: null } });
    return { ok: true, userId: linked.userId };
  }

  const email = identity.email?.trim().toLowerCase() || null;
  const verifiedEmail = identity.emailVerified ? email : null;

  if (verifiedEmail) {
    const user = await db.user.findUnique({ where: { email: verifiedEmail } });
    if (user && !user.emailVerified) {
      // Anyone can register an email/password account for an address they do not own. The provider has
      // just proved ownership, so the unverified registrant loses password access and any pending links
      // before the identity is linked.
      const now = new Date();
      await db.$transaction(async (tx) => {
        await tx.verificationToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: now } });
        await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: now } });
        await tx.user.update({
          where: { id: user.id },
          data: {
            passwordHash: null,
            emailVerified: now,
            ...(!user.image && identity.image ? { image: identity.image } : {}),
          },
        });
        await tx.account.create({ data: { userId: user.id, provider, providerAccountId } });
      });
      await sendWelcomeEmail(user.id);
      return { ok: true, userId: user.id };
    }
    if (user) {
      await db.account.create({ data: { userId: user.id, provider, providerAccountId } });
      if (!user.image && identity.image) await db.user.update({ where: { id: user.id }, data: { image: identity.image } });
      return { ok: true, userId: user.id };
    }
  } else if (email && (await db.user.findUnique({ where: { email }, select: { id: true } }))) {
    return { ok: false, error: "OAuthAccountNotLinked" };
  }

  const user = await db.user.create({
    data: {
      name: formatName(identity.name) || verifiedEmail?.split("@")[0] || "Researcher",
      email: verifiedEmail,
      emailVerified: verifiedEmail ? new Date() : null,
      image: identity.image,
      accounts: { create: { provider, providerAccountId } },
    },
  });
  await attachReferralFromCookie(user.id).catch(() => false);
  if (verifiedEmail) await sendWelcomeEmail(user.id);
  return { ok: true, userId: user.id };
}

export async function userIdForAccount(provider: string, providerAccountId: string) {
  const account = await db.account.findUnique({
    where: { provider_providerAccountId: { provider, providerAccountId } },
    select: { userId: true },
  });
  return account?.userId ?? null;
}
