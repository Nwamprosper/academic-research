"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { saveBriefAction } from "@/lib/actions/brief";
import type { Brief } from "@/lib/brief/schema";
import { FULL_DOCUMENT_COPY } from "@/lib/copy/full-document";
import { DEFAULT_CHOICES, readSetupChoices, saveSetupChoices, type SetupChoices } from "@/lib/full-document/setup-choices";
import { STUDY_TYPES } from "@/lib/full-document/types";
import { Loader } from "./loader";
import { Button, Card, FormMessage, Input, Label, Textarea, buttonClass, cx } from "./ui";

const D = FULL_DOCUMENT_COPY.details;
const S = FULL_DOCUMENT_COPY.setup;

export const DETAIL_FIELDS = ["title_or_topic", "student_name", "matric_number", "department", "faculty", "institution", "supervisor", "end_date", "course_code", "course_title"] as const;
/** Entered by the student only when their school's title page asks for them; never prefilled. */
const COURSE_FIELDS: readonly DetailField[] = ["course_code", "course_title"];
type DetailField = (typeof DETAIL_FIELDS)[number];

const GROUPS: { id: keyof typeof D.groups; fields: DetailField[] }[] = [
  {
    id: "you",
    fields: ["title_or_topic", "student_name", "matric_number", "end_date"],
  },
  {
    id: "school",
    fields: ["institution", "faculty", "department", "supervisor"],
  },
];

/** The simple details form of a full document: saves the brief, keeps the study choices, returns to setup. */
export function ProjectDetailsForm({ projectId, brief, higherDegree, showCourse = false }: { projectId: string; brief: Brief; higherDegree: boolean; showCourse?: boolean }) {
  const router = useRouter();
  const setupHref = `/projects/${projectId}/documents/new`;
  const [values, setValues] = useState<Record<DetailField, string>>(
    () => Object.fromEntries(DETAIL_FIELDS.map((f) => [f, brief[f] ?? ""])) as Record<DetailField, string>,
  );
  const [choices, setChoices] = useState<SetupChoices>(DEFAULT_CHOICES);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<string, string>>>({});
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    // The browser session holds the study choices; read it after mount so server and client markup match.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setChoices(readSetupChoices(projectId));
  }, [projectId]);

  const shown = DETAIL_FIELDS.filter((f) => showCourse || !COURSE_FIELDS.includes(f));
  const filled = shown.filter((f) => values[f].trim()).length;
  const set = (field: DetailField) => (e: React.ChangeEvent<HTMLInputElement>) => setValues((v) => ({ ...v, [field]: e.target.value }));

  function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    if (!values.title_or_topic.trim()) {
      setFieldErrors({ title_or_topic: D.titleNeeded });
      document.getElementById("detail-title_or_topic")?.focus();
      return;
    }
    startTransition(async () => {
      const result = await saveBriefAction(projectId, { ...brief, ...values });
      if (!result.ok) {
        setError(result.message);
        setFieldErrors(result.errors ?? {});
        return;
      }
      saveSetupChoices(projectId, choices);
      router.push(setupHref);
      router.refresh();
    });
  }

  return (
    <form onSubmit={save} className="space-y-5" noValidate>
      <div className="flex items-center gap-3" aria-live="polite">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-sunken">
          <div
            className="h-full rounded-full bg-accent transition-[width] duration-300 motion-reduce:transition-none"
            style={{ width: `${(filled / shown.length) * 100}%` }}
          />
        </div>
        <span className="shrink-0 text-xs font-medium text-muted">{D.progress(filled, shown.length)}</span>
      </div>

      {GROUPS.map((group) => (
        <Card key={group.id}>
          <h2 className="text-base font-semibold text-ink">{D.groups[group.id]}</h2>
          <div className="mt-4 grid gap-4">
            {[...group.fields, ...(group.id === "school" && showCourse ? COURSE_FIELDS : [])].map((field) => {
              const required = field === "title_or_topic";
              const id = `detail-${field}`;
              return (
                <div key={field}>
                  <Label htmlFor={id} className="text-sm">
                    {D.fields[field].label}
                    {required && <span className="ml-1.5 text-xs font-medium text-paywall">({D.required})</span>}
                  </Label>
                  <Input
                    id={id}
                    value={values[field]}
                    onChange={set(field)}
                    placeholder={D.fields[field].placeholder}
                    maxLength={field === "title_or_topic" ? 300 : 200}
                    required={required}
                    aria-invalid={Boolean(fieldErrors[field]) || undefined}
                    aria-describedby={fieldErrors[field] ? `${id}-error` : undefined}
                    className="h-11 text-base"
                  />
                  {fieldErrors[field] && (
                    <p id={`${id}-error`} className="mt-1 text-xs text-paywall">
                      {fieldErrors[field]}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      ))}

      <Card>
        <h2 className="text-base font-semibold text-ink" id="study-type-label">
          {D.groups.study}
        </h2>
        <p className="mt-1 text-sm text-muted">{S.studyTypeTitle}</p>
        <div role="radiogroup" aria-labelledby="study-type-label" className="mt-3 grid gap-2 sm:grid-cols-3">
          {STUDY_TYPES.map((t) => {
            const on = choices.studyType === t;
            return (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setChoices((c) => ({ ...c, studyType: t }))}
                className={cx(
                  "rounded-xl border-2 px-3 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                  on ? "border-accent bg-accent-soft" : "border-line bg-surface hover:border-line-strong",
                )}
              >
                <span className={cx("block text-sm font-semibold", on ? "text-accent-ink" : "text-ink")}>{S.studyTypes[t].label}</span>
                <span className="mt-0.5 block text-xs text-muted">{S.studyTypes[t].hint}</span>
              </button>
            );
          })}
        </div>
        {higherDegree && (
          <div className="mt-5 grid gap-4">
            <div>
              <Label htmlFor="detail-questions" className="text-sm">
                {S.questionsLabel}
              </Label>
              <Textarea
                id="detail-questions"
                rows={3}
                value={choices.questions}
                onChange={(e) => setChoices((c) => ({ ...c, questions: e.target.value }))}
                maxLength={4000}
              />
              <p className="mt-1 text-xs text-faint">{S.questionsHint}</p>
            </div>
            <div>
              <Label htmlFor="detail-hypotheses" className="text-sm">
                {S.hypothesesLabel}
              </Label>
              <Textarea
                id="detail-hypotheses"
                rows={3}
                value={choices.hypotheses}
                onChange={(e) => setChoices((c) => ({ ...c, hypotheses: e.target.value }))}
                maxLength={4000}
              />
              <p className="mt-1 text-xs text-faint">{S.hypothesesHint}</p>
            </div>
          </div>
        )}
      </Card>

      {error && <FormMessage error={error} />}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Link href={setupHref} className={buttonClass("secondary", "lg")}>
          {D.back}
        </Link>
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <Loader label={D.saving} showLabel /> : D.save}
        </Button>
      </div>
    </form>
  );
}
