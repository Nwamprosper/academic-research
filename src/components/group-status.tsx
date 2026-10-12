"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { activateSeatAction, joinGroupAction, requestSeatRefundAction } from "@/lib/actions/groups";
import { BILLING_COPY } from "@/lib/copy/billing";
import { Loader } from "./loader";
import { Button, buttonClass, Card, FormMessage, Input, Label } from "./ui";
import { useSafeTransition } from "./use-safe-transition";

const G = BILLING_COPY.groups;

export type GroupStatusView = {
  code: string;
  phase: string;
  flagged: boolean;
  acceptsSeats: boolean;
  canJoin: boolean;
  seat: { id: string; seatId: string | null; status: string } | null;
  canActivate: boolean;
  canConvert: boolean;
};

/** A member's next step in one group: share, pay, activate with the Seat ID, or convert or refund. */
export function GroupStatus({ group }: { group: GroupStatusView }) {
  const router = useRouter();
  const [seatId, setSeatId] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useSafeTransition();
  const failed = () => setError(G.failed);
  const { seat } = group;

  function run(work: () => Promise<{ ok: boolean; message?: string; seatRowId?: string }>) {
    setError(null);
    setNotice(null);
    start(async () => {
      const result = await work();
      if (!result.ok) return setError(result.message ?? G.failed);
      if (result.seatRowId) return router.push(`/checkout?seat=${encodeURIComponent(result.seatRowId)}`);
      setNotice(result.message ?? null);
      router.refresh();
    }, failed);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(group.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="space-y-4">
      {group.flagged && <FormMessage message={G.flagged} />}
      {notice && <FormMessage message={notice} />}
      {error && <FormMessage error={error} />}

      {group.acceptsSeats && (
        <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm text-muted">{G.share}</p>
            <p className="font-mono text-lg font-semibold tracking-wider text-ink">{group.code}</p>
          </div>
          <Button type="button" variant="secondary" size="lg" onClick={copy}>
            {copied ? G.copied : G.copy}
          </Button>
        </Card>
      )}

      {!seat && (
        <Card>
          <p className="text-sm text-muted">{G.notMember}</p>
          {group.acceptsSeats && group.canJoin && (
            <Button type="button" className="mt-3" onClick={() => run(() => joinGroupAction(group.code))} disabled={pending}>
              {pending ? <Loader label={G.join} /> : G.join}
            </Button>
          )}
        </Card>
      )}

      {seat?.status === "pending" && group.acceptsSeats && (
        <Link href={`/checkout?seat=${encodeURIComponent(seat.id)}`} className={buttonClass("primary", "md", "w-full sm:w-auto")}>
          {G.paySeat}
        </Link>
      )}

      {seat?.seatId && (seat.status === "paid" || seat.status === "activated") && (
        <Card>
          <p className="text-sm font-semibold text-ink">{G.yourSeat}</p>
          <p className="mt-1 font-mono text-xl font-semibold tracking-widest text-ink">{seat.seatId}</p>
          {seat.status === "paid" && <p className="mt-2 text-xs text-muted">{G.seatHint}</p>}
        </Card>
      )}

      {seat?.status === "paid" && group.canActivate && (
        <Card>
          <h2 className="text-base font-semibold text-ink">{G.activateTitle}</h2>
          <form
            className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => activateSeatAction(seatId.trim()));
            }}
          >
            <div className="flex-1">
              <Label htmlFor="seat-id">{G.activateLabel}</Label>
              <Input id="seat-id" value={seatId} onChange={(e) => setSeatId(e.target.value)} maxLength={20} autoCapitalize="characters" autoComplete="off" required />
            </div>
            <Button type="submit" disabled={pending || !seatId.trim()}>
              {pending ? <Loader label={G.activate} /> : G.activate}
            </Button>
          </form>
        </Card>
      )}

      {seat && group.canConvert && (
        <Card>
          <h2 className="text-base font-semibold text-ink">{seat.status === "late" ? G.lateTitle : G.convertTitle}</h2>
          <p className="mt-1 text-sm text-muted">{seat.status === "late" ? G.lateBody : G.convertBody}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href={`/checkout?convert=${encodeURIComponent(seat.id)}`} className={buttonClass()}>
              {G.convert}
            </Link>
            <Button type="button" variant="secondary" onClick={() => run(() => requestSeatRefundAction(seat.id))} disabled={pending}>
              {G.refund}
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
