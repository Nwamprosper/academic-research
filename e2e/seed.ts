/**
 * Seeds a throwaway local database for the mobile-overflow sweep. No AI, no network: every result is fixed text.
 *   DATABASE_URL=<local test db> tsx --conditions=react-server e2e/seed.ts   (prints the ids as JSON)
 */
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";
import { PrismaClient } from "../src/generated/prisma/client";
import { pgConfig } from "../src/lib/pg-config";

const url = process.env.DATABASE_URL;
if (!url || !/127\.0\.0\.1|localhost/.test(url)) throw new Error("Refusing to seed: DATABASE_URL must be a local database");
const db = new PrismaClient({ adapter: new PrismaPg(pgConfig(url)) });

const LONG_DOI = "https://doi.org/10.1016/j.jclepro.2023.137890/supplementary-material-with-an-extremely-long-unbroken-identifier-0123456789abcdefghijklmnopqrstuvwxyz";
const LONG_WORD = "ElectroencephalographicallyinterpretableneurophysiologicalcharacterizationofmultidimensionalsocioeconomicvariablesinsubSaharanAfricanuniversities";
const TABLE = `| Variable | Mean | SD | Min | Max | Skewness | Kurtosis | Cronbach alpha | Sample size | Response rate | Notes |
|---|---|---|---|---|---|---|---|---|---|---|
| Household income per month in naira | 154,230.55 | 20,114.2 | 12,000 | 980,000 | 1.42 | 3.88 | 0.81 | 1,204 | 91.2% | Self-reported, adjusted for inflation |
| Years of schooling completed | 11.2 | 3.1 | 0 | 22 | -0.4 | 2.1 | 0.77 | 1,198 | 90.8% | Includes tertiary |`;
const BODY = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    [
      `## Section ${i + 1}: ${LONG_WORD}`,
      `Adeyemi (2021) reported that ${LONG_WORD} remained significant across settings. See ${LONG_DOI} for details, and also https://example.org/a/very/long/path/${"segment-".repeat(14)}end.`,
      TABLE,
      "```\nconst veryLongLine = \"" + "x".repeat(160) + "\";\n```",
      "Lorem ipsum dolor sit amet, consectetur adipiscing elit. ".repeat(6),
    ].join("\n\n"),
  ).join("\n\n");

const refs = (ids: string[]) =>
  ids.map((paperId, i) => ({
    paperId,
    inText: `(Author${i + 1}, 2021)`,
    text: `Author${i + 1}, A. (2021). ${LONG_WORD}. Journal of Things, 12(3), 1-20. ${LONG_DOI}`,
    title: `Paper ${i + 1} ${LONG_WORD}`,
    doi: "10.1016/j.jclepro.2023.137890",
    url: LONG_DOI,
    basis: "full_text",
    cited: true,
  }));

async function main() {
  await db.user.deleteMany({ where: { email: "e2e@example.com" } });
  await db.paper.deleteMany({ where: { key: { startsWith: "e2e-paper-" } } });
  const user = await db.user.create({
    data: {
      email: "e2e@example.com",
      name: "E2E Tester",
      passwordHash: await bcrypt.hash("not-used", 4),
      plan: "paid",
      emailVerified: new Date(),
      region: "NG",
      referralCode: "E2ECODE1",
      publicCode: "E2E001",
    },
  });
  await db.coinWallet.create({ data: { userId: user.id, balance: 500 } }).catch(() => undefined);

  const papers = await Promise.all(
    [1, 2, 3, 4].map((n) =>
      db.paper.create({
        data: {
          key: `e2e-paper-${n}`,
          doi: `10.1000/e2e.${n}`,
          title: `Paper ${n}: ${LONG_WORD}`,
          authors: [{ name: "Adeyemi A." }, { name: "Okafor B." }],
          year: 2020 + n,
          venue: "Journal of Things",
          abstract: "Abstract text. ".repeat(40) + LONG_DOI,
          landingUrl: LONG_DOI,
          isOpenAccess: true,
          sources: ["openalex"],
        },
      }),
    ),
  );
  const paperIds = papers.map((p) => p.id);

  const types = ["general", "undergraduate-project", "masters-dissertation", "literature-review", "it-report", "presentation", "journal-article"];
  const projects: Record<string, string> = {};
  for (const type of types) {
    const p = await db.project.create({
      data: {
        userId: user.id,
        title: `${type} ${LONG_WORD}`,
        topic: `Topic for ${type} ${LONG_WORD}`,
        topicKey: `e2e-${type}`,
        projectType: type,
        briefConfirmedAt: new Date(),
        briefJson: { project_type: type, title: `Brief ${LONG_WORD}`, discipline: "Economics", level: "Undergraduate", country: "Nigeria", document_format: "", own_work: "" },
      },
    });
    projects[type] = p.id;
    for (const paper of papers) await db.savedPaper.create({ data: { projectId: p.id, paperId: paper.id } });
  }

  const main = projects["general"];
  const search = await db.search.create({ data: { userId: user.id, projectId: main, query: `Query ${LONG_WORD}`, totalResults: 4 } });
  for (const [rank, paper] of papers.entries()) await db.searchHit.create({ data: { searchId: search.id, paperId: paper.id, rank } });

  const outputs: Record<string, string> = {};
  const kinds: { key: string; task: string; format?: string; question?: string; content: string }[] = [
    { key: "lit-review", task: "lit-review", content: BODY(3) },
    { key: "background", task: "background", content: BODY(3) },
    { key: "summary-basic", task: "summary", format: "basic", content: BODY(2) },
    { key: "summary-detailed", task: "summary", format: "detailed", content: BODY(2) },
    { key: "summary-academic", task: "summary", format: "academic", content: BODY(2) },
    { key: "qa", task: "qa", question: `What is ${LONG_WORD}?`, content: BODY(2) },
    { key: "results", task: "results-interpretation", content: BODY(2) },
    { key: "discussion", task: "discussion", content: BODY(2) },
  ];
  for (const k of kinds) {
    const g = await db.generation.create({
      data: {
        userId: user.id,
        projectId: main,
        task: k.task,
        format: k.format ?? null,
        question: k.question ?? null,
        provider: "mock",
        model: "mock",
        promptVersion: "e2e",
        status: "complete",
        content: k.content,
        rawContent: k.content,
        references: { entries: refs(paperIds) },
        inputPaperIds: paperIds,
      },
    });
    outputs[k.key] = g.id;
  }

  let documentId: string | null = null;
  try {
    const { resolveProjectLayout } = await import("../src/lib/templates/project-layout");
    const { planSegments } = await import("../src/lib/full-document/plan");
    const project = await db.project.findUniqueOrThrow({ where: { id: projects["undergraduate-project"] } });
    const { layout } = await resolveProjectLayout({ kind: "full-document", project, documentFormat: "", instructions: "", citationStyle: "apa", read: false } as never);
    const plan = planSegments(layout.template, { workType: "undergraduate-project" } as never);
    const out = await db.generation.create({
      data: { userId: user.id, projectId: project.id, task: "full-document", provider: "mock", model: "mock", promptVersion: "e2e", status: "complete", content: BODY(4), rawContent: BODY(4), references: { entries: refs(paperIds) }, inputPaperIds: paperIds },
    });
    const doc = await db.fullDocument.create({
      data: { projectId: project.id, userId: user.id, workType: "undergraduate-project", templateSnapshot: layout.template as object, status: "complete", coinAction: "full-project", setup: { sourceOrder: { paperIds, fileIds: [] }, price: 100 }, outputId: out.id, completedAt: new Date() },
    });
    for (const [order, s] of (plan as { key: string; title: string; role: string }[]).entries()) {
      await db.documentSegment.create({ data: { documentId: doc.id, key: s.key, order, kind: s.role, title: s.title, status: "complete", rawContent: BODY(1), content: BODY(1) } });
    }
    documentId = doc.id;
  } catch (error) {
    console.error("full document seed skipped:", error instanceof Error ? error.message.slice(0, 300) : error);
  }

  console.log(JSON.stringify({ userId: user.id, projects, outputs, searchId: search.id, paperId: paperIds[0], documentId }));
}

main().finally(() => db.$disconnect());
