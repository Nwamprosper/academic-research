import "server-only";
import { getPlanConfig } from "@/lib/billing/config";
import { canStartFullDocument, fullDocumentActionFor, type FullDocumentAction } from "@/lib/billing/full-document";
import { ownWorkOf, storedBrief } from "@/lib/brief/schema";
import { FULL_DOCUMENT_COPY } from "@/lib/copy/full-document";
import { db } from "@/lib/db";
import { citationStyleOf } from "@/lib/export/references";
import type { CitationStyleId } from "@/lib/ai/citations";
import { resolveProjectLayout } from "@/lib/templates/project-layout";
import { formatGuideSummary } from "@/lib/templates/summary";
import { activeDocument } from "./runner";
import { planSegments, previewKeys, previewPrice, requiredUploads } from "./plan";
import { documentNounFor, isChapteredWorkType, sourceMinimum, type DocumentNoun } from "./types";
import { isHigherDegree } from "@/lib/work-types";

const S = FULL_DOCUMENT_COPY.setup;

const GUIDE_STYLES: Record<string, CitationStyleId> = { apa: "apa", harvard: "harvard", mla: "mla", chicago: "chicago", vancouver: "vancouver", ieee: "ieee" };

/** `locked`: beyond a Free-plan preview. */
export type SetupStep = { key: string; text: string; upload: boolean; locked: boolean };

/**
 * What a paid student may write now: the preliminary pages and the first `upTo` chapters (null: the whole
 * document), its price, the steps it leaves for later, and whether the coins cover it.
 */
export type SetupPart = { upTo: number | null; label: string; price: number; keys: string[]; canStart: boolean; blockedMessage: string | null };

export type SetupView = {
  projectId: string;
  projectTitle: string;
  action: FullDocumentAction;
  noun: DocumentNoun;
  higherDegree: boolean;
  basics: { label: string; value: string | null }[];
  briefConfirmed: boolean;
  supervisor: string;
  format: { guideName: string | null; summary: string; guideStyle: CitationStyleId | null; projectStyle: CitationStyleId };
  steps: SetupStep[];
  uploadTitles: string[];
  /** Coins held now (the preview's share on Free). */
  price: number;
  fullPrice: number;
  preview: boolean;
  /** "Chapter One" (or the first section's title): the last part a preview writes. */
  previewFirst: string;
  canStart: boolean;
  blockedMessage: string | null;
  upgrade: boolean;
  sources: { have: number; need: number };
  plan: string;
  /** Paid plans with two or more chapters: write only some chapters now; empty otherwise. */
  parts: SetupPart[];
};

const COIN_REASONS = new Set(["OUT_OF_COINS", "RESERVE"]);

/** Everything the setup screen shows; null when the project is missing or its work type has no full document. */
export async function setupView(userId: string, projectId: string): Promise<SetupView | { redirect: string } | null> {
  const project = await db.project.findFirst({
    where: { id: projectId, userId },
    select: {
      id: true,
      title: true,
      topic: true,
      projectType: true,
      formatCache: true,
      briefJson: true,
      briefConfirmedAt: true,
      citationStyle: true,
      schoolFormat: true,
      user: { select: { plan: true } },
      _count: { select: { savedPapers: { where: { tier: "core" } } } },
    },
  });
  if (!project) return null;
  const action = fullDocumentActionFor(project.projectType);
  if (!action) return null;
  const active = await activeDocument(userId, projectId);
  if (active) return { redirect: `/projects/${projectId}/documents/${active.id}` };

  const brief = storedBrief(project);
  const projectStyle = citationStyleOf(project.citationStyle);
  const workType = project.projectType ?? "";
  const [files, { layout, guide }, plan] = await Promise.all([
    db.projectFile.count({ where: { userId, projectId, status: "ready", role: "material" } }),
    resolveProjectLayout({ kind: "full-document", project, documentFormat: brief?.document_format, country: brief?.country, citationStyle: projectStyle, read: false }),
    getPlanConfig(project.user.plan),
  ]);
  const chaptered = isChapteredWorkType(workType);
  const segments = planSegments(layout.template, { workType, studyType: "quantitative" });
  const check = await canStartFullDocument(userId, project.projectType, { previewOf: (full) => previewPrice(action, segments, full) });
  const unlocked = check.preview ? previewKeys(segments) : null;
  const steps: SetupStep[] = segments.map((s) => {
    const locked = Boolean(unlocked && !unlocked.has(s.key));
    if (s.role === "prelims") return { key: s.key, text: S.steps.prelims, upload: false, locked };
    if (s.role === "abstract") return { key: s.key, text: S.steps.abstract, upload: false, locked };
    if (s.role === "consistency") return { key: s.key, text: S.steps.consistency, upload: false, locked };
    const name = FULL_DOCUMENT_COPY.chapterName(s.number ?? 0, s.title, chaptered);
    if (s.kind === "fit_upload") return { key: s.key, text: S.steps.upload(name), upload: true, locked };
    if (s.upload) return { key: s.key, text: S.steps.uploadOptional(name), upload: false, locked };
    return { key: s.key, text: S.steps.chapter(chaptered ? `${name}: ${s.title}` : s.title), upload: false, locked };
  });
  const first = segments.find((s) => s.role === "chapter");
  const chapters = segments.filter((s) => s.role === "chapter");
  const parts: SetupPart[] = [];
  if (!check.preview && check.action && chapters.length >= 2) {
    const all = segments.map((s) => s.key);
    parts.push({ upTo: null, label: S.parts.whole, price: check.fullPrice, keys: all, canStart: check.ok, blockedMessage: check.ok ? null : check.message });
    for (let upTo = chapters.length - 1; upTo >= 1; upTo--) {
      const price = previewPrice(action, segments, check.fullPrice, upTo);
      // A shortfall for the whole document may still leave enough for fewer chapters.
      const partCheck =
        check.ok || !COIN_REASONS.has(check.reason ?? "")
          ? check
          : await canStartFullDocument(userId, project.projectType, { partOf: (full) => previewPrice(action, segments, full, upTo) });
      const ok = partCheck.ok;
      parts.push({
        upTo,
        label: upTo === 1 ? S.parts.first(FULL_DOCUMENT_COPY.chapterName(1, chapters[0].title, chaptered)) : S.parts.upTo(upTo),
        price,
        keys: [...previewKeys(segments, upTo)],
        canStart: ok,
        blockedMessage: ok ? null : partCheck.message,
      });
    }
  }
  const guideStyleName = guide?.diff.formatting?.citation?.style?.toLowerCase() ?? "";
  const basicsLabels = S.basicsLabels;
  return {
    projectId,
    projectTitle: project.title || project.topic,
    action,
    noun: documentNounFor(action),
    higherDegree: isHigherDegree(workType),
    basics: [
      { label: basicsLabels.title, value: brief?.title_or_topic || project.title || null },
      { label: basicsLabels.student, value: brief?.student_name || null },
      { label: basicsLabels.matric, value: brief?.matric_number || null },
      { label: basicsLabels.department, value: brief?.department || null },
      { label: basicsLabels.faculty, value: brief?.faculty || null },
      { label: basicsLabels.institution, value: brief?.institution || null },
      { label: basicsLabels.supervisor, value: brief?.supervisor || null },
      { label: basicsLabels.submitted, value: brief?.end_date || null },
    ],
    briefConfirmed: Boolean(brief),
    supervisor: brief?.supervisor ?? "",
    format: { guideName: guide?.name ?? null, summary: formatGuideSummary(layout.formatting), guideStyle: GUIDE_STYLES[guideStyleName] ?? null, projectStyle },
    steps,
    uploadTitles: requiredUploads(segments).map((s) => FULL_DOCUMENT_COPY.chapterName(s.number ?? 0, s.title, chaptered)),
    price: check.price,
    fullPrice: check.fullPrice,
    preview: check.preview,
    previewFirst: first ? FULL_DOCUMENT_COPY.chapterName(first.number ?? 1, first.title, chaptered) : "",
    canStart: check.ok,
    blockedMessage: check.ok ? null : check.message,
    upgrade: !check.ok && check.reason === "NEED_UPGRADE",
    sources: { have: project._count.savedPapers + files + (ownWorkOf(project.briefJson) ? 1 : 0), need: sourceMinimum(action, workType) },
    plan: plan.id,
    parts,
  };
}
