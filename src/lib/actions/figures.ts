"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { FIGURES_COPY } from "@/lib/copy/figures";
import { acceptFigures, deleteFigure, FigureError, listFigures, updateFigure } from "@/lib/figures/service";
import { MAX_CAPTION, MAX_CREDIT, MAX_PLACEMENT, type FigureItem } from "@/lib/figures/types";
import { getCurrentUser } from "@/lib/session";

export type FigureActionResult = { ok: true } | { ok: false; message: string };

const idSchema = z.string().min(1).max(40);

const updateSchema = z.object({
  caption: z.string().max(MAX_CAPTION * 2),
  credit: z.string().max(MAX_CREDIT * 2).nullable(),
  rightsConfirmed: z.boolean(),
  chapter: z.number().int().min(1).max(20).nullable(),
  placement: z.string().max(MAX_PLACEMENT * 2).nullable(),
});

export type FigureForm = z.infer<typeof updateSchema>;

function failure(error: unknown, fallback: string): FigureActionResult {
  if (error instanceof FigureError) return { ok: false, message: error.message };
  console.error(JSON.stringify({ event: "figures.action_failed", error: error instanceof Error ? error.name : "UnknownError" }));
  return { ok: false, message: fallback };
}

/** The project's figures, for polling while images are prepared. */
export async function listFiguresAction(projectId: string): Promise<FigureItem[] | null> {
  const user = await getCurrentUser();
  const id = z.string().min(1).max(64).safeParse(projectId);
  if (!user || !id.success) return null;
  return listFigures(user.id, id.data);
}

export type OrganogramView = { id: string; status: FigureItem["status"]; src: string | null; error: string | null; width: number | null; height: number | null };

/** The company's organisational chart (Company step), for loading and polling while the image is prepared. */
export async function organogramAction(projectId: string): Promise<OrganogramView | null> {
  const user = await getCurrentUser();
  const id = z.string().min(1).max(64).safeParse(projectId);
  if (!user || !id.success) return null;
  const [f] = await listFigures(user.id, id.data, "organogram");
  return f ? { id: f.id, status: f.status, src: f.src, error: f.error, width: f.width, height: f.height } : null;
}

/** Saves the caption (confirmed by saving it), credit, rights and placement of a figure. */
export async function saveFigureAction(figureId: string, form: FigureForm): Promise<FigureActionResult> {
  const user = await getCurrentUser();
  const id = idSchema.safeParse(figureId);
  const input = updateSchema.safeParse(form);
  if (!user || !id.success || !input.success) return { ok: false, message: FIGURES_COPY.errors.saveFailed };
  try {
    await updateFigure(user.id, id.data, { ...input.data, confirmCaption: true });
    return { ok: true };
  } catch (error) {
    return failure(error, FIGURES_COPY.errors.saveFailed);
  }
}

/** Wizard step "Photos": confirms the project's photos, with captions and a place in Chapter Three. */
export async function acceptFiguresAction(projectId: string): Promise<{ ok: true; count: number } | { ok: false; message: string }> {
  const user = await getCurrentUser();
  const id = z.string().min(1).max(64).safeParse(projectId);
  if (!user || !id.success) return { ok: false, message: FIGURES_COPY.errors.saveFailed };
  try {
    return { ok: true, count: await acceptFigures(user.id, id.data) };
  } catch (error) {
    return failure(error, FIGURES_COPY.errors.saveFailed) as { ok: false; message: string };
  }
}

export async function deleteFigureAction(figureId: string): Promise<FigureActionResult> {
  const user = await getCurrentUser();
  const id = idSchema.safeParse(figureId);
  if (!user || !id.success) return { ok: false, message: FIGURES_COPY.errors.removeFailed };
  try {
    const projectId = await deleteFigure(user.id, id.data);
    revalidatePath(`/projects/${projectId}`);
    revalidatePath("/account");
    return { ok: true };
  } catch (error) {
    return failure(error, FIGURES_COPY.errors.removeFailed);
  }
}
