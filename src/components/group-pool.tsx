"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createGroupAction, joinGroupAction } from "@/lib/actions/groups";
import { GROUPS_HREF } from "@/lib/billing/links";
import { BILLING_COPY } from "@/lib/copy/billing";
import { Loader } from "./loader";
import { Badge, Button, Card, FormMessage, Input, Label, cx } from "./ui";
import { useSafeTransition } from "./use-safe-transition";

const G = BILLING_COPY.groups;
const HOUR_MS = 60 * 60 * 1000;

export type PoolPackage = { id: string; name: string; seatPrice: string };
export type PoolCardView = { code: string; packageName: string; seatPrice: string; paidCount: number; min: number; max: number; createdAt: string; expiresAt: string };
export type MyGroupView = { code: string; packageName: string; status: string; phase: string; paidCount: number; min: number };

const seatHref = (seatRowId: string) => `/checkout?seat=${encodeURIComponent(seatRowId)}`;

function hoursBetween(from: number, to: number) {
  return Math.max(0, Math.floor((to - from) / HOUR_MS));
}

/** Group Pool: create a group, join one by code or from the anonymous cards, and your own groups. */
export function GroupPool({ packages, cards, mine, canJoin }: { packages: PoolPackage[]; cards: PoolCardView[]; mine: MyGroupView[]; canJoin: boolean }) {
  const router = useRouter();
  const [packageId, setPackageId] = useState(packages[0]?.id ?? "");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, start] = useSafeTransition();
  const [now] = useState(() => Date.now());
  const failed = () => {
    setBusy(null);
    setError(G.failed);
  };

  function create() {
    setError(null);
    setBusy("create");
    start(async () => {
      const result = await createGroupAction(packageId);
      setBusy(null);
      if (!result.ok) return setError(result.message);
      if (result.seatRowId) router.push(seatHref(result.seatRowId));
    }, failed);
  }

  function join(groupCode: string) {
    setError(null);
    setBusy(groupCode);
    start(async () => {
      const result = await joinGroupAction(groupCode);
      setBusy(null);
      if (!result.ok) return setError(result.message);
      if (result.seatRowId) router.push(seatHref(result.seatRowId));
    }, failed);
  }

  return (
    <div className="space-y-6">
      {error && <FormMessage error={error} />}

      {canJoin && (
        <Card>
          <h2 className="text-base font-semibold text-ink">{G.create}</h2>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1">
              <Label htmlFor="group-package">{G.createFor}</Label>
              <select
                id="group-package"
                value={packageId}
                onChange={(e) => setPackageId(e.target.value)}
                className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {packages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {G.seatPrice(p.seatPrice)}
                  </option>
                ))}
              </select>
            </div>
            <Button type="button" onClick={create} disabled={pending || !packageId}>
              {busy === "create" ? <Loader label={G.createCta} showLabel /> : G.createCta}
            </Button>
          </div>

          <form
            className="mt-5 flex flex-col gap-2 border-t border-line pt-4 sm:flex-row sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              if (code.trim()) join(code.trim().toUpperCase());
            }}
          >
            <div className="flex-1">
              <Label htmlFor="group-code">{G.joinByCode}</Label>
              <Input id="group-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder={G.codePlaceholder} maxLength={16} autoCapitalize="characters" />
            </div>
            <Button type="submit" variant="secondary" disabled={pending || !code.trim()}>
              {G.join}
            </Button>
          </form>
        </Card>
      )}

      {mine.length > 0 && (
        <section aria-labelledby="my-groups">
          <h2 id="my-groups" className="text-base font-bold text-ink">
            {G.mine}
          </h2>
          <ul className="mt-3 divide-y divide-line rounded-2xl border border-line bg-surface">
            {mine.map((g) => (
              <li key={g.code} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span className="min-w-0">
                  <span className="block font-medium text-ink">
                    {g.code} · {g.packageName}
                  </span>
                  <span className="block text-xs text-muted">
                    {G.seatStatuses[g.status] ?? g.status} · {G.phases[g.phase] ?? g.phase} · {G.needed(Math.min(g.paidCount, g.min), g.min)}
                  </span>
                </span>
                <Link href={`${GROUPS_HREF}/${g.code}`} className="shrink-0 text-sm font-semibold text-accent-ink underline-offset-2 hover:underline">
                  {G.open}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="pool">
        <h2 id="pool" className="text-base font-bold text-ink">
          {G.title}
        </h2>
        {cards.length === 0 ? (
          <p className="mt-3 text-sm text-muted">{G.empty}</p>
        ) : (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {cards.map((c) => {
              const share = Math.min(1, c.paidCount / c.max);
              const ready = c.paidCount >= c.min;
              return (
                <li key={c.code}>
                  <Card className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-sm font-semibold text-ink">{c.code}</p>
                        <p className="text-xs text-muted">
                          {c.packageName} · {G.seatPrice(c.seatPrice)}
                        </p>
                      </div>
                      <Badge tone={ready ? "accent" : "neutral"}>{G.members(c.paidCount, c.max)}</Badge>
                    </div>
                    <span className="mt-3 block h-1.5 overflow-hidden rounded-full bg-sunken" aria-hidden="true">
                      <span className={cx("block h-full rounded-full", ready ? "bg-meter-good" : "bg-accent")} style={{ width: `${share * 100}%` }} />
                    </span>
                    <p className="mt-2 flex justify-between text-xs text-faint">
                      <span>{G.age(hoursBetween(new Date(c.createdAt).getTime(), now))}</span>
                      <span>{G.timeLeft(hoursBetween(now, new Date(c.expiresAt).getTime()))}</span>
                    </p>
                    {canJoin && (
                      <Button type="button" size="sm" variant="secondary" className="mt-3 w-full" onClick={() => join(c.code)} disabled={pending}>
                        {busy === c.code ? <Loader label={G.join} /> : G.join}
                      </Button>
                    )}
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
