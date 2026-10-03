"use server";

import { revalidatePath } from "next/cache";
import { publicErrorMessage } from "@/lib/generation/config";
import { createGeneration } from "@/lib/generation/pipeline";
import type { OutputKind, SummaryFormat } from "@/lib/generation/types";
import { requireUser } from "@/lib/session";

const KINDS: OutputKind[] = ["lit-review", "background", "summary", "qa"];
const FORMATS: SummaryFormat[] = ["basic", "detailed", "academic"];

export type StartResult = { ok: true; outputId: string } | { ok: false; message: string };

/**
 * Checks the request and creates a pending output; the output page then streams it from the
 * matching route handler. Problems come back as formal messages for the next-step bar.
 */
export async function startGenerationAction(
  projectId: string,
  kind: OutputKind,
  options: { format?: SummaryFormat; question?: string } = {},
): Promise<StartResult> {
  const user = await requireUser();
  if (!KINDS.includes(kind) || (options.format && !FORMATS.includes(options.format))) {
    return { ok: false, message: publicErrorMessage(new Error("invalid")) };
  }
  try {
    const outputId = await createGeneration({
      userId: user.id,
      projectId,
      kind,
      format: options.format,
      question: typeof options.question === "string" ? options.question : undefined,
    });
    revalidatePath(`/projects/${projectId}`);
    return { ok: true, outputId };
  } catch (error) {
    return { ok: false, message: publicErrorMessage(error) };
  }
}
