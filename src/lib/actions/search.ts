"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { EMPTY_FILTERS, hasFilters, MIN_YEAR, parseFilters, type SearchFilters } from "@/lib/academic/filters";
import { searchAcademicSources, upsertPapers } from "@/lib/academic/search";
import { AcademicSearchError } from "@/lib/academic/types";
import { SEARCH_COPY } from "@/lib/copy";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { cleanTopic, normalizeTopic } from "@/lib/topic";
import type { FormState } from "./state";

const PAGE_SIZE = 20;
/** A repeated topic reopens its last unfiltered search instead of querying the APIs again. */
const REUSE_SEARCH_MS = 24 * 60 * 60 * 1000;

const topicSchema = z.string().trim().min(3, SEARCH_COPY.topicTooShort).max(300, SEARCH_COPY.topicTooLong);

type SearchRun = { query: string; filters: SearchFilters };

/** Reads the panel's JSON `filters` field. Missing or empty means no filters. */
function readFilters(formData: FormData): { filters: SearchFilters; error?: undefined } | { error: string } {
  const raw = formData.get("filters");
  if (typeof raw !== "string" || !raw.trim()) return { filters: { ...EMPTY_FILTERS } };

  let json: Record<string, unknown>;
  try {
    json = JSON.parse(raw);
  } catch {
    return { error: SEARCH_COPY.invalidFilters };
  }
  if (!json || typeof json !== "object") return { error: SEARCH_COPY.invalidFilters };

  const maxYear = new Date().getFullYear() + 1;
  for (const key of ["yearFrom", "yearTo"] as const) {
    const v = json[key];
    if (v == null || v === "") continue;
    if (typeof v !== "number" || !Number.isInteger(v) || v < MIN_YEAR || v > maxYear) {
      return { error: SEARCH_COPY.yearRange(MIN_YEAR, maxYear) };
    }
  }
  const minCitations = json.minCitations;
  if (minCitations != null && (typeof minCitations !== "number" || !Number.isInteger(minCitations) || minCitations < 0)) {
    return { error: SEARCH_COPY.citationsInvalid };
  }

  const filters = parseFilters(json);
  if (filters.yearFrom && filters.yearTo && filters.yearFrom > filters.yearTo) return { error: SEARCH_COPY.yearOrder };
  return { filters };
}

type Fetched = Awaited<ReturnType<typeof searchAcademicSources>>;

async function fetchPapers(run: SearchRun): Promise<{ result?: Fetched; error?: string }> {
  try {
    return { result: await searchAcademicSources({ ...run, perPage: PAGE_SIZE }) };
  } catch (error) {
    if (error instanceof AcademicSearchError) return { error: SEARCH_COPY.failed(error.message) };
    throw error;
  }
}

async function storeSearch(userId: string, projectId: string, run: SearchRun, result: Fetched) {
  const paperIds = await upsertPapers(result.drafts);
  const { filters } = run;
  await db.search.create({
    data: {
      userId,
      projectId,
      query: run.query,
      yearFrom: filters.yearFrom,
      yearTo: filters.yearTo,
      openAccessOnly: filters.openAccessOnly,
      filters: hasFilters(filters) ? (filters as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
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
  const read = readFilters(formData);
  if (read.error !== undefined) return { error: read.error };
  const { filters } = read;
  const filtered = hasFilters(filters);

  const topic = cleanTopic(parsed.data);
  const topicKey = normalizeTopic(parsed.data);
  if (topicKey.length < 3) return { error: SEARCH_COPY.topicTooShort };

  const existing = await db.project.findFirst({
    where: { userId: user.id, topicKey },
    orderBy: { updatedAt: "desc" },
    include: {
      searches: {
        where: { yearFrom: null, yearTo: null, openAccessOnly: false, filters: { equals: Prisma.DbNull } },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });

  const recent = existing?.searches[0];
  if (!filtered && existing && recent && Date.now() - recent.createdAt.getTime() < REUSE_SEARCH_MS) {
    await db.project.update({ where: { id: existing.id }, data: { updatedAt: new Date() } });
    revalidatePath("/", "layout");
    redirect(`/projects/${existing.id}`);
  }

  const run = { query: existing?.topic ?? topic, filters };
  const { result, error } = await fetchPapers(run);
  if (!result) return { error };

  let projectId: string;
  try {
    const project = existing ?? (await db.project.create({ data: { userId: user.id, title: topic, topic, topicKey } }));
    projectId = project.id;
    await storeSearch(user.id, project.id, run, result);
  } catch (err) {
    console.error("Saving search results failed:", err);
    return { error: SEARCH_COPY.saveFailed };
  }

  redirect(`/projects/${projectId}`);
}

/** Project page: re-run the project's topic with the submitted filters (none = unfiltered). */
export async function refineSearchAction(projectId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const project = await db.project.findFirst({ where: { id: projectId, userId: user.id } });
  if (!project) return { error: SEARCH_COPY.projectNotFound };

  const read = readFilters(formData);
  if (read.error !== undefined) return { error: read.error };

  const run = { query: project.topic, filters: read.filters };
  const { result, error } = await fetchPapers(run);
  if (!result) return { error };

  try {
    await storeSearch(user.id, project.id, run, result);
  } catch (err) {
    console.error("Saving search results failed:", err);
    return { error: SEARCH_COPY.saveFailed };
  }

  redirect(`/projects/${project.id}`);
}
