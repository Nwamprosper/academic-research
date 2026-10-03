import { z } from "zod";
import { OUTPUT_COPY } from "@/lib/copy";
import { db } from "@/lib/db";
import { MAX_REWRITE_INSTRUCTIONS_LENGTH } from "@/lib/generation/types";
import { rewriteChapter } from "@/lib/it-report/rewrite";
import { getCurrentUser } from "@/lib/session";

export const maxDuration = 300;

const bodySchema = z.object({
  chapterId: z.string().min(1).max(40),
  instructions: z.string().max(MAX_REWRITE_INSTRUCTIONS_LENGTH * 2).optional(),
});

const HEADERS = { "cache-control": "no-store", "x-content-type-options": "nosniff" };

type Context = { params: Promise<{ id: string; outputId: string }> };

/** Rewrites one chapter of a finished report. Responds with `{ ok, message?, reason?, wallet? }`. */
export async function POST(request: Request, { params }: Context): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false, message: OUTPUT_COPY.errors.unauthorised }, { status: 401, headers: HEADERS });
  const { id: projectId, outputId } = await params;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, message: OUTPUT_COPY.errors.invalidRequest }, { status: 400, headers: HEADERS });

  const owned = await db.generation.findFirst({ where: { id: outputId, projectId, userId: user.id }, select: { id: true } });
  if (!owned) return Response.json({ ok: false, message: OUTPUT_COPY.errors.notFound }, { status: 404, headers: HEADERS });

  const result = await rewriteChapter({ userId: user.id, outputId, chapterId: parsed.data.chapterId, instructions: parsed.data.instructions });
  const status = result.ok ? 200 : result.reason ? 402 : 400;
  return Response.json(result, { status, headers: HEADERS });
}
