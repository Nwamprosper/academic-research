"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { searchAcademicSources, upsertPapers } from "@/lib/academic/search";
import { AcademicSearchError, type SearchInput } from "@/lib/academic/types";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { cleanTopic, normalizeTopic } from "@/lib/topic";
import type { FormState } from "./state";

const PAGE_SIZE = 20;
/** A repeated topic reopens its last unfiltered search instead of querying the APIs again. */
const REUSE_SEARCH_MS = 24 * 60 * 60 * 1000;
const currentYear = new Date().getFullYear();

const topicSchema = z.string().trim().min(3, "Type at least 3 characters.").max(300, "Keep the topic under 300 characters.");

const optionalYear = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? Number(v) : null))
  .refine((v) => v === null || (Number.isInteger(v) && v >= 1800 && v <= currentYear + 1), {
    message: `Years must be between 1800 and ${currentYear + 1}.`,
  });

const filterSchema = z
  .object({
    yearFrom: optionalYear,
    yearTo: optionalYear,
    openAccessOnly: z
      .string()
      .optional()
      .transform((v) => v === "on"),
  })
  .refine((v) => !v.yearFrom || !v.yearTo || v.yearFrom <= v.yearTo, {
    message: "“From” year must be before “to” year.",
  });

type Fetched = Awaited<ReturnType<typeof searchAcademicSources>>;

async function fetchPapers(input: Omit<SearchInput, "perPage">): Promise<{ result?: Fetched; error?: string }> {
  try {
    return { result: await searchAcademicSources({ ...input, perPage: PAGE_SIZE }) };
  } catch (error) {
    if (error instanceof AcademicSearchError) {
      return { error: `Search failed: ${error.message}. Try again in a moment.` };
    }
    throw error;
  }
}

async function storeSearch(userId: string, projectId: string, input: Omit<SearchInput, "perPage">, result: Fetched) {
  const paperIds = await upsertPapers(result.drafts);
  await db.search.create({
    data: {
      userId,
      projectId,
      query: input.query,
      yearFrom: input.yearFrom,
      yearTo: input.yearTo,
      openAccessOnly: input.openAccessOnly,
      totalResults: result.totalResults,
      hits: { create: paperIds.map((paperId, i) => ({ paperId, rank: i + 1 })) },
    },
  });
  await db.project.update({ where: { id: projectId }, data: { updatedAt: new Date() } });
  revalidatePath("/", "layout");
}

/** Home search: one topic per project. Reuses the user's project for the same normalized topic. */
export async function startResearchAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = topicSchema.safeParse(formData.get("query"));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const topic = cleanTopic(parsed.data);
  const topicKey = normalizeTopic(parsed.data);
  if (topicKey.length < 3) return { error: "Type at least 3 characters." };

  const existing = await db.project.findFirst({
    where: { userId: user.id, topicKey },
    orderBy: { updatedAt: "desc" },
    include: {
      searches: {
        where: { yearFrom: null, yearTo: null, openAccessOnly: false },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });

  const recent = existing?.searches[0];
  if (existing && recent && Date.now() - recent.createdAt.getTime() < REUSE_SEARCH_MS) {
    await db.project.update({ where: { id: existing.id }, data: { updatedAt: new Date() } });
    revalidatePath("/", "layout");
    redirect(`/projects/${existing.id}`);
  }

  const input = { query: existing?.topic ?? topic, yearFrom: null, yearTo: null, openAccessOnly: false };
  const { result, error } = await fetchPapers(input);
  if (!result) return { error };

  let projectId: string;
  try {
    const project = existing ?? (await db.project.create({ data: { userId: user.id, title: topic, topic, topicKey } }));
    projectId = project.id;
    await storeSearch(user.id, project.id, input, result);
  } catch (err) {
    console.error("Saving search results failed:", err);
    return { error: "The results could not be saved. Try again in a moment." };
  }

  redirect(`/projects/${projectId}`);
}

/** Project page: re-run the project's topic with filters. */
export async function refineSearchAction(projectId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const project = await db.project.findFirst({ where: { id: projectId, userId: user.id } });
  if (!project) return { error: "Project not found." };

  const parsed = filterSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const input = { query: project.topic, ...parsed.data };
  const { result, error } = await fetchPapers(input);
  if (!result) return { error };

  try {
    await storeSearch(user.id, project.id, input, result);
  } catch (err) {
    console.error("Saving search results failed:", err);
    return { error: "The results could not be saved. Try again in a moment." };
  }

  redirect(`/projects/${project.id}`);
}
