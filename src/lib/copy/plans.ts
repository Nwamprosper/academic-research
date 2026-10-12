/** Plans page and plan labels. */
export const PLANS_COPY = {
  title: "Plans",
  subtitle: "Choose the plan that suits your research. Every plan includes academic search and saving papers.",
  names: { free: "Free", paid: "Paid" } as Record<string, string>,
  taglines: {
    free: "Explore the workspace and preview a full project.",
    paid: "Every type of work, with coins from your packages.",
  } as Record<string, string>,
  perMonth: "per month",
  perSemester: "per semester",
  semesterLength: (months: number) => `${months} months, paid once`,
  semesterMonthly: (price: string) => `About ${price} a month`,
  free: "Free",
  freeForever: "No payment needed",
  vat: "VAT added at checkout.",
  current: "Current plan",
  mostPopular: "Most popular",
  upgrade: "Upgrade",
  choose: (plan: string) => `Choose ${plan}`,
  continueToPayment: "Continue to payment",
  billingLink: "Billing",
  walletLink: "Wallet and referrals",
  comingSoon: "Payments are coming soon. Upgrades will be available here shortly.",
  semesterComingSoon: "Semester checkout is coming soon. Monthly plans will be available first.",
  billing: {
    label: "Billing period",
    monthly: "Monthly",
    semester: "Semester",
    save: (pct: number) => `Save ${pct}%`,
  },
  everythingIn: (plan: string) => `Everything in ${plan}, plus:`,
  sameAs: (plan: string) => `As in ${plan}`,
  notIncluded: "Not included",
  rows: {
    coins: "Coins",
    documents: "Documents",
    uploads: "Uploads",
    storage: "Storage",
    export: "Export",
    extras: "Extras",
  },
  features: {
    freeJoin: (n: number) => `${n.toLocaleString("en-GB")} coins once, when you join`,
    paidCoins: "Coins from your packages, plans and top-ups",
    shortDocument: "One short literature review or background of the study",
    reviews: "Literature reviews and backgrounds of the study",
    itReport: "IT (SIWES) reports",
    itReportPreview: "IT (SIWES) reports: preliminary pages and Chapter One",
    fullDocument: "Full projects, proposals and papers",
    fullDocumentPreview: "Full projects: preliminary pages and Chapter One",
    presentation: "PowerPoint presentations",
    presentationCapped: (n: number) => `One PowerPoint presentation of up to ${n} slides`,
    higherDegree: "Masters dissertations and PhD theses",
    uploadsMonthly: (n: number, kinds: string, size: string) => `${n} ${kinds} ${n === 1 ? "file" : "files"} a month, up to ${size}`,
    uploads: (kinds: string, size: string) => `${kinds} files, up to ${size} each`,
    uploadsLocked: (kinds: string) => `${kinds} files`,
    uploadsNone: "No file uploads",
    storage: (label: string) => `${label} of storage`,
    pdfMarked: "PDF export with a light Free version mark",
    pdf: "PDF export",
    docx: "Word (DOCX) export",
    citations: "Citation export (BibTeX and RIS)",
    versions: (n: number) => `Version history (the last ${n} versions)`,
    search: "Academic search and saved papers",
  },
  coins: {
    title: "What coins pay for",
    intro: "Every action shows its price before you confirm it. Searching, saving papers and exporting cost nothing.",
    cost: (n: number) => `${n.toLocaleString("en-GB")} coins`,
    noCost: "No coins",
    groups: {
      writing: "Writing",
      summaries: "Summaries",
      sources: "Your files",
      full: "Full documents",
    },
    actionLabels: { rewrite: "Rewrite a chapter", qa: "Ask a question about your sources" } as Record<string, string>,
    fullNote: "Full documents are reserved when you start and charged part by part as each one is written.",
  },
  topUps: {
    title: "Coin top-ups",
    body: "Extra coins for busy weeks, on any plan, without changing your plan.",
    soon: "Coming soon",
  },
  documentLabels: {
    "lit-review": "literature review",
    background: "background of the study",
    "it-report": "IT report",
    presentation: "PowerPoint presentations",
    "full-document": "full projects, proposals and papers",
    "full-higher-degree": "full dissertations and theses",
  } as Record<string, string>,
  uploadLabels: {
    pdf: "PDF",
    image: "images",
    docx: "DOCX",
    pptx: "PPTX",
    txt: "TXT",
    md: "Markdown",
    csv: "CSV",
    xlsx: "XLSX",
  } as Record<string, string>,
  devTitle: "Development tools",
  devNote: "Visible only in development. Grant a package or coins to test limits without a payment.",
  devPlan: "Package",
  devGrant: "Grant package",
  devCoins: "Coins",
  devAdd: "Add coins",
  devReset: "Back to Free",
  devDone: "Updated.",
};

/** Account menu in the sidebar (avatar with the current plan badge). */
export const ACCOUNT_MENU_COPY = {
  label: (plan: string) => `Account menu, ${planName(plan)} plan`,
  account: "Account",
  plans: "Plans",
  signOut: "Sign out",
  signingOut: "Signing out…",
};

/** The Account hub: grouped links to every place that used to be scattered across the app. */
export const ACCOUNT_HUB_COPY = {
  planCard: { title: "Your plan", prices: "View prices", billing: "Billing", topUp: "Top up coins" },
  groups: [
    {
      title: "Money",
      links: [
        { label: "Billing and orders", href: "/account/billing" },
        { label: "Coins and top-ups", href: "/pricing#top-ups" },
        { label: "Save and earn (referrals)", href: "/account/wallet" },
        { label: "Withdraw earnings", href: "/account/wallet#withdraw" },
        { label: "Group pool", href: "/account/groups" },
      ],
    },
    {
      title: "Your work",
      links: [
        { label: "Projects", href: "/projects" },
        { label: "Storage", href: "#storage" },
      ],
    },
    {
      title: "Security",
      links: [
        { label: "Devices", href: "#devices" },
        { label: "Privacy and data", href: "#privacy" },
        { label: "Prompts and reminders", href: "#prompts" },
      ],
    },
    {
      title: "Help",
      links: [
        { label: "Help centre", href: "/help" },
        { label: "How coins work", href: "/help/guides/how-coins-work" },
        { label: "Contact us", href: "/help/contact" },
      ],
    },
  ],
};

export function planName(plan: string): string {
  return PLANS_COPY.names[plan] ?? plan;
}
