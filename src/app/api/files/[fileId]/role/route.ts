import { after } from "next/server";
import { UPLOADS_COPY } from "@/lib/copy/uploads";
import { getCurrentUser } from "@/lib/session";
import { isFileRole } from "@/lib/templates/format-guide";
import { analyseFormatGuide } from "@/lib/templates/format-guide-ai";
import { setFileRole } from "@/lib/uploads/service";

/**
 * Sets the role of one of the owner's files: body `{ "role": "material" | "chapter_upload" | "format_guide" }`.
 * A new format guide replaces the project's previous one; its format is read in the background.
 */
export async function PUT(request: Request, ctx: RouteContext<"/api/files/[fileId]/role">): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: UPLOADS_COPY.errors.unauthorised }, { status: 401 });
  const { fileId } = await ctx.params;
  const body: unknown = await request.json().catch(() => null);
  const role = body && typeof body === "object" ? (body as { role?: unknown }).role : undefined;
  if (!fileId || fileId.length > 64 || !isFileRole(role)) return Response.json({ error: UPLOADS_COPY.errors.invalidRequest }, { status: 400 });

  const result = await setFileRole(user.id, fileId, role);
  if (!result.ok) {
    const status = result.message === UPLOADS_COPY.errors.fileNotFound ? 404 : 409;
    return Response.json({ error: result.message }, { status });
  }
  if (result.analyse) after(() => analyseFormatGuide(fileId));
  return Response.json({ ok: true, role });
}
