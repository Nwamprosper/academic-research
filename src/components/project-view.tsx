import Link from "next/link";
import { redirect } from "next/navigation";
import type { Paper } from "@/generated/prisma/client";
import { filtersSummary, storedSearchFilters } from "@/lib/academic/filters";
import { nextStepActions, toNextStepPricing } from "@/lib/billing/actions";
import { getPlanConfig } from "@/lib/billing/config";
import { getWalletSummary, previewActions } from "@/lib/billing/gate";
import { exportFormatState, lockedWorkTypes, uploadState } from "@/lib/billing/locks";
import { briefExtractionAvailable } from "@/lib/brief/extract";
import { normaliseBrief, ownWorkOf, storedBrief, type Brief } from "@/lib/brief/schema";
import { citationStyleOf } from "@/lib/export/references";
import { recentRuns } from "@/lib/analysis/service";
import { listFigures } from "@/lib/figures/service";
import { planSegments } from "@/lib/full-document/plan";
import { IT_REPORT_CHAPTERS } from "@/lib/it-report/chapters";
import { resolveProjectLayout } from "@/lib/templates/project-layout";
import { formatGuideSummary } from "@/lib/templates/summary";
import { OUTPUT_COPY, PROJECT_COPY } from "@/lib/copy";
import { MATERIALS_COPY } from "@/lib/copy/materials";
import { db } from "@/lib/db";
import { relativeDay } from "@/lib/format";
import { expireStaleGenerations } from "@/lib/generation/stale";
import { fullDocumentOffer, fullDocumentOutputs } from "@/lib/full-document/offer";
import { profileDocType } from "@/lib/schools/profile";
import { schoolFor } from "@/lib/templates/schools";
import { HIDDEN_TASKS, outputKindOf, outputTitle } from "@/lib/generation/types";
import { isGuidedWorkType, isMaterialsFirst, normaliseWorkType } from "@/lib/work-types";
import { CitationExportButton } from "./citation-export-button";
import { CoinPill } from "./coin-pill";
import type { FiguresConfig } from "./figures-panel";
import { GuidedProject } from "./guided-project";
import { SiwesWizard } from "./siwes-wizard";
import { MaterialsProject, type GuideView } from "./materials-project";
import type { ProjectPanelData } from "./next-step-bar";
import { QualityTierSelect } from "./quality-tier-select";
import { SchoolFormatSelect } from "./school-format-select";
import { WorkTypeSelect } from "./work-type-select";
import { effectiveTier, suggestTier } from "@/lib/quality/tier";
import { requireUser } from "@/lib/session";
import { storageMode } from "@/lib/uploads/blob";
import { isUploadKind } from "@/lib/uploads/kinds";
import { listProjectFiles, storageSummary } from "@/lib/uploads/service";
import { formatAuthors } from "./paper-meta";
import type { OutputItem } from "./project-outputs";
import { ProjectToolbar, type HistoryEntry } from "./project-toolbar";
import { ProjectWorkspace, type PaperItem, type PickItem } from "./project-workspace";
import { buttonClass } from "./ui";
import { ProjectOverview } from "./project-overview";
import { hubChapters } from "@/lib/projects/hub-chapters";

function toPaperItem(paper: Paper): PaperItem {
  return {
    id: paper.id,
    title: paper.title,
    authors: formatAuthors(paper.authors, 6),
    year: paper.year,
    venue: paper.venue,
    abstract: paper.abstract,
    isOpenAccess: paper.isOpenAccess,
    oaPdfUrl: paper.isOpenAccess ? paper.oaPdfUrl : null,
    missingFields: paper.missingFields,
  };
}

function toPickItem(paper: Paper, tier: string): PickItem {
  return { id: paper.id, title: paper.title, authors: formatAuthors(paper.authors, 2), year: paper.year, tier: tier === "reserve" ? "reserve" : "core" };
}

/** What the app read from the project's format guide: its name, format line and chapters (cached readings only). */
async function formatGuideView(
  project: { id: string; projectType: string | null; formatCache: unknown; citationStyle: string | null; schoolFormat?: string | null },
  brief: Brief | null,
): Promise<GuideView | null> {
  const { layout, guide } = await resolveProjectLayout({
    kind: "full-document",
    project,
    documentFormat: brief?.document_format,
    country: brief?.country,
    citationStyle: citationStyleOf(project.citationStyle),
    read: false,
  });
  if (!guide) return null;
  const chapters = planSegments(layout.template, { workType: project.projectType ?? "", studyType: "quantitative" })
    .filter((s) => s.role === "chapter")
    .map((s) => s.title);
  return { name: guide.name, summary: formatGuideSummary(layout.formatting), chapters };
}

async function loadFilesSection(userId: string, projectId: string) {
  const [initialFiles, initialStorage] = await Promise.all([listProjectFiles(userId, projectId), storageSummary(userId)]);
  return { mode: storageMode(), initialFiles, initialStorage };
}

/** The Figures panel: the project's figures and the chapters of its document (cached readings only). */
async function loadFiguresSection(
  userId: string,
  project: { id: string; projectType: string | null; formatCache: unknown; citationStyle: string | null; schoolFormat?: string | null },
  brief: Brief | null,
): Promise<FiguresConfig> {
  const workType = normaliseWorkType(project.projectType);
  const siwes = workType === "it-report";
  const [initial, chapters] = await Promise.all([
    listFigures(userId, project.id),
    siwes
      ? IT_REPORT_CHAPTERS.filter((c) => c.number != null).length
      : resolveProjectLayout({
          kind: "full-document",
          project,
          documentFormat: brief?.document_format,
          country: brief?.country,
          citationStyle: citationStyleOf(project.citationStyle),
          read: false,
        }).then(({ layout }) => planSegments(layout.template, { workType: project.projectType ?? "", studyType: "quantitative" }).filter((s) => s.role === "chapter").length),
  ]);
  return { initial, chapters: Math.max(1, chapters), siwes };
}

/** Shared by the project page (latest search) and the stored-search page (a specific one). */
export async function ProjectView({ projectId, searchId }: { projectId: string; searchId?: string }) {
  const user = await requireUser();
  const [plan] = await Promise.all([getPlanConfig(user.plan), expireStaleGenerations(new Date(), { projectId, userId: user.id })]);
  const project = await db.project.findFirst({
    where: { id: projectId, userId: user.id },
    include: {
      searches: {
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 25,
        select: { id: true, createdAt: true, yearFrom: true, yearTo: true, openAccessOnly: true, filters: true },
      },
      savedPapers: { orderBy: { createdAt: "desc" }, include: { paper: true } },
      generations: {
        where: { userId: user.id, task: { notIn: HIDDEN_TASKS } },
        orderBy: { createdAt: "desc" },
        take: 30,
        select: { id: true, task: true, format: true, question: true, title: true, status: true, createdAt: true },
      },
    },
  });
  if (!project) redirect("/");
  const uploadsOpen = uploadState(plan) === "open";
  const resultsOpen = uploadsOpen && plan.documentKinds.includes("results");
  const [prices, filesSection, figuresSection, runs, fullDocument, documentOutputs, wallet] = await Promise.all([
    previewActions(user.id, [...nextStepActions(plan), "brief"]),
    uploadsOpen ? loadFilesSection(user.id, project.id) : null,
    uploadsOpen ? loadFiguresSection(user.id, project, storedBrief(project)) : null,
    resultsOpen ? recentRuns(user.id, project.id) : null,
    fullDocumentOffer(user.id, project),
    fullDocumentOutputs(user.id, project.id),
    getWalletSummary(user.id),
  ]);
  const pricing = toNextStepPricing(plan, prices);
  const brief = storedBrief(project);
  const uploadKinds = plan.uploadKinds.filter(isUploadKind);
  const { searches, savedPapers: saved, generations } = project;
  const writtenOutputs: OutputItem[] = generations.map((g) => {
    const kind = outputKindOf(g.task);
    const when = `${relativeDay(g.createdAt)}, ${g.createdAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
    return {
      id: g.id,
      title: outputTitle(g, kind, OUTPUT_COPY.titles),
      meta: g.format ? OUTPUT_COPY.formatLabel[g.format] : undefined,
      when,
      status: g.status,
    };
  });
  const outputs: OutputItem[] = [...documentOutputs, ...writtenOutputs];

  const workType = normaliseWorkType(project.projectType);
  const panelData: ProjectPanelData = {
    brief: { initial: brief, raw: project.briefRaw, price: prices.brief, analysisAvailable: briefExtractionAvailable() },
    uploads: {
      state: uploadState(plan),
      config: filesSection
        ? { ...filesSection, kinds: uploadKinds, maxFileBytes: plan.maxFileBytes, maxImageBytes: plan.maxImageBytes }
        : null,
    },
    figures: figuresSection,
    results: runs ? { price: pricing.results, discussPrice: pricing.discussion, recent: runs } : null,
    fullDocument,
  };
  const history: HistoryEntry[] = searches.map((s) => ({
    id: s.id,
    label: `${relativeDay(s.createdAt)}, ${s.createdAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`,
    filters: filtersSummary(storedSearchFilters(s)),
  }));
  const tier = effectiveTier(project);
  const chapters = await hubChapters(project, brief, workType).catch(() => []);
  const overview = (stickyAction: boolean, hasSources: boolean) => (
    <ProjectOverview
      projectId={project.id}
      chapters={chapters}
      outputs={outputs}
      offer={fullDocument}
      coins={wallet.total}
      hasFiles={Boolean(filesSection)}
      hasSources={hasSources}
      stickyAction={stickyAction}
    />
  );
  const workTypeControl = (
    <>
      <WorkTypeSelect key={workType} projectId={project.id} value={workType} lockedTypes={lockedWorkTypes(plan)} />
      {profileDocType(workType) && <SchoolFormatSelect projectId={project.id} value={schoolFor(project.schoolFormat)?.id ?? null} itReport={workType === "it-report"} />}
      <QualityTierSelect
        key={tier}
        projectId={project.id}
        value={tier}
        suggestion={project.qualityTier ? null : suggestTier(`${project.title ?? ""} ${project.briefRaw ?? ""}`)}
      />
    </>
  );

  if (isGuidedWorkType(workType)) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 pb-10 pt-4 sm:px-6 lg:px-10">
        <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <h1 className="min-w-0 max-w-3xl text-balance text-2xl font-bold tracking-tight text-ink sm:text-3xl">{project.title}</h1>
          <ProjectToolbar projectId={project.id} title={project.title} history={[]} currentSearchId={null}>
            {workTypeControl}
          </ProjectToolbar>
        </header>
        {overview(true, false)}
        {workType === "it-report" ? (
          <SiwesWizard
            projectId={project.id}
            pricing={pricing}
            data={panelData}
            prefill={!brief && project.briefJson ? normaliseBrief(project.briefJson) : null}
            outputs={outputs}
          />
        ) : (
          <GuidedProject
            projectId={project.id}
            workType={workType}
            pricing={pricing}
            data={panelData}
            prefill={!brief && project.briefJson ? normaliseBrief(project.briefJson) : null}
            outputs={outputs}
          />
        )}
      </div>
    );
  }

  const materials = isMaterialsFirst(workType);
  if (materials && !searchId) {
    const guide = workType === "institution-document" ? await formatGuideView(project, brief) : null;
    return (
      <div className="mx-auto w-full max-w-6xl px-4 pb-10 pt-4 sm:px-6 lg:px-10">
        <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <h1 className="min-w-0 max-w-3xl text-balance text-2xl font-bold tracking-tight text-ink sm:text-3xl">{project.title}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <CoinPill initial={wallet} />
            <ProjectToolbar projectId={project.id} title={project.title} history={history} currentSearchId={null}>
              {workTypeControl}
            </ProjectToolbar>
          </div>
        </header>
        {overview(true, false)}
        <MaterialsProject
          projectId={project.id}
          workType={workType}
          pricing={pricing}
          data={panelData}
          prefill={!brief && project.briefJson ? normaliseBrief(project.briefJson) : null}
          outputs={outputs}
          ownWork={ownWorkOf(project.briefJson)}
          topic={project.topic}
          papers={{ picked: saved.filter((s) => s.tier === "core").length, searchId: searches[0]?.id ?? null }}
          guide={guide}
        />
      </div>
    );
  }

  const currentId = searchId ?? searches[0]?.id;
  if (searchId && !searches.some((s) => s.id === searchId)) redirect(`/projects/${project.id}`);

  const search = currentId
    ? await db.search.findFirst({
        where: { id: currentId, projectId: project.id, userId: user.id },
        include: { hits: { orderBy: { rank: "asc" }, include: { paper: true } } },
      })
    : null;
  const filters = search ? storedSearchFilters(search) : null;

  const papers = search?.hits.map((hit) => toPaperItem(hit.paper)) ?? [];
  const openAccess = papers.filter((p) => p.isOpenAccess).length;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-10 pt-4 sm:px-6 lg:px-10">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 max-w-3xl">
          <h1 className="text-balance text-2xl font-bold tracking-tight text-ink sm:text-3xl">{project.title}</h1>
          {search && (
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
              <span>
                {search.totalResults != null && search.totalResults > papers.length
                  ? PROJECT_COPY.topResults(papers.length, search.totalResults)
                  : PROJECT_COPY.results(papers.length)}
              </span>
              <span className="text-faint">·</span>
              <span>{PROJECT_COPY.openAccess(openAccess)}</span>
              <span className="text-faint">·</span>
              <span>{relativeDay(search.createdAt)}</span>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CoinPill initial={wallet} />
          <ProjectToolbar key={search?.id ?? "none"} projectId={project.id} title={project.title} history={history} currentSearchId={search?.id ?? null}>
            {workTypeControl}
            {saved.length > 0 && <CitationExportButton projectId={project.id} state={exportFormatState(plan, "citations", user.planStatus)} />}
          </ProjectToolbar>
        </div>
      </header>

      {materials && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent/30 bg-accent-soft px-4 py-3">
          <p className="text-sm text-accent-ink">{MATERIALS_COPY.banner}</p>
          <div className="flex flex-wrap gap-2">
            <Link href={`/projects/${project.id}`} className={buttonClass("ghost", "sm")}>
              {MATERIALS_COPY.backToMaterials}
            </Link>
            <Link href={`/projects/${project.id}/documents/new`} className={buttonClass("primary", "sm")}>
              {MATERIALS_COPY.continueWrite}
            </Link>
          </div>
        </div>
      )}

      {overview(false, true)}
      <div id="sources" className="scroll-mt-20">
      <ProjectWorkspace
        key={search?.id ?? "none"}
        projectId={project.id}
        papers={papers}
        initialPicks={saved.map((s) => toPickItem(s.paper, s.tier))}
        outputs={outputs}
        pricing={pricing}
        state={!search ? "no-search" : papers.length === 0 ? "no-results" : "results"}
        filters={filters}
        panelData={panelData}
      />
      </div>
    </div>
  );
}
