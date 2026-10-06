import "next-auth";

declare module "next-auth" {
  interface Session {
    /** "credentials" or the OAuth provider id the session began with. */
    authMethod?: string;
    /** This browser's `UserDevice.deviceKey` (device limit, sign out of all devices, abuse checks). */
    deviceKey?: string;
  }
}
