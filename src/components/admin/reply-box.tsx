"use client";

import { useRef } from "react";
import { Button } from "@/components/ui";
import { ADMIN_COPY } from "@/lib/copy/admin";

const S = ADMIN_COPY.support;

export function ReplyBox({
  action,
  ticketId,
  returnTo,
  canned,
}: {
  action: (form: FormData) => Promise<void>;
  ticketId: string;
  returnTo: string;
  canned: { id: string; title: string; body: string }[];
}) {
  const box = useRef<HTMLTextAreaElement>(null);

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="ticketId" value={ticketId} />
      <input type="hidden" name="returnTo" value={returnTo} />
      {canned.length > 0 && (
        <select
          aria-label={S.canned}
          defaultValue=""
          className="h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm text-ink"
          onChange={(e) => {
            const reply = canned.find((c) => c.id === e.target.value);
            if (reply && box.current) {
              box.current.value = box.current.value ? `${box.current.value}\n\n${reply.body}` : reply.body;
              box.current.focus();
            }
            e.target.value = "";
          }}
        >
          <option value="">{S.canned}</option>
          {canned.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
      )}
      <textarea
        ref={box}
        name="body"
        required
        rows={5}
        maxLength={5000}
        placeholder={S.replyPlaceholder}
        aria-label={S.reply}
        className="w-full rounded-lg border border-line bg-surface p-2 text-sm text-ink"
      />
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1.5 text-xs text-muted">
          <input type="checkbox" name="internal" />
          {S.asNote}
        </label>
        <label className="flex items-center gap-1.5 text-xs text-muted">
          {S.statusAfter}
          <select name="status" defaultValue="" className="h-8 rounded-lg border border-line bg-surface px-2 text-xs text-ink">
            <option value="">{S.keep}</option>
            {Object.entries(S.statuses).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" size="sm" className="ml-auto">
          {S.send}
        </Button>
      </div>
    </form>
  );
}
