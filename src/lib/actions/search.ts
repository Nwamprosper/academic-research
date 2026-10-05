"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { EMPTY_FILTERS, hasFilters, MIN_YEAR, parseFilters, type SearchFilters } from "@/lib/academic/filters";
import { searchAcademicSources, upsertPapers } from "@/lib/academic/search";
import { AcademicSearchError } from "@/lib/academic/types";
import { getPlanConfig } from "@/lib/billing/config";
import { canCreateTopic } from "@/lib/billing/gate";
import { lockedWorkTypes, workTypeUpgradeMessage } from "@/lib/billing/locks";
import { PLANS_HREF } from "@/lib/billing/links";
import { SEARCH_COPY } from "@/lib/copy";
import { COINS_COPY } from "@/lib/copy/coins";
import { UPGRADE_COPY } from "@/lib/copy/upgrade";
import { db } from "@/lib/db";
import { guidedProjectFields } from "@/lib/projects/guided";
import { requireUser } from "@/lib/session";
import { cleanTopic, normalizeTopic } from "@/lib/topic";
import { homeRouteFor, isGuidedWorkType, isMaterialsFirst, normaliseWorkType, resolveProjectType, type MaterialsFirstType } from "@/lib/work-types";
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

async function fetchPapers(run: SearchRun): Promise<{ result: Fetched; failure?: undefined } | { failure: FormState }> {
  try {
    return { result: await searchAcademicSources({ ...run, perPage: PAGE_SIZE }) };
  } catch (error) {
    if (!(error instanceof AcademicSearchError)) throw error;
    console.warn("Academic search failed:", error.message);
    return error.retryable
      ? { failure: { error: SEARCH_COPY.busy, busy: "retry" } }
      : { failure: { error: SEARCH_COPY.unavailable, busy: "wait" } };
  }
}

async function storeSearch(userId: string, projectId: string, run: SearchRun, result: Fetched) {
  const paperIds = await upsertPapers(result.drafts);
  const { filters } = run;
  const search = await db.search.create({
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
    select: { id: true },
  });
  await db.project.update({ where: { id: projectId }, data: { updatedAt: new Date() } });
  revalidatePath("/", "layout");
  return search.id;
}

/** Materials-first projects keep their materials page at `/projects/[id]`; their papers live on the search page. */
function resultsHref(project: { id: string; projectType: string | null }, searchId: string) {
  return isMaterialsFirst(project.projectType) ? `/projects/${project.id}/searches/${searchId}` : `/projects/${project.id}`;
}

const guidedTextSchema = z.string().trim().max(200, SEARCH_COPY.guidedTooLong);

/** IT report and presentation: always a new project, opened on its guided page (no search). */
async function startGuidedProject(userId: string, plan: string, workType: "it-report" | "presentation" | MaterialsFirstType, raw: FormDataEntryValue | null) {
  const parsed = guidedTextSchema.safeParse(typeof raw === "string" ? raw : "");
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  if (isGuidedWorkType(workType)) {
    const limits = await getPlanConfig(plan);
    if (!limits.documentKinds.includes(workType)) return { error: UPGRADE_COPY.reasons.NEED_UPGRADE, upgradeHref: PLANS_HREF };
  }
  const allowed = await canCreateTopic(userId);
  if (!allowed.ok) return { error: COINS_COPY.topicLimit(allowed.limit), upgradeHref: PLANS_HREF };

  let projectId: string;
  try {
    const fields = guidedProjectFields(workType, parsed.data);
    const project = await db.project.create({ data: { userId, ...fields }, select: { id: true } });
    projectId = project.id;
  } catch (err) {
    console.error("Creating the project failed:", err);
    return { error: SEARCH_COPY.saveFailed };
  }
  revalidatePath("/", "layout");
  redirect(`/projects/${projectId}`);
}

/**
 * Home form. Research work types: one topic per project (the user's project for the same normalised topic is
 * reused and its work type updated), then the search results. IT report and presentation: a new guided project.
 */
export async function startResearchAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const workType = normaliseWorkType(String(formData.get("workType") ?? ""));
  if (lockedWorkTypes(await getPlanConfig(user.plan)).includes(workType)) return { error: workTypeUpgradeMessage(workType), upgradeHref: PLANS_HREF };
  if (homeRouteFor(workType) !== "search") {
    return startGuidedProject(user.id, user.plan, workType as "it-report" | "presentation" | MaterialsFirstType, formData.get("query"));
  }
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

  // Choosing a specific work type on home updates a matched project; "General research" leaves it as it is.
  const nextType = existing && workType !== "general" ? resolveProjectType(existing.projectType, workType) : null;
  if (existing && nextType && nextType !== existing.projectType) {
    const brief = existing.briefJson && typeof existing.briefJson === "object" && !Array.isArray(existing.briefJson) ? existing.briefJson : null;
    await db.project.update({
      where: { id: existing.id },
      data: { projectType: nextType, ...(brief ? { briefJson: { ...(brief as Prisma.JsonObject), project_type: nextType } } : {}) },
    });
  }

  const recent = existing?.searches[0];
  if (!filtered && existing && recent && Date.now() - recent.createdAt.getTime() < REUSE_SEARCH_MS) {
    await db.project.update({ where: { id: existing.id }, data: { updatedAt: new Date() } });
    revalidatePath("/", "layout");
    redirect(`/projects/${existing.id}`);
  }

  if (!existing) {
    const allowed = await canCreateTopic(user.id);
    if (!allowed.ok) return { error: COINS_COPY.topicLimit(allowed.limit), upgradeHref: PLANS_HREF };
  }

  const run = { query: existing?.topic ?? topic, filters };
  const fetched = await fetchPapers(run);
  if (fetched.failure) return fetched.failure;
  const { result } = fetched;

  let projectId: string;
  try {
    const project =
      existing ?? (await db.project.create({ data: { userId: user.id, title: topic, topic, topicKey, projectType: workType } }));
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
  const fetched = await fetchPapers(run);
  if (fetched.failure) return fetched.failure;
  const { result } = fetched;

  let searchId: string;
  try {
    searchId = await storeSearch(user.id, project.id, run, result);
  } catch (err) {
    console.error("Saving search results failed:", err);
    return { error: SEARCH_COPY.saveFailed };
  }

  redirect(resultsHref(project, searchId));
}

/**
 * Materials page, "Add research papers": searches the given topic (it becomes the project's topic) and opens
 * the results, where the student picks papers and continues to write.
 */
export async function findPapersForMaterialsAction(projectId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const project = await db.project.findFirst({ where: { id: projectId, userId: user.id }, select: { id: true, projectType: true } });
  if (!project) return { error: SEARCH_COPY.projectNotFound };
  const parsed = topicSchema.safeParse(formData.get("query"));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const run = { query: cleanTopic(parsed.data), filters: { ...EMPTY_FILTERS } };
  const fetched = await fetchPapers(run);
  if (fetched.failure) return fetched.failure;

  let searchId: string;
  try {
    await db.project.update({ where: { id: project.id }, data: { topic: run.query } });
    searchId = await storeSearch(user.id, project.id, run, fetched.result);
  } catch (err) {
    console.error("Saving search results failed:", err);
    return { error: SEARCH_COPY.saveFailed };
  }

  redirect(resultsHref(project, searchId));
}
