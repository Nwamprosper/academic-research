"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { COUNTRIES, CONTINENTS, countryName, SUGGESTED_COUNTRIES } from "@/lib/academic/countries";
import {
  activeYearPreset,
  currentYear,
  DOCUMENT_TYPES,
  EMPTY_FILTERS,
  FIELD_GROUPS,
  filterChips,
  LANGUAGES,
  MAX_REGION_NAME,
  MAX_REGIONS,
  nigeriaStatesFor,
  parseRegionKey,
  presetYearFrom,
  regionKey,
  SORT_OPTIONS,
  YEAR_PRESETS,
  type SearchFilters,
} from "@/lib/academic/filters";
import { applyDescription, MAX_DESCRIPTION_LENGTH } from "@/lib/academic/describe-filters";
import { NIGERIA_STATES, NIGERIA_ZONES, stateLabel } from "@/lib/academic/nigeria";
import { FILTER_COPY as C } from "@/lib/copy";
import { CheckIcon, ChevronDownIcon, SlidersIcon, XIcon } from "./icons";
import { LOADING_COPY } from "@/lib/copy/loading";
import { Loader } from "./loader";
import { Button, cx, FormMessage, Input } from "./ui";
import { useDismiss } from "./use-dismiss";

function toggle<T>(list: T[], value: T) {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

function toNumber(value: string) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : null;
}

export function ToggleChip({
  selected,
  onClick,
  disabled,
  title,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  disabled?: boolean;
  title?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-pressed={selected}
      className={cx(
        "inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-default",
        selected
          ? "border-accent bg-accent text-on-accent disabled:border-accent/40 disabled:bg-accent-soft disabled:text-accent-ink"
          : "border-line bg-surface text-muted hover:border-line-strong hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

function Section({
  title,
  count = 0,
  defaultOpen = false,
  badge,
  children,
}: {
  title: string;
  count?: number;
  defaultOpen?: boolean;
  badge?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen || count > 0);
  return (
    <section className="border-t border-line first:border-t-0">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 py-3 text-left text-sm font-semibold text-ink"
      >
        <span className="flex-1">
          {title}
          {badge && <span className="ml-2 rounded-full bg-paywall-bg px-2 py-0.5 text-[0.6875rem] font-semibold text-paywall">{badge}</span>}
        </span>
        {count > 0 && (
          <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[0.6875rem] font-semibold tabular-nums text-accent-ink">{count}</span>
        )}
        <ChevronDownIcon className={cx("size-4 text-faint transition-transform", open && "rotate-180")} />
      </button>
      {open && <div className="space-y-3 pb-4">{children}</div>}
    </section>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="text-xs leading-relaxed text-muted">{children}</p>;
}

function SubHeading({ children }: { children: ReactNode }) {
  return <p className="text-xs font-semibold text-faint">{children}</p>;
}

function CountryPicker({ selected, onChange }: { selected: string[]; onChange: (codes: string[]) => void }) {
  const [query, setQuery] = useState("");
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return COUNTRIES.filter((c) => c.continent !== "antarctica")
      .filter((c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase() === q)
      .sort((a, b) => Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q)))
      .slice(0, 8);
  }, [query]);

  return (
    <div className="space-y-2.5">
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((code) => (
            <ToggleChip key={code} selected onClick={() => onChange(selected.filter((c) => c !== code))}>
              {countryName(code)}
              <XIcon className="size-3" strokeWidth={2.4} />
            </ToggleChip>
          ))}
        </div>
      )}
      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={C.countrySearch}
        aria-label={C.countrySearch}
        className="h-9"
      />
      {query.trim() ? (
        results.length === 0 ? (
          <Note>{C.countryNone}</Note>
        ) : (
          <ul className="max-h-48 overflow-y-auto rounded-xl border border-line p-1">
            {results.map((c) => {
              const on = selected.includes(c.code);
              return (
                <li key={c.code}>
                  <button
                    type="button"
                    onClick={() => onChange(toggle(selected, c.code))}
                    aria-pressed={on}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm text-ink transition-colors hover:bg-sunken"
                  >
                    <span className="flex-1">{c.name}</span>
                    {on && <CheckIcon className="size-4 text-accent" strokeWidth={2.4} />}
                  </button>
                </li>
              );
            })}
          </ul>
        )
      ) : (
        <div className="space-y-1.5">
          <SubHeading>{C.countrySuggested}</SubHeading>
          <div className="flex flex-wrap gap-1.5">
            {SUGGESTED_COUNTRIES.filter((code) => !selected.includes(code)).map((code) => (
              <ToggleChip key={code} selected={false} onClick={() => onChange([...selected, code])}>
                {countryName(code)}
              </ToggleChip>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const REGION_COUNTRIES = COUNTRIES.filter((c) => c.continent !== "antarctica" && c.code !== "NG").sort((a, b) => a.name.localeCompare(b.name));

function OtherRegions({ selected, onChange }: { selected: string[]; onChange: (regions: string[]) => void }) {
  const [country, setCountry] = useState("");
  const [name, setName] = useState("");
  const full = selected.length >= MAX_REGIONS;
  const key = country && name.trim() ? regionKey(country, name) : "";
  const valid = Boolean(key && parseRegionKey(key));

  function add() {
    if (!valid || full) return;
    const next = parseRegionKey(key)!;
    const normalised = regionKey(next.country, next.name);
    if (!selected.some((r) => r.toLowerCase() === normalised.toLowerCase())) onChange([...selected, normalised]);
    setName("");
  }

  return (
    <div className="space-y-2.5 rounded-xl bg-sunken/60 p-3">
      <p className="text-xs font-semibold text-ink">{C.otherRegions}</p>
      <Note>{C.otherRegionsNote}</Note>
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((r) => {
            const parsed = parseRegionKey(r);
            const label = parsed ? `${parsed.name}, ${countryName(parsed.country)}` : r;
            return (
              <ToggleChip key={r} selected onClick={() => onChange(selected.filter((v) => v !== r))} title={C.removeRegion(label)}>
                {label}
                <XIcon className="size-3" strokeWidth={2.4} />
              </ToggleChip>
            );
          })}
        </div>
      )}
      {full ? (
        <Note>{C.otherRegionMax(MAX_REGIONS)}</Note>
      ) : (
        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <select
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            aria-label={C.otherRegionCountry}
            className="h-9 rounded-lg border border-line bg-surface px-2 text-sm text-ink"
          >
            <option value="">{C.otherRegionChoose}</option>
            {REGION_COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
            placeholder={C.otherRegionPlaceholder}
            aria-label={C.otherRegionName}
            maxLength={MAX_REGION_NAME}
            className="h-9"
          />
          <Button type="button" size="sm" variant="secondary" onClick={add} disabled={!valid}>
            {C.otherRegionAdd}
          </Button>
        </div>
      )}
    </div>
  );
}

function DescribeFilters({ draft, onChange }: { draft: SearchFilters; onChange: (filters: SearchFilters) => void }) {
  const [text, setText] = useState("");
  const [understood, setUnderstood] = useState<string[] | null>(null);

  function apply() {
    if (!text.trim()) return;
    const result = applyDescription(draft, text);
    setUnderstood(result.understood);
    if (result.understood.length) onChange(result.filters);
  }

  return (
    <section className="space-y-2 py-3">
      <label htmlFor="describe-filters" className="block text-sm font-semibold text-ink">
        {C.describe}
      </label>
      <div className="flex gap-2">
        <Input
          id="describe-filters"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setUnderstood(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              apply();
            }
          }}
          placeholder={C.describePlaceholder}
          maxLength={MAX_DESCRIPTION_LENGTH}
          className="h-9 flex-1"
        />
        <Button type="button" size="sm" variant="secondary" onClick={apply} disabled={!text.trim()}>
          {C.describeApply}
        </Button>
      </div>
      <div aria-live="polite">
        {understood === null ? (
          <Note>{C.describeNote}</Note>
        ) : understood.length ? (
          <Note>
            <span className="font-semibold text-ink">{C.describeUnderstood}</span> {understood.join(" · ")}
          </Note>
        ) : (
          <Note>{C.describeNone}</Note>
        )}
      </div>
    </section>
  );
}

function FilterFields({ draft, set }: { draft: SearchFilters; set: (patch: Partial<SearchFilters>) => void }) {
  const preset = activeYearPreset(draft);
  const anyYear = !draft.yearFrom && !draft.yearTo;
  const zoneStates = new Map(NIGERIA_ZONES.filter((z) => draft.nigeriaZones.includes(z.id)).flatMap((z) => z.states.map((s) => [s, z.label])));
  const regionCount =
    draft.continents.length + draft.countries.length + draft.nigeriaZones.length + draft.nigeriaStates.length + draft.regions.length;
  const fieldCount = draft.fields.length;

  function fillFromSelection() {
    const states = nigeriaStatesFor(draft);
    const regions = draft.regions.flatMap((r) => parseRegionKey(r)?.name ?? []);
    const local = [...states.map((s) => (s === "FCT" ? "Abuja" : s)), ...regions];
    const places = local.length ? local : draft.countries.map(countryName);
    if (places.length) set({ studyLocation: places.join(", ") });
  }

  return (
    <>
      <DescribeFilters draft={draft} onChange={(filters) => set(filters)} />

      <Section title={C.sort} defaultOpen count={draft.sort !== "relevance" ? 1 : 0}>
        <div className="inline-flex rounded-lg bg-sunken p-1" role="radiogroup" aria-label={C.sort}>
          {SORT_OPTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={draft.sort === s.id}
              onClick={() => set({ sort: s.id })}
              className={cx(
                "rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
                draft.sort === s.id ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink",
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
      </Section>

      <Section title={C.date} defaultOpen count={anyYear ? 0 : 1}>
        <div className="flex flex-wrap gap-1.5">
          <ToggleChip selected={anyYear} onClick={() => set({ yearFrom: null, yearTo: null })}>
            {C.anyTime}
          </ToggleChip>
          {YEAR_PRESETS.map((years) => (
            <ToggleChip key={years} selected={preset === years} onClick={() => set({ yearFrom: presetYearFrom(years), yearTo: null })}>
              {C.preset(years)}
            </ToggleChip>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-faint">{C.yearFrom}</span>
            <Input
              type="number"
              inputMode="numeric"
              min={1800}
              max={currentYear() + 1}
              placeholder="2015"
              value={draft.yearFrom ?? ""}
              onChange={(e) => set({ yearFrom: toNumber(e.target.value) })}
              className="h-9"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-faint">{C.yearTo}</span>
            <Input
              type="number"
              inputMode="numeric"
              min={1800}
              max={currentYear() + 1}
              placeholder={String(currentYear())}
              value={draft.yearTo ?? ""}
              onChange={(e) => set({ yearTo: toNumber(e.target.value) })}
              className="h-9"
            />
          </label>
        </div>
      </Section>

      <Section title={C.region} count={regionCount}>
        <Note>{C.regionNote}</Note>
        <SubHeading>{C.continent}</SubHeading>
        <div className="flex flex-wrap gap-1.5">
          {CONTINENTS.map((c) => (
            <ToggleChip key={c.id} selected={draft.continents.includes(c.id)} onClick={() => set({ continents: toggle(draft.continents, c.id) })}>
              {c.label}
            </ToggleChip>
          ))}
        </div>
        <SubHeading>{C.country}</SubHeading>
        <CountryPicker selected={draft.countries} onChange={(countries) => set({ countries })} />

        <div className="space-y-2.5 rounded-xl bg-sunken/60 p-3">
          <p className="text-xs font-semibold text-ink">{C.nigeria}</p>
          <Note>{C.nigeriaNote}</Note>
          <SubHeading>{C.zones}</SubHeading>
          <div className="flex flex-wrap gap-1.5">
            {NIGERIA_ZONES.map((z) => (
              <ToggleChip
                key={z.id}
                selected={draft.nigeriaZones.includes(z.id)}
                onClick={() => set({ nigeriaZones: toggle(draft.nigeriaZones, z.id) })}
                title={z.states.join(", ")}
              >
                {z.label}
              </ToggleChip>
            ))}
          </div>
          <SubHeading>{C.states}</SubHeading>
          <div className="flex flex-wrap gap-1">
            {NIGERIA_STATES.map((s) => {
              const zone = zoneStates.get(s);
              return (
                <ToggleChip
                  key={s}
                  selected={Boolean(zone) || draft.nigeriaStates.includes(s)}
                  disabled={Boolean(zone)}
                  title={zone ? C.includedInZone(zone) : stateLabel(s)}
                  onClick={() => set({ nigeriaStates: toggle(draft.nigeriaStates, s) })}
                >
                  {s}
                </ToggleChip>
              );
            })}
          </div>
        </div>
        <OtherRegions selected={draft.regions} onChange={(regions) => set({ regions })} />
      </Section>

      <Section title={C.studyLocation} badge={C.approximate} count={draft.studyLocation ? 1 : 0}>
        <Note>{C.studyLocationNote}</Note>
        <Input
          value={draft.studyLocation}
          onChange={(e) => set({ studyLocation: e.target.value })}
          placeholder={C.studyLocationPlaceholder}
          aria-label={C.studyLocation}
          maxLength={200}
          className="h-9"
        />
        {(nigeriaStatesFor(draft).length > 0 || draft.regions.length > 0 || draft.countries.length > 0) && (
          <button type="button" onClick={fillFromSelection} className="text-xs font-semibold text-accent-ink hover:underline">
            {C.useSelectedPlaces}
          </button>
        )}
      </Section>

      <Section title={C.type} count={draft.types.length}>
        <div className="flex flex-wrap gap-1.5">
          {DOCUMENT_TYPES.map((t) => (
            <ToggleChip key={t.id} selected={draft.types.includes(t.id)} onClick={() => set({ types: toggle(draft.types, t.id) })}>
              {t.label}
            </ToggleChip>
          ))}
        </div>
      </Section>

      <Section title={C.language} count={draft.languages.length}>
        <div className="flex flex-wrap gap-1.5">
          {LANGUAGES.map((l) => (
            <ToggleChip key={l.id} selected={draft.languages.includes(l.id)} onClick={() => set({ languages: toggle(draft.languages, l.id) })}>
              {l.label}
            </ToggleChip>
          ))}
        </div>
      </Section>

      <Section title={C.field} count={fieldCount}>
        {FIELD_GROUPS.map((group) => (
          <div key={group.domain} className="space-y-1.5">
            <SubHeading>{group.domain}</SubHeading>
            <div className="flex flex-wrap gap-1.5">
              {group.fields.map((f) => (
                <ToggleChip key={f.id} selected={draft.fields.includes(f.id)} onClick={() => set({ fields: toggle(draft.fields, f.id) })}>
                  {f.label}
                </ToggleChip>
              ))}
            </div>
          </div>
        ))}
      </Section>

      <Section title={C.citations} count={draft.minCitations ? 1 : 0}>
        <div className="flex flex-wrap items-center gap-1.5">
          {[10, 50, 100].map((n) => (
            <ToggleChip key={n} selected={draft.minCitations === n} onClick={() => set({ minCitations: draft.minCitations === n ? null : n })}>
              {n}+
            </ToggleChip>
          ))}
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            placeholder={C.citationsPlaceholder}
            aria-label={C.citations}
            value={draft.minCitations ?? ""}
            onChange={(e) => set({ minCitations: toNumber(e.target.value) })}
            className="h-8 w-36"
          />
        </div>
      </Section>

      <section className="border-t border-line py-3">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={draft.openAccessOnly}
            onChange={(e) => set({ openAccessOnly: e.target.checked })}
            className="mt-0.5 size-4 accent-[var(--accent)]"
          />
          <span>
            <span className="block text-sm font-semibold text-ink">{C.openAccess}</span>
            <span className="block text-xs text-muted">{C.openAccessNote}</span>
          </span>
        </label>
      </section>
    </>
  );
}

function ApplyButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="sm" disabled={pending} aria-busy={pending}>
      {pending ? <Loader label={C.applying} showLabel /> : C.apply}
    </Button>
  );
}

/**
 * "Filters" button with a popover (desktop) or bottom sheet (mobile). Edits a draft; nothing changes until
 * the user applies. With `action`, the panel is a form that posts the draft as JSON in `filters`;
 * otherwise `onApply` receives it.
 */
export function FiltersDropdown({
  value,
  action,
  onApply,
  error,
  align = "right",
}: {
  value: SearchFilters;
  action?: (formData: FormData) => void;
  onApply?: (filters: SearchFilters) => void;
  error?: string;
  align?: "left" | "right";
}) {
  const { open, setOpen, ref } = useDismiss();
  const [draft, setDraft] = useState(value);
  const count = filterChips(value).length;
  const set = (patch: Partial<SearchFilters>) => setDraft((d) => ({ ...d, ...patch }));

  function toggleOpen() {
    if (!open) setDraft(value);
    setOpen(!open);
  }

  const body = (
    <>
      <div className="flex items-start justify-between gap-3 border-b border-line px-5 pb-3 pt-4">
        <div>
          <p className="text-sm font-semibold text-ink">{C.title}</p>
          <p className="mt-0.5 text-xs text-muted">{C.optional}</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink"
          aria-label={C.close}
        >
          <XIcon className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5">
        <FilterFields draft={draft} set={set} />
      </div>
      <div className="space-y-2 border-t border-line px-5 py-3">
        <FormMessage error={error} />
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setDraft({ ...EMPTY_FILTERS })}
            className="h-8 rounded-lg px-2.5 text-xs font-semibold text-muted transition-colors hover:bg-sunken hover:text-ink"
          >
            {C.clearAll}
          </button>
          {action ? (
            <>
              <input type="hidden" name="filters" value={JSON.stringify(draft)} />
              <ApplyButton />
            </>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                onApply?.(draft);
                setOpen(false);
              }}
            >
              {C.done}
            </Button>
          )}
        </div>
      </div>
    </>
  );

  const panelClass = cx(
    "animate-fade-up fixed inset-x-0 bottom-0 z-50 flex max-h-[85dvh] flex-col rounded-t-3xl border border-line bg-surface shadow-pop",
    "sm:absolute sm:inset-x-auto sm:bottom-auto sm:top-full sm:mt-2 sm:max-h-[min(72dvh,42rem)] sm:w-[28rem] sm:rounded-2xl",
    align === "right" ? "sm:right-0" : "sm:left-0",
  );

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={toggleOpen}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-muted transition-colors hover:bg-sunken hover:text-ink aria-expanded:bg-sunken aria-expanded:text-ink"
      >
        <SlidersIcon className="size-4" />
        <span>{C.button}</span>
        {count > 0 && (
          <span className="grid min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[0.6875rem] font-semibold tabular-nums text-on-accent">
            {count}
          </span>
        )}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40 bg-overlay sm:hidden" onClick={() => setOpen(false)} aria-hidden="true" />
          {action ? (
            <form action={action} role="dialog" aria-label={C.title} className={panelClass}>
              {body}
            </form>
          ) : (
            <div role="dialog" aria-label={C.title} className={panelClass}>
              {body}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Removable chips for the applied filters. `onRemove` receives the filters without that value. */
export function ActiveFilterChips({
  filters,
  onRemove,
  onClear,
  pending,
}: {
  filters: SearchFilters;
  onRemove: (next: SearchFilters) => void;
  onClear: () => void;
  pending?: boolean;
}) {
  const chips = filterChips(filters);
  if (chips.length === 0) return null;
  return (
    <div className={cx("flex flex-wrap items-center gap-1.5", pending && "pointer-events-none opacity-60")} aria-label={C.active}>
      {chips.map((chip) => (
        <span
          key={chip.key}
          className="inline-flex items-center gap-1 rounded-full bg-accent-soft py-1 pl-3 pr-1 text-xs font-semibold text-accent-ink"
        >
          {chip.label}
          <button
            type="button"
            onClick={() => onRemove(chip.without)}
            className="grid size-5 place-items-center rounded-full transition-colors hover:bg-accent/15"
            aria-label={C.remove(chip.label)}
          >
            <XIcon className="size-3" strokeWidth={2.4} />
          </button>
        </span>
      ))}
      {chips.length > 1 && (
        <button type="button" onClick={onClear} className="px-1.5 text-xs font-semibold text-muted hover:text-ink">
          {C.clearAll}
        </button>
      )}
      {pending && <Loader label={LOADING_COPY.applyingFilters} className="text-xs text-accent" />}
    </div>
  );
}
