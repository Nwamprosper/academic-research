import { z } from "zod";
import { CORRECTIONS_COPY } from "@/lib/copy/corrections";
import { isFail, loadTarget, previewCorrections, startRound } from "@/lib/corrections/service";
import { cleanItems, MAX_ROUND_SECTIONS } from "@/lib/corrections/types";
import { getCurrentUser } from "@/lib/session";

const E = CORRECTIONS_COPY.errors;
const HEADERS = { "cache-control": "no-store", "x-content-type-options": "nosniff" };

const bodySchema = z.object({
  /** "preview" places the corrections and prices them; "start" begins the round on `sectionIds`. */
  step: z.enum(["preview", "start"]),
  items: z.array(z.unknown()).min(1),
  sectionIds: z.array(z.string().max(20)).max(MAX_ROUND_SECTIONS * 2).optional(),
});

type Context = { params: Promise<{ id: string; outputId: string }> };

/** Checks corrections before confirming (`{ ok, preview }`), or starts them (`{ ok, roundId }`). */
export async function POST(request: Request, { params }: Context): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false, message: E.unauthorised }, { status: 401, headers: HEADERS });
  const { id: projectId, outputId } = await params;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  const items = parsed.success ? cleanItems(parsed.data.items) : null;
  if (!parsed.success || !items) return Response.json({ ok: false, message: E.invalid }, { status: 400, headers: HEADERS });

  const target = await loadTarget(user.id, outputId, projectId);
  if (isFail(target)) return Response.json({ ok: false, message: target.message }, { status: target.status, headers: HEADERS });

  if (parsed.data.step === "preview") {
    const preview = await previewCorrections(user.id, target, items);
    return Response.json({ ok: true, preview }, { headers: HEADERS });
  }
  const started = await startRound(user.id, target, items, parsed.data.sectionIds ?? []);
  if (!started.ok) return Response.json({ ok: false, message: started.message, reason: started.reason }, { status: started.status, headers: HEADERS });
  return Response.json({ ok: true, roundId: started.roundId }, { headers: HEADERS });
}
