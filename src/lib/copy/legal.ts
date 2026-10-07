/** Terms, Privacy, consent at sign-up, the acceptance gate and the Account page privacy controls. */
export const LEGAL_COPY = {
  titles: { terms: "Terms and Conditions", privacy: "Privacy Policy" } as Record<string, string>,
  review: "Awaiting legal review",
  reviewNote: "This version is published for information and may change after legal review.",
  version: (version: string, date: string) => `Version ${version}, effective ${date}`,
  summaryTitle: "Summary in plain words",
  changeLog: "Change log",
  other: { terms: "Read the Privacy Policy", privacy: "Read the Terms and Conditions" } as Record<string, string>,
  backHome: "Back to Academic Research",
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
    bodyNew: "Please confirm you are at least 18 and accept the Terms and Conditions and the Privacy Policy to use Academic Research.",
    bodyUpdated: "Please review the changes and accept the new versions to keep using Academic Research.",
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
