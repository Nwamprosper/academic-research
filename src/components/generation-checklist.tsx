import type { CheckItem } from "@/lib/format/check";
import { AlertIcon, CheckIcon, XIcon } from "./icons";

/**
 * Before export: a tick or a cross per format check ("Abstract 276 words", "38 cited, 38 listed") and the
 * generation notes for the student. Export is never blocked; the student decides.
 */
export function GenerationChecklist({ checklist, notes }: { checklist: CheckItem[]; notes: string[] }) {
  if (!checklist.length && !notes.length) return null;
  const failing = checklist.filter((c) => !c.ok).length;
  return (
    <section aria-labelledby="checklist-title" className="mt-6 rounded-2xl border border-line bg-surface p-4 text-sm">
      <h2 id="checklist-title" className="font-semibold text-ink">
        Before you export
      </h2>
      <p className="mt-1 text-xs text-muted">
        {failing ? `${failing} ${failing === 1 ? "item needs" : "items need"} a look. You can still export whenever you are ready.` : "Everything checked is in order."}
      </p>
      <ul className="mt-3 space-y-1.5">
        {checklist.map((item) => (
          <li key={item.id} className="flex items-start gap-2 text-ink">
            {item.ok ? (
              <CheckIcon className="mt-0.5 size-4 shrink-0 text-accent" aria-label="Passed" />
            ) : (
              <XIcon className="mt-0.5 size-4 shrink-0 text-danger" aria-label="Needs attention" />
            )}
            <span>{item.label}</span>
          </li>
        ))}
      </ul>
      {notes.length > 0 && (
        <div className="mt-4">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
            <AlertIcon className="size-3.5" />
            Notes
          </h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted">
            {notes.map((note, i) => (
              <li key={i}>{note}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
