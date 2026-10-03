import { randomUUID } from "node:crypto";
import { emptyBrief } from "@/lib/brief/schema";
import { WORK_TYPE_COPY } from "@/lib/copy/work-types";
import { cleanTopic } from "@/lib/topic";

/**
 * A new project for a guided work type started from home: title ("IT report - <organisation>" or the
 * presentation title), topic, a unique topic key (so it is never matched like a research topic) and an
 * unconfirmed brief that pre-fills Project details with what was typed.
 */
export function guidedProjectFields(workType: "it-report" | "presentation", text: string) {
  const clean = cleanTopic(text);
  const title = workType === "it-report" ? WORK_TYPE_COPY.itReportTitle(clean) : WORK_TYPE_COPY.presentationTitle(clean);
  const briefJson = {
    ...emptyBrief(),
    project_type: workType,
    ...(workType === "it-report" ? { training_organization: clean } : { title_or_topic: clean }),
  };
  return { title, topic: clean || title, topicKey: `${workType}:${randomUUID()}`, projectType: workType, briefJson };
}
