import "server-only";
import { db } from "@/lib/db";
import { LEGAL_DRAFTS, type LegalType } from "@/lib/legal/drafts";
import { articleBody, HELP_ARTICLES } from "./articles";
import { FAQ_SEED } from "./faq";

export const CANNED_REPLIES: { title: string; body: string }[] = [
  {
    title: "Group not yet at the minimum",
    body: "Thank you for your message. Your group has not yet reached the minimum number of paying members. Share the group code with classmates; your Seat ID activates as soon as the minimum is reached. If the group ends under the minimum, you may pay the difference or ask for a refund within the refund window.",
  },
  {
    title: "Seat ID activation",
    body: "Thank you for your message. Please open your group page, copy your Seat ID exactly and enter it under Activate my plan. Seat IDs work only on the account that paid for the seat. If entry is locked after several attempts, please wait 30 minutes and try again.",
  },
  {
    title: "Coin top-up",
    body: "Thank you for your message. Paid accounts can top up from the coin bag in the header: select Top up, choose an amount and pay at checkout. The coins are added straight after payment.",
  },
  {
    title: "Failed payment",
    body: "Thank you for your message. We are sorry the payment did not complete. No coins are charged for a failed payment, and any amount held by your bank is usually released within a few working days. You are welcome to try again from the Pricing page.",
  },
  {
    title: "Device limit",
    body: "Thank you for your message. An account can be signed in on two devices at once. Signing in on another device signs out the one used least recently. You can see and sign out devices on the Account page.",
  },
  {
    title: "Export expired",
    body: "Thank you for your message. Exports are kept for 7 days. Your document itself is still in your project: open it and select Download again to create a new export.",
  },
];

let seeded = false;

/** Inserts the starter help articles, FAQ, legal v1.0 drafts and canned replies when their tables are empty. */
export async function ensureHelpContent(): Promise<void> {
  if (seeded) return;
  try {
    const [articles, faq, canned, legal] = await Promise.all([db.helpArticle.count(), db.faqItem.count(), db.cannedReply.count(), db.legalDocument.findMany({ select: { type: true } })]);
    if (articles === 0) {
      await db.helpArticle.createMany({
        data: HELP_ARTICLES.map((a) => ({ slug: a.slug, category: a.category, title: a.title, answer: a.answer, body: articleBody(a), related: a.related })),
        skipDuplicates: true,
      });
    }
    if (faq === 0) {
      await db.faqItem.createMany({ data: FAQ_SEED.map((f, i) => ({ ...f, sort: i })) });
    }
    if (canned === 0) {
      await db.cannedReply.createMany({ data: CANNED_REPLIES.map((c, i) => ({ ...c, sort: i })) });
    }
    const haveTypes = new Set(legal.map((l) => l.type));
    for (const type of ["terms", "privacy"] as LegalType[]) {
      if (haveTypes.has(type)) continue;
      const draft = LEGAL_DRAFTS[type];
      await db.legalDocument.create({
        data: { type, version: draft.version, effectiveAt: new Date(), summary: draft.summary, body: draft.body, changeLog: draft.changeLog, status: "active", publishedAt: new Date(), material: true },
      });
    }
    seeded = true;
  } catch (error) {
    console.error(JSON.stringify({ event: "help.seed_failed", error: error instanceof Error ? error.message : "UnknownError" }));
  }
}
