import { ANALYTICS_RETENTION_MONTHS } from "@/lib/analytics/events";

/**
 * Privacy Policy wording for the feedback, rating and sharing system, for the next legal version after 1.1.
 * Not published: it is merged into the policy (admin Content, 14 days' notice for a material change) only
 * once the rating prompt, share pages or Community page go live. Each entry names where it goes.
 */
export type PrivacyDraftEntry = { section: string; placement: "add" | "replace" | "new section"; text: string };

export const FEEDBACK_PRIVACY_DRAFT: PrivacyDraftEntry[] = [
  {
    section: "1. Data we collect",
    placement: "add",
    text: `- **Ratings and feedback** (from you, optional): star ratings, the private note you send after a rating, and whether you chose "Not now" or Quiet mode.
- **Public posts** (from you, only when you choose to post): share cards, captions and Community comments you publish, with the display name you choose.
- **Product events** (automatic): which rating and share steps were shown or used, the page they happened on, and the campaign tags of a link you arrived from. Never search text, file names or document content.`,
  },
  {
    section: "2. How and why we use data",
    placement: "add",
    text: `- Ask for and record ratings, pass low ratings to support so we can help, and compare satisfaction by plan and country: legitimate interest. Ratings are optional, and we never offer coins, discounts or upgrades for a rating, review, comment or share.
- Publish the share pages and Community comments you choose to post: consent, which you can withdraw by deleting the post.
- Measure how prompts and sharing perform so we can ask less often and improve: legitimate interest.`,
  },
  {
    section: "Public posts and search engines",
    placement: "new section",
    text: `Sharing and posting are always optional. Before anything is published you see the exact image, caption and link, with a notice that the post is public and may appear in search results. Nothing is created until you confirm.

A share card shows the Libresci name, a general line about what you did (for example "Finished my literature review") and our web address. It shows your topic only if you tick "Include topic", and never your searches, documents, file names, citations, name, email or institution. Unpublished research is never shown.

Share pages and Community comments are public and can be found by search engines. When you delete a post, its page is removed, taken out of our sitemap and we ask search engines to drop it. Copies you posted to a social network from your own account stay under that network's control; delete them there.`,
  },
  {
    section: "5. Who we share data with",
    placement: "add",
    text: `- Social networks you choose to post to (for example X, Facebook, LinkedIn or WhatsApp) receive what you post from your own account, under their own policies. We do not connect to your social accounts or post for you.`,
  },
  {
    section: "7. Retention",
    placement: "add",
    text: `- Ratings and private rating notes: while your account exists.
- Product events: ${ANALYTICS_RETENTION_MONTHS} months, then deleted. When you delete your account, they are no longer linked to you.
- Public posts: until you delete them, or we remove them under the community rules.`,
  },
  {
    section: "11. Cookies and similar technologies",
    placement: "replace",
    text: `We use essential cookies and local storage for sign-in, security and preferences such as theme, "Keep me signed in" and Quiet mode. If you are not signed in and choose "Not now" or Quiet mode, we remember that in this browser's local storage only. We measure product use on our own servers, without analytics or advertising cookies.`,
  },
];

export const FEEDBACK_PRIVACY_CHANGE_LOG =
  "Ratings, private feedback, public share pages and Community comments, product events and their retention, and Quiet mode added.";
