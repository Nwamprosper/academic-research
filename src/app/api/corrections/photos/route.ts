import { CORRECTIONS_COPY } from "@/lib/copy/corrections";
import { readCorrectionPhotos } from "@/lib/corrections/read";
import { MAX_PHOTOS_PER_READ } from "@/lib/corrections/types";
import { getCurrentUser } from "@/lib/session";

export const maxDuration = 120;

const E = CORRECTIONS_COPY.errors;
const P = CORRECTIONS_COPY.screen.photo;
const HEADERS = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
/** Upper bound on the whole request; each photo is checked against the plan's image size too. */
const MAX_REQUEST_BYTES = MAX_PHOTOS_PER_READ * 12 * 1024 * 1024;

/** Reads photos of marked pages (multipart field "photo", repeated). Photos are not kept. */
export async function POST(request: Request): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false, message: E.unauthorised }, { status: 401, headers: HEADERS });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_REQUEST_BYTES) return Response.json({ ok: false, message: P.tooBig }, { status: 413, headers: HEADERS });
  const form = await request.formData().catch(() => null);
  const files = (form?.getAll("photo") ?? []).filter((f): f is File => typeof f === "object" && f !== null && "arrayBuffer" in f);
  if (files.length > MAX_PHOTOS_PER_READ) return Response.json({ ok: false, message: P.tooMany(MAX_PHOTOS_PER_READ) }, { status: 400, headers: HEADERS });
  const photos = await Promise.all(files.map(async (f) => new Uint8Array(await f.arrayBuffer())));
  const result = await readCorrectionPhotos(user.id, photos);
  if (!result.ok) return Response.json({ ok: false, message: result.message, upgrade: result.upgrade ?? false }, { status: result.status, headers: HEADERS });
  return Response.json({ ok: true, photos: result.photos }, { headers: HEADERS });
}
