import "server-only";
import { db } from "@/lib/db";
import { OAUTH_PROVIDERS, type OAuthProviderId } from "@/lib/oauth-providers";

const ENV_PREFIX: Record<OAuthProviderId, string> = {
  google: "AUTH_GOOGLE",
  facebook: "AUTH_FACEBOOK",
  twitter: "AUTH_TWITTER",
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
 */
export async function linkOAuthAccount(identity: OAuthIdentity): Promise<LinkResult> {
  const { provider, providerAccountId } = identity;
  const linked = await db.account.findUnique({
    where: { provider_providerAccountId: { provider, providerAccountId } },
    select: { userId: true },
  });
  if (linked) return { ok: true, userId: linked.userId };

  const email = identity.email?.trim().toLowerCase() || null;
  const verifiedEmail = identity.emailVerified ? email : null;

  if (verifiedEmail) {
    const user = await db.user.findUnique({ where: { email: verifiedEmail } });
    if (user) {
      await db.account.create({ data: { userId: user.id, provider, providerAccountId } });
      if (!user.image && identity.image) {
        await db.user.update({ where: { id: user.id }, data: { image: identity.image } });
      }
      return { ok: true, userId: user.id };
    }
  } else if (email && (await db.user.findUnique({ where: { email }, select: { id: true } }))) {
    return { ok: false, error: "OAuthAccountNotLinked" };
  }

  const user = await db.user.create({
    data: {
      name: identity.name?.trim() || verifiedEmail?.split("@")[0] || "Researcher",
      email: verifiedEmail,
      image: identity.image,
      accounts: { create: { provider, providerAccountId } },
    },
  });
  return { ok: true, userId: user.id };
}

export async function userIdForAccount(provider: string, providerAccountId: string) {
  const account = await db.account.findUnique({
    where: { provider_providerAccountId: { provider, providerAccountId } },
    select: { userId: true },
  });
  return account?.userId ?? null;
}
