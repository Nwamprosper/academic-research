import "server-only";
import { z } from "zod";
import { GateError } from "@/lib/billing/errors";
import type { ReasonCode } from "@/lib/billing/types";
import { OUTPUT_COPY } from "@/lib/copy";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { kindOfTask, publicErrorMessage } from "./config";
import { createGeneration, runGeneration } from "./pipeline";
import { HIDDEN_TASKS, MAX_QUESTION_LENGTH, type OutputKind, type StreamEvent, type SummaryFormat } from "./types";

const bodySchema = z.object({
  outputId: z.string().min(1).max(64).optional(),
  format: z.enum(["basic", "detailed", "academic"] satisfies SummaryFormat[]).optional(),
  question: z.string().max(MAX_QUESTION_LENGTH * 2).optional(),
  instructions: z.string().max(MAX_QUESTION_LENGTH * 2).optional(),
});

const HEADERS = {
  "content-type": "application/x-ndjson; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

function line(event: StreamEvent): string {
  return `${JSON.stringify(event)}\n`;
}

function errorResponse(message: string, status: number, reason?: ReasonCode): Response {
  return new Response(line({ type: "error", message, ...(reason ? { reason } : {}) }), { status, headers: HEADERS });
}

type Context = { params: Promise<{ id: string }> };

/**
 * POST handler for one output kind. Body: `{ outputId }` to run a generation created by
 * `startGenerationAction`, or `{ format?, question? }` to create and run one directly.
 * Responds with newline-delimited JSON `StreamEvent`s.
 */
export function generationRoute(kind: OutputKind) {
  return async function POST(request: Request, { params }: Context): Promise<Response> {
    const user = await getCurrentUser();
    if (!user) return errorResponse(OUTPUT_COPY.errors.unauthorised, 401);
    const { id: projectId } = await params;

    let body: z.infer<typeof bodySchema>;
    try {
      body = bodySchema.parse(await request.json().catch(() => ({})));
    } catch {
      return errorResponse(OUTPUT_COPY.errors.invalidRequest, 400);
    }

    let generationId = body.outputId;
    try {
      if (generationId) {
        const existing = await db.generation.findFirst({
          where: { id: generationId, userId: user.id, projectId, task: { notIn: HIDDEN_TASKS } },
          select: { task: true },
        });
        if (!existing || kindOfTask(existing.task) !== kind) return errorResponse(OUTPUT_COPY.errors.notFound, 404);
      } else {
        generationId = await createGeneration({
          userId: user.id,
          projectId,
          kind,
          format: body.format,
          question: body.question,
          instructions: body.instructions,
        });
      }
    } catch (error) {
      // 402: the plan or coins do not allow the request (neutral message, reason code for the UI).
      if (error instanceof GateError) return errorResponse(error.message, 402, error.reason);
      return errorResponse(publicErrorMessage(error), 400);
    }

    const id = generationId;
    const encoder = new TextEncoder();
    let open = true;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const emit = (event: StreamEvent) => {
          if (!open) return;
          try {
            controller.enqueue(encoder.encode(line(event)));
          } catch {
            open = false;
          }
        };
        // Not tied to the client: a closed tab still lets the output finish and be saved.
        runGeneration(id, user.id, emit)
          .catch((error) => emit({ type: "error", message: publicErrorMessage(error) }))
          .finally(() => {
            if (!open) return;
            open = false;
            try {
              controller.close();
            } catch {}
          });
      },
      cancel() {
        open = false;
      },
    });
    return new Response(stream, { headers: HEADERS });
  };
}
