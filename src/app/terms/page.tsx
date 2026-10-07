import { LegalPage } from "@/components/legal-page";
import { LEGAL_COPY } from "@/lib/copy/legal";

export const metadata = { title: LEGAL_COPY.titles.terms };
export const dynamic = "force-dynamic";

export default function TermsPage() {
  return <LegalPage type="terms" />;
}
