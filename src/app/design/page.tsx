import type { Metadata } from "next";
import { StepIndicator } from "@/components/step-indicator";
import { Badge, Button, Card, FormMessage, Input, Label, Spinner } from "@/components/ui";

export const metadata: Metadata = { title: "Design", robots: { index: false, follow: false } };

const SWATCHES = [
  ["ink", "bg-brand-ink"],
  ["teal", "bg-brand-teal"],
  ["teal-hover", "bg-accent-hover"],
  ["teal-pressed", "bg-accent-pressed"],
  ["mint", "bg-mint"],
  ["teal-50", "bg-accent-soft"],
  ["mist", "bg-canvas"],
  ["line", "bg-line"],
  ["slate", "bg-muted"],
] as const;

const TYPE = [
  ["H1 28/34", "text-[length:var(--text-h1)] leading-[var(--text-h1-leading)] font-display font-semibold"],
  ["H2 22/28", "text-[length:var(--text-h2)] leading-[var(--text-h2-leading)] font-display font-semibold"],
  ["H3 20/26", "text-[length:var(--text-h3)] leading-[var(--text-h3-leading)] font-display font-semibold"],
  ["Body 16/26", "text-[length:var(--text-body)] leading-[var(--text-body-leading)]"],
  ["Small 14/20", "text-[length:var(--text-small)] leading-[var(--text-small-leading)]"],
  ["Caption 12/16", "text-[length:var(--text-caption)] leading-[var(--text-caption-leading)]"],
] as const;

function Sheet({ theme, title }: { theme?: "dark"; title: string }) {
  return (
    <section data-theme={theme} className="space-y-8 rounded-2xl border border-line bg-canvas p-5 text-ink sm:p-8">
      <h2 className="font-display text-[length:var(--text-h2)] font-semibold">{title}</h2>

      <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
        {SWATCHES.map(([name, bg]) => (
          <div key={name} className="space-y-1.5">
            <div className={`h-12 rounded-lg border border-line ${bg}`} />
            <p className="text-xs text-muted">{name}</p>
          </div>
        ))}
      </div>

      <div className="space-y-3">
        {TYPE.map(([label, cls]) => (
          <p key={label} className={cls}>
            {label}: Research that cites its sources
          </p>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button>Primary</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="danger">Danger</Button>
        <Button loading>Loading</Button>
        <Button disabled>Disabled</Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Badge>Neutral</Badge>
        <Badge tone="oa">Open access</Badge>
        <Badge tone="paywall">Paywalled</Badge>
        <Badge tone="accent">Accent</Badge>
        <Spinner className="size-5" />
      </div>

      <Card className="max-w-md space-y-3">
        <div>
          <Label htmlFor={`topic-${title}`}>Topic</Label>
          <Input id={`topic-${title}`} placeholder="Enter a research topic" />
        </div>
        <FormMessage error="Something went wrong." />
        <FormMessage message="Saved." />
      </Card>

      <StepIndicator current={2} />
    </section>
  );
}

export default function DesignPage() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 bg-canvas px-4 py-10 text-ink">
      <h1 className="font-display text-[length:var(--text-h1)] font-semibold leading-[var(--text-h1-leading)]">Libresci design</h1>
      <Sheet title="Light" />
      <Sheet theme="dark" title="Dark" />
    </main>
  );
}
