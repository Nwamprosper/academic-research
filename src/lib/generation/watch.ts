import "server-only";
import { getWalletSummary } from "@/lib/billing/gate";
import { OUTPUT_COPY } from "@/lib/copy";
import { db } from "@/lib/db";
import type { GenerationStatus, StreamEvent } from "./types";

const POLL_MS = 1500;
/** Stop watching a little before the route's 300 s limit; the page then refreshes and shows the saved state. */
const WATCH_MS = 270_000;

const line = (event: StreamEvent) => `${JSON.stringify(event)}\n`;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * A newline-delimited stream of progress read from the database (polled), never from the running job:
 * finished sections as they are saved, then `done` or `error`. Closing it does not touch the job.
 */
export function watchGeneration(generationId: string, userId: string, signal?: AbortSignal): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let open = true;
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: StreamEvent) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(line(event)));
        } catch {
          open = false;
        }
      };
      const finish = () => {
        if (!open) return;
        open = false;
        try {
          controller.close();
        } catch {}
      };
      signal?.addEventListener("abort", () => (open = false));
      try {
        emit({ type: "generation", id: generationId });
        const sent = new Set<number>();
        const started = Date.now();
        while (open && Date.now() - started < WATCH_MS) {
          const job = await db.generation.findFirst({ where: { id: generationId, userId }, select: { status: true, error: true } });
          if (!job) {
            emit({ type: "error", message: OUTPUT_COPY.errors.notFound });
            break;
          }
          const sections = await db.generationSection.findMany({
            where: { generationId, status: "done" },
            orderBy: { index: "asc" },
            select: { index: true, title: true, content: true },
          });
          for (const section of sections) {
            if (sent.has(section.index)) continue;
            sent.add(section.index);
            emit({ type: "section", title: section.title });
            emit({ type: "delta", text: section.content ?? "" });
          }
          const status = job.status as GenerationStatus;
          if (status === "pending" || status === "streaming" || status === "validating") {
            emit({ type: "stage", stage: status === "pending" ? "preparing" : "writing" });
          } else if (status === "failed") {
            emit({ type: "error", message: job.error ?? OUTPUT_COPY.errors.failed });
            break;
          } else {
            // complete, flagged, paused or cancelled: the page reloads and shows the saved state.
            const wallet = status === "complete" ? await getWalletSummary(userId).catch(() => undefined) : undefined;
            emit({ type: "done", id: generationId, status, wallet });
            break;
          }
          await sleep(POLL_MS);
        }
        // Out of watching time with the job still running: the page refresh shows it as still writing.
        if (open && Date.now() - started >= WATCH_MS) emit({ type: "done", id: generationId, status: "streaming" });
      } catch {
        emit({ type: "error", message: OUTPUT_COPY.errors.connection });
      } finally {
        finish();
      }
    },
    cancel() {
      open = false;
    },
  });
}
