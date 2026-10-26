/**
 * A school's own wording for title-page lines and preliminary pages, with the student's details filled in:
 * `{title} {name} {regno} {department} {faculty} {institution} {programme} {supervisor} {course_code}
 * {course_title}`. A detail the student has not given stays a visible bracket placeholder (never invented).
 * `{department}` and `{faculty}` read "Computer Science", not "Department of Computer Science". Pure.
 */
import type { CoverPage } from "./cover";

export type TextSegment = { text: string; placeholder?: boolean };

const TOKEN_RE = /\{(title|name|regno|department|faculty|institution|programme|supervisor|course_code|course_title)\}/g;

function value(token: string, cover: CoverPage): TextSegment {
  const d = cover.details;
  const pick = (f: { value: string; placeholder: boolean }, strip?: RegExp): TextSegment => ({ text: strip && !f.placeholder ? f.value.replace(strip, "") : f.value, placeholder: f.placeholder });
  switch (token) {
    case "title":
      return { text: cover.title, placeholder: cover.titlePlaceholder };
    case "name":
      return pick(d.student_name);
    case "regno":
      return pick(d.matric_number);
    case "department":
      return pick(d.department, /^department\s+of\s+/i);
    case "faculty":
      return pick(d.faculty, /^faculty\s+of\s+/i);
    case "institution":
      return pick(d.institution);
    case "programme":
      return pick(d.programme);
    case "supervisor":
      return pick(d.supervisor);
    case "course_code":
      return pick(d.course_code);
    default:
      return pick(d.course_title);
  }
}

/** The template as text segments, so placeholders can be shown as such. */
export function fillSegments(template: string, cover: CoverPage): TextSegment[] {
  const out: TextSegment[] = [];
  let last = 0;
  for (const m of template.matchAll(TOKEN_RE)) {
    if (m.index! > last) out.push({ text: template.slice(last, m.index) });
    out.push(value(m[1], cover));
    last = m.index! + m[0].length;
  }
  if (last < template.length) out.push({ text: template.slice(last) });
  return out;
}

/** The template as one plain string. */
export const fillText = (template: string, cover: CoverPage) =>
  fillSegments(template, cover)
    .map((s) => s.text)
    .join("");
