import { TopicPage } from "@/components/help/topic-page";
import { HELP_COPY } from "@/lib/copy/help";

export const metadata = { title: HELP_COPY.groupsTitle };

export default function HelpGroupsPage() {
  return <TopicPage title={HELP_COPY.groupsTitle} body={HELP_COPY.groupsBody} categories={["groups"]} />;
}
