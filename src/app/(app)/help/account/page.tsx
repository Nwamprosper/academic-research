import { TopicPage } from "@/components/help/topic-page";
import { HELP_COPY } from "@/lib/copy/help";

export const metadata = { title: HELP_COPY.accountTitle };

export default function HelpAccountPage() {
  return <TopicPage title={HELP_COPY.accountTitle} body={HELP_COPY.accountBody} categories={["account", "getting-started", "troubleshooting"]} />;
}
