"use client";

import { useId, useMemo, useRef, useState, useTransition } from "react";
import { analyseBriefAction, saveBriefAction } from "@/lib/actions/brief";
import { opensUpgradeScreen } from "@/lib/billing/locks";
import { WALLET_EVENT, type ActionPrice, type WalletSummary } from "@/lib/billing/types";
import {
  briefFormGroups,
  type BRIEF_GROUPS,
  briefWarnings,
  CITATION_STYLES,
  emptyBrief,
  filledFields,
  LONG_FIELDS,
  MAX_BRIEF_TEXT,
  maxLengthOf,
  mergeWarnings,
  PROJECT_TYPES,
  type Brief,
  type BriefConflict,
  type BriefField,
  type BriefWarning,
} from "@/lib/brief/schema";
import { BRIEF_COPY as C } from "@/lib/copy/brief";
import { AlertIcon, CheckIcon, ChevronDownIcon, FileTextIcon } from "./icons";
import { Loader } from "./loader";
import { buttonClass, cx, Input, Label, Textarea } from "./ui";
import { useDictation } from "./use-dictation";
import { useUpgradePrompt } from "./upgrade-prompt";
import { VoiceInputButton } from "./voice-input-button";

type Mode = "view" | "describe" | "edit" | "confirm";
type Notice = { text: string; tone: "info" | "error" | "success" };

function announceWallet(wallet: WalletSummary | undefined) {
  if (wallet) window.dispatchEvent(new CustomEvent(WALLET_EVENT, { detail: wallet }));
}

/**
 * "Project details" inside the next-step bar's optional area: describe the project in your own words (read,
 * then confirmed field by field), or fill in the fields directly. Editing saved details is free.
 */
export function ProjectBrief({
  projectId,
  initialBrief,
  briefRaw,
  price,
  analysisAvailable,
  plan,
  className,
  onSaved,
  variant = "research",
  prefill = null,
}: {
  projectId: string;
  initialBrief: Brief | null;
  briefRaw: string | null;
  /** Only the blocked state is used (the cost itself is never shown). */
  price: ActionPrice;
  analysisAvailable: boolean;
  plan: string;
  className?: string;
  onSaved?: (brief: Brief) => void;
  /** "it-report": training details first, for the guided IT report page. */
  variant?: "research" | "it-report";
  /** Unconfirmed values to start the form with (for example the organisation typed on home). */
  prefill?: Brief | null;
}) {
  const headingId = useId();
  const bodyId = useId();
  const { openUpgrade } = useUpgradePrompt();
  const [brief, setBrief] = useState<Brief | null>(initialBrief);
  const [mode, setMode] = useState<Mode>(initialBrief ? "view" : "describe");
  const [showFields, setShowFields] = useState(false);
  const [text, setText] = useState(briefRaw ?? "");
  const blank = () => prefill ?? emptyBrief();
  const [draft, setDraft] = useState<Brief>(initialBrief ?? blank());
  const [readWarnings, setReadWarnings] = useState<{ warning: BriefWarning; value: string }[]>([]);
  const [conflicts, setConflicts] = useState<BriefConflict[]>([]);
  const [errors, setErrors] = useState<Partial<Record<BriefField, string>>>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, startTransition] = useTransition();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const dictation = useDictation({ value: text, onChange: setText, maxLength: MAX_BRIEF_TEXT, inputRef: textRef });

  const warnings = useMemo(
    () =>
      mergeWarnings(
        briefWarnings(draft),
        // A warning from reading the description stays only while the value it refers to is unchanged.
        readWarnings.filter((w) => draft[w.warning.field] === w.value).map((w) => w.warning),
      ),
    [draft, readWarnings],
  );

  function startForm(from: Brief | null, nextMode: Mode) {
    setDraft(from ?? blank());
    setReadWarnings([]);
    setConflicts([]);
    setErrors({});
    setMode(nextMode);
  }

  function analyse() {
    dictation.accept();
    const description = text.trim();
    setNotice(null);
    if (!analysisAvailable) {
      setNotice({ text: C.unavailable, tone: "info" });
      startForm(brief, "describe");
      setShowFields(true);
      return;
    }
    if (price.blocked) {
      if (opensUpgradeScreen(price.blocked.reason, plan)) openUpgrade({ reason: price.blocked.reason });
      setNotice({ text: price.blocked.message, tone: "info" });
      return;
    }
    startTransition(async () => {
      const result = await analyseBriefAction(projectId, description);
      if (result.ok) {
        announceWallet(result.wallet);
        setDraft(result.proposed);
        setReadWarnings(result.warnings.map((warning) => ({ warning, value: result.proposed[warning.field] })));
        setConflicts(result.conflicts);
        setErrors({});
        setShowFields(false);
        setMode("confirm");
        return;
      }
      announceWallet(result.wallet);
      if (result.fallback) {
        setNotice({ text: result.message, tone: "info" });
        setDraft(brief ?? blank());
        setShowFields(true);
        return;
      }
      if (result.reason && opensUpgradeScreen(result.reason, plan)) openUpgrade({ reason: result.reason });
      setNotice({ text: result.message, tone: result.reason ? "info" : "error" });
    });
  }

  function save() {
    setNotice(null);
    startTransition(async () => {
      const result = await saveBriefAction(projectId, draft);
      if (!result.ok) {
        setErrors(result.errors ?? {});
        setNotice({ text: result.message, tone: "error" });
        return;
      }
      setBrief(result.brief);
      onSaved?.(result.brief);
      setDraft(result.brief);
      setReadWarnings([]);
      setConflicts([]);
      setErrors({});
      setShowFields(false);
      setMode("view");
      setNotice({ text: C.saved, tone: "success" });
    });
  }

  function cancel() {
    setNotice(null);
    if (brief) {
      startForm(brief, "view");
    } else {
      setShowFields(false);
      setMode("describe");
    }
  }

  const filled = brief ? filledFields(brief) : [];
  const update = (field: BriefField, value: string) => setDraft((d) => ({ ...d, [field]: value }));

  const form = (
    <BriefForm
      idPrefix={bodyId}
      groups={briefFormGroups(variant)}
      draft={draft}
      onChange={update}
      warnings={warnings}
      conflicts={conflicts}
      errors={errors}
      disabled={pending}
    />
  );
  const formActions = (
    <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
      <span className="mr-auto text-xs text-faint">{C.editFree}</span>
      {(brief || mode !== "describe") && (
        <button type="button" onClick={cancel} disabled={pending} className={buttonClass("ghost", "sm")}>
          {C.cancel}
        </button>
      )}
      <button type="button" onClick={save} disabled={pending} className={buttonClass("primary", "sm")}>
        {pending ? <Loader label={C.saving} showLabel /> : C.save}
      </button>
    </div>
  );

  return (
    <section aria-labelledby={headingId} className={className}>
      <div className="flex items-center gap-2.5">
        <FileTextIcon className="size-4 shrink-0 text-accent" />
        <span className="min-w-0 flex-1">
          <span id={headingId} className="block text-sm font-semibold text-ink">
            {C.title}
          </span>
          <span className="block truncate text-xs text-muted">
            {brief ? `${C.confirmed} · ${[brief.title_or_topic, brief.institution].filter(Boolean).join(" · ") || C.confirmedNote}` : C.notAdded}
          </span>
        </span>
      </div>

        <div id={bodyId} className="mt-3">
          {notice && (
            <p
              role={notice.tone === "error" ? "alert" : "status"}
              className={cx(
                "animate-fade-up mb-4 flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-sm",
                notice.tone === "error" && "bg-danger-bg text-danger",
                notice.tone === "info" && "bg-sunken text-ink",
                notice.tone === "success" && "bg-oa-bg text-oa",
              )}
            >
              {notice.tone === "success" ? <CheckIcon className="mt-0.5 size-4 shrink-0" /> : <AlertIcon className="mt-0.5 size-4 shrink-0" />}
              {notice.text}
            </p>
          )}

          {mode === "view" && brief && (
            <div>
              <p className="text-xs leading-relaxed text-muted">{C.confirmedNote}</p>
              {filled.length > 0 && (
                <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
                  {filled.map((field) => (
                    <div key={field} className="min-w-0">
                      <dt className="text-[0.6875rem] font-semibold uppercase tracking-wide text-faint">{C.fields[field]}</dt>
                      <dd className="whitespace-pre-line break-words text-sm text-ink">{displayValue(field, brief[field])}</dd>
                    </div>
                  ))}
                </dl>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" onClick={() => startForm(brief, "edit")} className={buttonClass("secondary", "sm")}>
                  {C.edit}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNotice(null);
                    setShowFields(false);
                    setMode("describe");
                  }}
                  className={buttonClass("ghost", "sm")}
                >
                  {C.describeAgain}
                </button>
              </div>
            </div>
          )}

          {mode === "describe" && (
            <div>
              <p className="text-xs leading-relaxed text-muted">{C.subtitle}</p>
              <Label htmlFor={`${bodyId}-describe`} className="mt-4">
                {C.describeLabel}
              </Label>
              <div className="relative">
                <Textarea
                  id={`${bodyId}-describe`}
                  ref={textRef}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={C.describePlaceholder}
                  rows={5}
                  maxLength={MAX_BRIEF_TEXT}
                  readOnly={dictation.listening}
                  disabled={pending}
                  aria-describedby={`${bodyId}-describe-hint`}
                  className="min-h-32 resize-y pb-12 leading-relaxed"
                />
                <div className="absolute bottom-2 right-2">
                  <VoiceInputButton dictation={dictation} placement="above" disabled={pending} />
                </div>
              </div>
              <p id={`${bodyId}-describe-hint`} className="mt-1.5 text-xs text-faint">
                {C.describeHint}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={analyse}
                  disabled={pending || !text.trim()}
                  className={buttonClass("primary", "sm")}
                >
                  {pending ? <Loader label={C.analysing} showLabel /> : C.analyse}
                </button>
                {brief && (
                  <button type="button" onClick={cancel} disabled={pending} className={buttonClass("ghost", "sm", "ml-auto")}>
                    {C.cancel}
                  </button>
                )}
              </div>

              <div className="mt-4 border-t border-line pt-3">
                <button
                  type="button"
                  onClick={() => {
                    if (!showFields) startForm(brief, "describe");
                    setShowFields((v) => !v);
                  }}
                  aria-expanded={showFields}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent-ink hover:underline"
                >
                  {showFields ? C.hideFields : C.preferFields}
                  <ChevronDownIcon className={cx("size-4 transition-transform motion-reduce:transition-none", showFields && "rotate-180")} />
                </button>
                {showFields && (
                  <div className="animate-fade-up mt-3">
                    {form}
                    {formActions}
                  </div>
                )}
              </div>
            </div>
          )}

          {mode === "edit" && (
            <div>
              <h3 className="text-sm font-semibold text-ink">{C.formTitle}</h3>
              <div className="mt-3">{form}</div>
              {formActions}
            </div>
          )}

          {mode === "confirm" && (
            <div>
              <h3 className="text-base font-bold tracking-tight text-ink">{C.confirmTitle}</h3>
              <p className="mt-1 text-xs leading-relaxed text-muted">{C.confirmIntro}</p>
              <div className="mt-4">{form}</div>
              {formActions}
            </div>
          )}
        </div>
    </section>
  );
}

function displayValue(field: BriefField, value: string): string {
  if (field === "project_type") return C.projectTypes[value as keyof typeof C.projectTypes] ?? value;
  if (field === "citation_style") return C.citationStyles[value] ?? value;
  return value;
}

function BriefForm({
  idPrefix,
  groups,
  draft,
  onChange,
  warnings,
  conflicts,
  errors,
  disabled,
}: {
  idPrefix: string;
  groups: typeof BRIEF_GROUPS;
  draft: Brief;
  onChange: (field: BriefField, value: string) => void;
  warnings: BriefWarning[];
  conflicts: BriefConflict[];
  errors: Partial<Record<BriefField, string>>;
  disabled: boolean;
}) {
  return (
    <div className="space-y-5">
      {groups.map((group) => (
        <fieldset key={group.id} className="min-w-0">
          <legend className="text-xs font-semibold uppercase tracking-wide text-faint">{C.groups[group.id]}</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {group.fields.map((field) => (
              <BriefFieldInput
                key={field}
                id={`${idPrefix}-${field}`}
                field={field}
                value={draft[field]}
                onChange={(value) => onChange(field, value)}
                warnings={warnings.filter((w) => w.field === field)}
                conflict={conflicts.find((c) => c.field === field) ?? null}
                error={errors[field]}
                disabled={disabled}
              />
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

/** Multi-line field with voice input (tasks and activities, extra notes). */
function LongFieldInput({
  id,
  field,
  value,
  onChange,
  disabled,
  invalid,
  describedBy,
}: {
  id: string;
  field: BriefField;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  invalid: boolean;
  describedBy?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const dictation = useDictation({ value, onChange, maxLength: maxLengthOf(field), inputRef: ref });
  return (
    <div className="relative">
      <Textarea
        id={id}
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={3}
        maxLength={maxLengthOf(field)}
        placeholder={C.hints[field]}
        disabled={disabled}
        readOnly={dictation.listening}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className="resize-y pb-11"
      />
      <div className="absolute bottom-2 right-2">
        <VoiceInputButton dictation={dictation} placement="above" disabled={disabled} />
      </div>
    </div>
  );
}

function BriefFieldInput({
  id,
  field,
  value,
  onChange,
  warnings,
  conflict,
  error,
  disabled,
}: {
  id: string;
  field: BriefField;
  value: string;
  onChange: (value: string) => void;
  warnings: BriefWarning[];
  conflict: BriefConflict | null;
  error?: string;
  disabled: boolean;
}) {
  const describedBy = [warnings.length ? `${id}-warn` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  const invalid = Boolean(error);
  const long = LONG_FIELDS.has(field);
  const flagged = warnings.length > 0 || conflict;

  let control;
  if (field === "project_type") {
    control = (
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        aria-describedby={describedBy}
        className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15"
      >
        <option value="">{C.selectType}</option>
        {PROJECT_TYPES.map((type) => (
          <option key={type} value={type}>
            {C.projectTypes[type]}
          </option>
        ))}
      </select>
    );
  } else if (field === "citation_style") {
    control = (
      <select
        id={id}
        value={value || "apa"}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        aria-describedby={describedBy}
        className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15"
      >
        {CITATION_STYLES.map((style) => (
          <option key={style} value={style}>
            {C.citationStyles[style]}
          </option>
        ))}
      </select>
    );
  } else if (long) {
    control = (
      <LongFieldInput
        id={id}
        field={field}
        value={value}
        onChange={onChange}
        disabled={disabled}
        invalid={invalid}
        describedBy={describedBy}
      />
    );
  } else {
    control = (
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={maxLengthOf(field)}
        placeholder={C.hints[field]}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        autoComplete="off"
      />
    );
  }

  return (
    <div className={cx("min-w-0", long && "sm:col-span-2")}>
      <Label htmlFor={id} className={flagged ? "text-paywall" : undefined}>
        {C.fields[field]}
      </Label>
      {control}
      {conflict && (
        <div role="group" aria-label={C.conflictTitle} className="mt-1.5 rounded-lg bg-paywall-bg px-3 py-2 text-xs">
          <p className="font-semibold text-paywall">{C.conflictTitle}</p>
          <div className="mt-1 flex flex-col gap-1">
            {[
              { label: C.conflictKeep(conflict.current), value: conflict.current },
              { label: C.conflictUse(conflict.proposed), value: conflict.proposed },
            ].map((choice) => (
              <label key={choice.label} className="flex cursor-pointer items-start gap-2 text-ink">
                <input
                  type="radio"
                  name={`${id}-conflict`}
                  checked={value === choice.value}
                  onChange={() => onChange(choice.value)}
                  disabled={disabled}
                  className="mt-0.5 accent-accent"
                />
                <span className="break-words">{choice.label}</span>
              </label>
            ))}
          </div>
        </div>
      )}
      {warnings.length > 0 && (
        <ul id={`${id}-warn`} className="mt-1.5 space-y-0.5 text-xs text-paywall">
          {warnings.map((w) => (
            <li key={w.message} className="flex items-start gap-1.5">
              <AlertIcon className="mt-0.5 size-3 shrink-0" />
              {w.message}
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
