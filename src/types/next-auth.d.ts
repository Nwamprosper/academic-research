import "next-auth";

declare module "next-auth" {
  interface Session {
    /** "credentials" or the OAuth provider id the session began with. */
    authMethod?: string;
  }
}
