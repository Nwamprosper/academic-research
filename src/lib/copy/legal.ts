/** Terms, Privacy, consent at sign-up, the acceptance gate and the Account page privacy controls. */
import { SUPPORT_EMAIL } from "@/lib/copy";

const TITLES: Record<string, string> = { terms: "Terms and Conditions", privacy: "Privacy Policy" };
const joinTitles = (types: string[]) => types.map((t) => TITLES[t] ?? t).join(" and ");

export type NoticeDoc = { type: string; version: string; changeLog: string; summary: string };

export const LEGAL_COPY = {
  upcoming: {
    title: (version: string, date: string) => `Version ${version} takes effect on ${date}`,
    body: "This updated version replaces the one below on that date. When it takes effect, you will be asked to accept it the next time you use Libresci.",
    read: "Read the updated version",
    hide: "Hide the updated version",
  },

  /** The advance email about a material change (sent at least 14 days before it takes effect). */
  notice: {
    subject: (types: string[]) => `Changes to the Libresci ${joinTitles(types)}`,
    body: (name: string, docs: NoticeDoc[], date: string, links: string[]) =>
      [
        `Dear ${name || "Libresci user"},`,
        "",
        `We are updating the Libresci ${joinTitles(docs.map((d) => d.type))}. The changes take effect on ${date}.`,
        "",
        ...docs.flatMap((d, i) => [
          `${TITLES[d.type] ?? d.type}, version ${d.version}`,
          (d.changeLog.trim() || d.summary).trim(),
          `Read it in full: ${links[i]}`,
          "",
        ]),
        `From ${date}, we will ask you to accept the updated ${docs.length > 1 ? "documents" : "document"} the next time you use Libresci. If you do not agree, you may stop using the service and close your account from the Account page before that date. Coins and payments are handled as described in the Terms.`,
        "",
        `Questions are welcome at ${SUPPORT_EMAIL}.`,
        "",
        "Libresci",
        "",
        "You are receiving this service message because you have a Libresci account. It is sent even if you have turned off marketing emails.",
      ].join("\n"),
  },

  titles: { terms: "Terms and Conditions", privacy: "Privacy Policy" } as Record<string, string>,
  review: "Awaiting legal review",
  reviewNote: "This version is published for information and may change after legal review.",
  version: (version: string, date: string) => `Version ${version}, effective ${date}`,
  summaryTitle: "Summary in plain words",
  changeLog: "Change log",
  other: { terms: "Read the Privacy Policy", privacy: "Read the Terms and Conditions" } as Record<string, string>,
  backHome: "Back to Libresci",
  unavailable: "This document is not available just now. Please try again later.",

  signup: {
    summary:
      "You must be at least 18. You are responsible for the work you submit. Coins pay for writing and research is free. We use your data to run the service and never sell it.",
    consentBefore: "I am at least 18 years old and I accept the ",
    terms: "Terms and Conditions",
    and: " and the ",
    privacy: "Privacy Policy",
    marketing: "Send me occasional news and offers by email (optional)",
    required: "Please confirm you are at least 18 and accept the Terms and the Privacy Policy.",
    close: "Close",
  },

  gate: {
    titleNew: "Before you continue",
    titleUpdated: "We have updated our terms",
    bodyNew: "Please confirm you are at least 18 and accept the Terms and Conditions and the Privacy Policy to use Libresci.",
    bodyUpdated: "Please review the changes and accept the new versions to keep using Libresci.",
    accept: "I am at least 18 years old and I accept these documents",
    continue: "Accept and continue",
    decline: "Decline and sign out",
    read: "Read",
    failed: "We could not save your answer. Please try again.",
  },

  account: {
    title: "Privacy and data",
    marketingOn: "You receive occasional news and offers by email.",
    marketingOff: "You do not receive marketing emails.",
    withdraw: "Stop marketing emails",
    optIn: "Receive news and offers",
    withdrawn: "Marketing emails stopped. This takes effect immediately.",
    optedIn: "You will receive occasional news and offers.",
    deletionTitle: "Delete my account",
    deletionBody:
      "We will delete your account and files. Payment, consent and fraud-prevention records are kept as the law requires. Our team will confirm by email.",
    deletionButton: "Request deletion",
    deletionConfirm: "Send a deletion request to our team?",
    deletionSent: "Deletion request sent. Our team will confirm by email.",
    deletionOpen: "A deletion request is already open. Our team will be in touch.",
    deletionSubject: "Account deletion request",
    deletionMessage: "Please delete my account and personal data.",
    documents: "Accepted documents",
    accepted: (title: string, version: string, date: string) => `${title} ${version}, accepted ${date}`,
  },
} as const;
