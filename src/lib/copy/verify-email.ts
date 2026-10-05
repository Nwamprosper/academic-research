/** Email verification (email/password accounts). */
export const VERIFY_EMAIL_COPY = {
  banner: "Please verify your email address to start writing.",
  bannerDetail: (email: string) => `Open the link we sent to ${email}.`,
  bannerUnavailable: "Verification emails are not available yet. Please check back soon.",
  dismiss: "Hide this message",
  resend: "Resend link",
  resending: "Sending…",
  sent: "A new link has been sent. It is valid for 24 hours.",
  tooSoon: "Please wait a minute before requesting another link.",
  sendFailed: "The email could not be sent. Please try again shortly.",
  alreadyVerified: "Your email address is already verified.",
  devLink: "Development only: email is not configured.",
  pageTitle: "Verify your email address",
  verified: "Thank you. Your email address is verified and you can start writing.",
  invalid: "This verification link is invalid or has expired. Sign in and request a new link.",
  missingToken: "This verification link is missing its token.",
  continue: "Continue to your workspace",
  signIn: "Sign in",
  disposable: "Please use a permanent email address, such as your university or personal email.",
  emailSubject: "Verify your Academic Research email address",
  emailBody: (url: string) =>
    `Please confirm your email address to start writing. This link expires in 24 hours.\n\n${url}\n\nIf you did not create an account, you can ignore this email.`,
};
