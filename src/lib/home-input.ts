import { HOME_COPY } from "@/lib/copy";
import { WORK_TYPE_COPY } from "@/lib/copy/work-types";
import { isGuidedWorkType, isMaterialsFirst, type WorkType } from "@/lib/work-types";

/** Placeholder, label, button text and limits of the home input for a work type. */
export function homeInputFor(workType: WorkType) {
  if (isGuidedWorkType(workType)) {
    const guided = WORK_TYPE_COPY.guided[workType];
    return { placeholder: guided.placeholder, label: guided.inputLabel, submit: WORK_TYPE_COPY.start, required: false, minLength: 0, maxLength: 200 };
  }
  if (isMaterialsFirst(workType)) {
    const M = WORK_TYPE_COPY.materials;
    return { placeholder: M.placeholder, label: M.inputLabel, submit: WORK_TYPE_COPY.start, required: false, minLength: 0, maxLength: 200 };
  }
  return { placeholder: HOME_COPY.placeholder, label: HOME_COPY.searchLabel, submit: HOME_COPY.submit, required: true, minLength: 3, maxLength: 300 };
}
