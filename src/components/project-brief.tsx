"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type RefObject } from "react";
import { analyseBriefAction, saveBriefAction } from "@/lib/actions/brief";
import { opensUpgradeScreen } from "@/lib/billing/locks";
import { WALLET_EVENT, type ActionPrice, type WalletSummary } from "@/lib/billing/types";
import {
  briefFormGroups,
  type BRIEF_GROUPS,
  briefWarnings,
  CITATION_STYLES,
  emptyBrief,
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
import { ERROR_COPY } from "@/lib/copy/loading";
import { HelpHint } from "./help/help-hint";
import { AlertIcon, CheckIcon, ChevronDownIcon, FileTextIcon } from "./icons";
import { Loader } from "./loader";
import { buttonClass, cx, Input, Label, Textarea } from "./ui";
import { useDictation } from "./use-dictation";
import { useSafeTransition } from "./use-safe-transition";
import { useUpgradePrompt } from "./upgrade-prompt";
import { VoiceInputButton } from "./voice-input-button";

type Notice = { text: string; tone: "info" | "error" };
type SaveState = "idle" | "saving" | "saved" | "error";

/** Saves any unsaved edits now; resolves to whether the project has saved details afterwards. */
export type BriefFlush = () => Promise<boolean>;

const AUTOSAVE_DELAY_MS = 700;

function announceWallet(wallet: WalletSummary | undefined) {
  if (wallet) window.dispatchEvent(new CustomEvent(WALLET_EVENT, { detail: wallet }));
}

function briefSummary(brief: Brief): string {
  return [brief.title_or_topic, brief.institution, brief.training_organization].filter(Boolean).join(" · ");
}

/**
 * Project details: describe the project in your own words (read into the fields), or fill in the fields
 * directly. Field edits save automatically and are free.
 */
export function ProjectBrief({
  projectId,
  initialBrief,
  briefRaw,
  price,
  analysisAvailable,
  className,
  onSaved,
  variant = "research",
  prefill = null,
  showHeader = true,
  flushRef,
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
  /** False where the surrounding page already titles this section. */
  showHeader?: boolean;
  /** Receives a function that saves pending edits immediately (used before starting a document). */
  flushRef?: RefObject<BriefFlush | null>;
}) {
  const headingId = useId();
  const bodyId = useId();
  const { openUpgrade } = useUpgradePrompt();
  const [brief, setBrief] = useState<Brief | null>(initialBrief);
  const [showFields, setShowFields] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [text, setText] = useState(briefRaw ?? "");
  const [draft, setDraft] = useState<Brief>(() => initialBrief ?? prefill ?? emptyBrief());
  const [readWarnings, setReadWarnings] = useState<{ warning: BriefWarning; value: string }[]>([]);
  const [conflicts, setConflicts] = useState<BriefConflict[]>([]);
  const [errors, setErrors] = useState<Partial<Record<BriefField, string>>>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [pending, startTransition] = useSafeTransition();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const dictation = useDictation({ value: text, onChange: setText, maxLength: MAX_BRIEF_TEXT, inputRef: textRef });

  const draftRef = useRef(draft);
  const briefRef = useRef(brief);
  const onSavedRef = useRef(onSaved);
  // A prefill is only a starting point: nothing is saved until the user changes something.
  const savedKeyRef = useRef(JSON.stringify(initialBrief ?? prefill ?? emptyBrief()));
  const queueRef = useRef<Promise<boolean>>(Promise.resolve(Boolean(initialBrief)));
  useEffect(() => {
    draftRef.current = draft;
    onSavedRef.current = onSaved;
  });

  const saveOnce = useCallback(async (): Promise<boolean> => {
    const current = draftRef.current;
    const key = JSON.stringify(current);
    if (key === savedKeyRef.current) return briefRef.current !== null;
    setSaveState("saving");
    try {
      const result = await saveBriefAction(projectId, current);
      savedKeyRef.current = key;
      if (!result.ok) {
        setErrors(result.errors ?? {});
        setNotice({ text: result.message, tone: "error" });
        setSaveState("error");
        return briefRef.current !== null;
      }
      briefRef.current = result.brief;
      setBrief(result.brief);
      setErrors({});
      setNotice((n) => (n?.tone === "error" ? null : n));
      setSaveState("saved");
      onSavedRef.current?.(result.brief);
      return true;
    } catch {
      setSaveState("error");
      return briefRef.current !== null;
    }
  }, [projectId]);

  const persist = useCallback<BriefFlush>(() => {
    const next = queueRef.current.then(saveOnce, saveOnce);
    queueRef.current = next;
    return next;
  }, [saveOnce]);

  useEffect(() => {
    if (JSON.stringify(draft) === savedKeyRef.current) return;
    const timer = setTimeout(() => void persist(), AUTOSAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [draft, persist]);

  useEffect(() => {
    if (!flushRef) return;
    flushRef.current = persist;
    return () => {
      flushRef.current = null;
    };
  }, [flushRef, persist]);

  // Edits still waiting for the debounce are saved when the panel closes.
  useEffect(
    () => () => {
      if (JSON.stringify(draftRef.current) !== savedKeyRef.current) void persist();
    },
    [persist],
  );

  const warnings = useMemo(
    () =>
      mergeWarnings(
        briefWarnings(draft),
        // A warning from reading the description stays only while the value it refers to is unchanged.
        readWarnings.filter((w) => draft[w.warning.field] === w.value).map((w) => w.warning),
      ),
    [draft, readWarnings],
  );

  function analyse() {
    dictation.accept();
    const description = text.trim();
    setNotice(null);
    if (!analysisAvailable) {
      setNotice({ text: C.unavailable, tone: "info" });
      setShowFields(true);
      return;
    }
    if (price.blocked) {
      if (opensUpgradeScreen(price.blocked.reason)) openUpgrade({ reason: price.blocked.reason });
      setNotice({ text: price.blocked.message, tone: "info" });
      return;
    }
    startTransition(async () => {
      const result = await analyseBriefAction(projectId, description);
      announceWallet(result.wallet);
      if (result.ok) {
        setDraft(result.proposed);
        setReadWarnings(result.warnings.map((warning) => ({ warning, value: result.proposed[warning.field] })));
        setConflicts(result.conflicts);
        setErrors({});
        setReviewing(true);
        setShowFields(true);
        return;
      }
      if (result.fallback) {
        setNotice({ text: result.message, tone: "info" });
        setShowFields(true);
        return;
      }
      if (result.reason && opensUpgradeScreen(result.reason)) openUpgrade({ reason: result.reason });
      setNotice({ text: result.message, tone: result.reason ? "info" : "error" });
    }, () => setNotice({ text: ERROR_COPY.action, tone: "error" }));
  }

  const update = (field: BriefField, value: string) => setDraft((d) => ({ ...d, [field]: value }));
  const summary = brief ? briefSummary(brief) : "";

  return (
    <section aria-labelledby={showHeader ? headingId : undefined} aria-label={showHeader ? undefined : C.title} className={className}>
      {showHeader && (
        <div className="flex items-center gap-2.5">
          <FileTextIcon className="size-4 shrink-0 text-accent" />
          <span className="min-w-0 flex-1">
            <span id={headingId} className="block text-sm font-semibold text-ink">
              {C.title}
            </span>
            <span className="block truncate text-xs text-muted">{brief ? `${C.confirmed}${summary ? ` · ${summary}` : ""}` : C.notAdded}</span>
          </span>
        </div>
      )}

      <div id={bodyId} className={cx(showHeader && "mt-3")}>
        {notice && (
          <p
            role={notice.tone === "error" ? "alert" : "status"}
            className={cx(
              "animate-fade-up mb-4 flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-sm",
              notice.tone === "error" ? "bg-danger-bg text-danger" : "bg-sunken text-ink",
            )}
          >
            <AlertIcon className="mt-0.5 size-4 shrink-0" />
            {notice.text}
          </p>
        )}

        {showHeader && <p className="mb-4 text-xs leading-relaxed text-muted">{C.subtitle}</p>}
        <Label htmlFor={`${bodyId}-describe`}>{C.describeLabel}</Label>
        <p id={`${bodyId}-describe-hint`} className="-mt-0.5 mb-1.5 text-xs text-faint">
          {C.describeHint}
        </p>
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

        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <button
            type="button"
            onClick={() => setShowFields((v) => !v)}
            aria-expanded={showFields}
            aria-controls={`${bodyId}-fields`}
            className="inline-flex min-h-9 items-center gap-1.5 text-left text-sm font-semibold text-accent-ink hover:underline"
          >
            {showFields ? C.hideFields : C.preferFields}
            <ChevronDownIcon className={cx("size-4 shrink-0 transition-transform motion-reduce:transition-none", showFields && "rotate-180")} />
          </button>
          <button type="button" onClick={analyse} disabled={pending || !text.trim()} className={buttonClass("primary", "sm")}>
            {pending ? <Loader label={C.analysing} showLabel /> : C.analyse}
          </button>
        </div>

        {!showFields && !showHeader && brief && (
          <p className="mt-2 flex items-start gap-1.5 text-xs text-muted">
            <CheckIcon className="mt-0.5 size-3.5 shrink-0 text-oa" />
            <span className="min-w-0 break-words">
              {C.savedSummary}
              {summary ? ` · ${summary}` : ""}
            </span>
          </p>
        )}

        {showFields && (
          <div id={`${bodyId}-fields`} className="animate-fade-up mt-4 border-t border-line pt-4">
            {reviewing && (
              <div className="mb-4">
                <h3 className="flex items-center gap-2 text-base font-bold tracking-tight text-ink">
                  {C.confirmTitle}
                  <HelpHint slug="project-brief" />
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-muted">{C.confirmIntro}</p>
              </div>
            )}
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
            <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-faint" aria-live="polite">
              <span className="mr-auto">{C.autosaveNote}</span>
              {saveState === "saving" && <Loader label={C.saving} showLabel silent />}
              {saveState === "saved" && (
                <span className="inline-flex items-center gap-1 text-oa">
                  <CheckIcon className="size-3.5" />
                  {C.saved}
                </span>
              )}
            </p>
          </div>
        )}
      </div>
    </section>
  );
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

/** Multi-line field with voice input (tasks and activities, document format). */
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
  const selectClass =
    "h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15";

  let control;
  if (field === "project_type") {
    control = (
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} aria-describedby={describedBy} className={selectClass}>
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
      <select id={id} value={value || "apa"} onChange={(e) => onChange(e.target.value)} disabled={disabled} aria-describedby={describedBy} className={selectClass}>
        {CITATION_STYLES.map((style) => (
          <option key={style} value={style}>
            {C.citationStyles[style]}
          </option>
        ))}
      </select>
    );
  } else if (long) {
    control = (
      <LongFieldInput id={id} field={field} value={value} onChange={onChange} disabled={disabled} invalid={invalid} describedBy={describedBy} />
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
