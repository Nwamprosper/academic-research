import { CORRECTIONS_COPY } from "@/lib/copy/corrections";
import { advanceRound, getRound } from "@/lib/corrections/service";
import { getCurrentUser } from "@/lib/session";

export const maxDuration = 300;

const E = CORRECTIONS_COPY.errors;
const HEADERS = { "cache-control": "no-store", "x-content-type-options": "nosniff" };

type Context = { params: Promise<{ roundId: string }> };

/** The round as it is now. */
export async function GET(_request: Request, { params }: Context): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false, message: E.unauthorised }, { status: 401, headers: HEADERS });
  const round = await getRound(user.id, (await params).roundId);
  if (!round) return Response.json({ ok: false, message: E.notFound }, { status: 404, headers: HEADERS });
  return Response.json({ ok: true, round }, { headers: HEADERS });
}

/** Rewrites the next sections of the round and responds with the round afterwards. */
export async function POST(_request: Request, { params }: Context): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false, message: E.unauthorised }, { status: 401, headers: HEADERS });
  try {
    const round = await advanceRound(user.id, (await params).roundId);
    if (!round) return Response.json({ ok: false, message: E.notFound }, { status: 404, headers: HEADERS });
    return Response.json({ ok: true, round }, { headers: HEADERS });
  } catch (error) {
    console.error(JSON.stringify({ event: "corrections.advance_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    return Response.json({ ok: false, message: E.failed }, { status: 500, headers: HEADERS });
  }
}
