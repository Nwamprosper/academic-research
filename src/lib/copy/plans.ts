/** Plans page and plan labels. */
export const PLANS_COPY = {
  title: "Plans",
  subtitle: "Choose the plan that suits your research. Every plan includes academic search and saving papers.",
  names: { free: "Free", student: "Student", pro: "Pro" } as Record<string, string>,
  taglines: {
    free: "Try the workspace with one short document.",
    student: "For coursework, projects and dissertations.",
    pro: "For heavy research and larger projects.",
  } as Record<string, string>,
  perMonth: "per month",
  free: "Free",
  vat: "VAT added at checkout.",
  current: "Current plan",
  upgrade: "Upgrade",
  comingSoon: "Payments are coming soon. Upgrades will be available here shortly.",
  features: {
    freeCoins: (n: number) => `${n} coins, granted once`,
    dailyMonthly: (daily: number, pool: number) => `${daily} coins a day, up to ${pool.toLocaleString("en-GB")} a month`,
    topics: (limit: number | null) =>
      limit == null ? "Unlimited research topics" : `${limit} research ${limit === 1 ? "topic" : "topics"}`,
    documentsFree: "One short literature review or background of the study",
    documents: (kinds: string[]) => `Documents: ${kinds.join(", ")}`,
    uploadsNone: "No file uploads",
    uploads: (kinds: string[]) => `Uploads: ${kinds.join(", ")}`,
    storage: (label: string) => `${label} of storage`,
    exportYes: "PDF export",
    exportNo: "View only (no export)",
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
  devNote: "Visible only in development. Switch plans to test limits before payments are connected.",
  devPlan: "Plan",
  devSwitch: "Switch plan",
  devReset: "Reset coins",
  devDone: "Updated.",
};

/** Account menu in the sidebar (avatar with the current plan badge). */
export const ACCOUNT_MENU_COPY = {
  label: (plan: string) => `Account menu, ${planName(plan)} plan`,
  account: "Account",
  plans: "Plans",
  signOut: "Sign out",
};

export function planName(plan: string): string {
  return PLANS_COPY.names[plan] ?? plan;
}
