/**
 * Live end-to-end run of the full document writer (undergraduate project, short length) with the real
 * models, then a PDF export. Not part of the unit tests; spends real API money and the user's coins.
 *   npx tsx --env-file-if-exists=.env --conditions=react-server scripts/full-document-sample.ts list
 *   npx tsx --env-file-if-exists=.env --conditions=react-server scripts/full-document-sample.ts run <userId> <sourceProjectId> <out.pdf> [lengthScale]
 *   npx tsx --env-file-if-exists=.env --conditions=react-server scripts/full-document-sample.ts clean <userId> [projectId]
 * `run` creates a labelled project ("[Sample] …") with up to 4 papers picked in the source project and the
 * two chapter fixtures in scripts/fixtures/ as Chapter Three and Four (attached when the document asks).
 */
process.env.FULL_DOCUMENT_INLINE = "1";

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { normaliseBrief } from "@/lib/brief/schema";
import { db } from "@/lib/db";
import { createExport } from "@/lib/export/service";
import { attachChapterUpload, continueDocument, startFullDocument } from "@/lib/full-document/runner";
import { closeBrowser } from "@/lib/export/pdf";
import { readBlob } from "@/lib/uploads/blob";
import { normalizeTopic } from "@/lib/topic";

const LABEL = "[Sample] ";
const FIXTURES = path.join(process.cwd(), "scripts", "fixtures");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function list() {
  const users = await db.user.findMany({ where: { plan: { not: "free" } }, select: { id: true, email: true, plan: true, planStatus: true } });
  for (const user of users) {
    console.log(`user ${user.id} ${user.email ?? "-"} plan=${user.plan}/${user.planStatus}`);
    const projects = await db.project.findMany({
      where: { userId: user.id },
      select: { id: true, title: true, projectType: true, briefConfirmedAt: true, savedPapers: { select: { paper: { select: { document: { select: { status: true } } } } } } },
      orderBy: { updatedAt: "desc" },
      take: 15,
    });
    for (const p of projects) {
      const full = p.savedPapers.filter((s) => s.paper.document?.status === "ready").length;
      console.log(`  project ${p.id} type=${p.projectType} brief=${p.briefConfirmedAt ? "yes" : "no"} papers=${p.savedPapers.length} fullText=${full} "${p.title.slice(0, 70)}"`);
    }
  }
}

async function fixtureFile(userId: string, projectId: string, name: string) {
  const text = await readFile(path.join(FIXTURES, name), "utf8");
  return db.projectFile.create({
    data: {
      userId,
      projectId,
      kind: "txt",
      originalName: name,
      mime: "text/plain",
      bytes: Buffer.byteLength(text),
      blobPath: `sample/${projectId}/${name}`,
      derivedText: text,
      extractedPreview: text.slice(0, 2000),
      status: "ready",
      role: "chapter_upload",
    },
    select: { id: true },
  });
}

async function run(userId: string, sourceProjectId: string, outPdf: string, lengthScale: number) {
  const source = await db.project.findFirst({
    where: { id: sourceProjectId, userId },
    select: { topic: true, savedPapers: { orderBy: { createdAt: "asc" }, select: { paperId: true, paper: { select: { document: { select: { status: true } } } } } } },
  });
  if (!source) throw new Error("source project not found");
  const picks = [...source.savedPapers].sort((a, b) => Number(b.paper.document?.status === "ready") - Number(a.paper.document?.status === "ready")).slice(0, 4);
  if (picks.length < 3) throw new Error("the source project needs at least 3 picked papers");

  const topic = process.env.SAMPLE_TOPIC?.trim() || source.topic;
  const title = `${LABEL}${topic}`.slice(0, 200);
  const brief = normaliseBrief({
    project_type: "undergraduate-project",
    title_or_topic: topic,
    student_name: "Sample Student",
    department: process.env.SAMPLE_DEPARTMENT?.trim() || "",
    level: "400 level",
    citation_style: "apa",
  });
  const project = await db.project.create({
    data: {
      userId,
      title,
      topic: title,
      topicKey: normalizeTopic(title),
      projectType: "undergraduate-project",
      briefJson: brief as object,
      briefConfirmedAt: new Date(),
      savedPapers: { create: picks.map((p) => ({ paperId: p.paperId })) },
    },
    select: { id: true },
  });
  console.log(`project ${project.id} (${picks.length} papers, ${picks.filter((p) => p.paper.document?.status === "ready").length} with full text)`);
  const uploads: Record<string, string> = {
    ch3: (await fixtureFile(userId, project.id, "chapter-three-methodology.txt")).id,
    ch4: (await fixtureFile(userId, project.id, "chapter-four-results.txt")).id,
  };

  const walletBefore = await db.coinWallet.findUnique({ where: { userId }, select: { spentTotal: true } });
  const started = new Date();
  const result = await startFullDocument(
    userId,
    project.id,
    { studyType: "quantitative", supervisor: "", researchQuestions: [], hypotheses: [], instructions: "" },
    { lengthScale, schedule: false },
  );
  if (!result.ok) throw new Error(`start refused: ${result.message}`);
  const documentId = result.documentId;
  console.log(`document ${documentId}`);
  await continueDocument(documentId);

  let last = "";
  for (;;) {
    await sleep(3000);
    const doc = await db.fullDocument.findUniqueOrThrow({
      where: { id: documentId },
      select: { status: true, error: true, segments: { orderBy: { order: "asc" }, select: { key: true, status: true } } },
    });
    const line = `${doc.status}: ${doc.segments.map((s) => `${s.key}=${s.status}`).join(" ")}`;
    if (line !== last) console.log(`${Math.round((Date.now() - started.getTime()) / 1000)}s ${line}`);
    last = line;
    if (doc.status === "awaiting_upload") {
      const waiting = doc.segments.find((s) => s.status === "awaiting_upload");
      if (waiting && uploads[waiting.key]) {
        console.log(`attaching ${waiting.key}`);
        const attached = await attachChapterUpload(userId, documentId, waiting.key, uploads[waiting.key]);
        if (!attached.ok) throw new Error(attached.message);
        delete uploads[waiting.key];
      }
    }
    if (["complete", "failed", "cancelled"].includes(doc.status)) {
      if (doc.error) console.log(`error: ${doc.error}`);
      break;
    }
  }

  const doc = await db.fullDocument.findUniqueOrThrow({
    where: { id: documentId },
    select: {
      status: true,
      coinsReserved: true,
      coinsCharged: true,
      outputId: true,
      completedAt: true,
      segments: {
        orderBy: { order: "asc" },
        select: { key: true, kind: true, coins: true, attempts: true, checks: true, content: true, generation: { select: { model: true, latencyMs: true, inputTokens: true, outputTokens: true, costEstimateUsd: true } } },
      },
    },
  });
  console.log("\nsegment       kind        model                 seconds  in/out tokens   coins  words  attempts");
  for (const s of doc.segments) {
    const g = s.generation;
    const words = s.content ? s.content.split(/\s+/).filter(Boolean).length : 0;
    console.log(
      `${s.key.padEnd(13)} ${s.kind.padEnd(11)} ${(g?.model ?? "-").padEnd(21)} ${String(g?.latencyMs ? Math.round(g.latencyMs / 1000) : "-").padStart(7)}  ${`${g?.inputTokens ?? 0}/${g?.outputTokens ?? 0}`.padStart(13)}  ${String(s.coins).padStart(6)}  ${String(words).padStart(5)}  ${s.attempts}`,
    );
  }
  for (const s of doc.segments.filter((x) => x.kind === "fit_upload" || x.kind === "check")) {
    console.log(`${s.key} checks: ${JSON.stringify(s.checks).slice(0, 1200)}`);
  }
  const usage = await db.usageEvent.findMany({ where: { userId, createdAt: { gte: started } }, select: { task: true, model: true, costUsd: true } });
  const cost = usage.reduce((sum, u) => sum + Number(u.costUsd ?? 0), 0);
  const byTask = new Map<string, number>();
  for (const u of usage) byTask.set(u.task, (byTask.get(u.task) ?? 0) + Number(u.costUsd ?? 0));
  const walletAfter = await db.coinWallet.findUnique({ where: { userId }, select: { spentTotal: true } });
  console.log(`\nstatus ${doc.status}; coins reserved ${doc.coinsReserved}, charged ${doc.coinsCharged}; wallet spent +${(walletAfter?.spentTotal ?? 0) - (walletBefore?.spentTotal ?? 0)}`);
  console.log(`total time ${Math.round(((doc.completedAt ?? new Date()).getTime() - started.getTime()) / 1000)}s; API cost $${cost.toFixed(4)} over ${usage.length} calls`);
  console.log(`cost by task: ${JSON.stringify(Object.fromEntries([...byTask].map(([k, v]) => [k, Number(v.toFixed(4))])))}`);

  if (doc.status !== "complete" || !doc.outputId) {
    process.exitCode = 1;
    return;
  }
  const exportStarted = Date.now();
  const exported = await createExport(userId, { projectId: project.id, outputId: doc.outputId });
  let pdf: Uint8Array | null = null;
  if (exported.stored) {
    const row = await db.export.findUniqueOrThrow({ where: { id: exported.exportId }, select: { blobPath: true } });
    pdf = row.blobPath ? await readBlob(row.blobPath, 50 * 1024 * 1024) : null;
  } else pdf = exported.file;
  await closeBrowser();
  if (!pdf) throw new Error("export stored but could not be read back");
  await writeFile(outPdf, pdf);
  const { getDocumentProxy } = await import("unpdf");
  const proxy = await getDocumentProxy(new Uint8Array(pdf));
  console.log(`PDF ${outPdf}: ${pdf.byteLength} bytes, ${proxy.numPages} pages, labels ${JSON.stringify(await proxy.getPageLabels())}, export ${Date.now() - exportStarted} ms`);
}

/** Deletes the sample projects (and with them their documents, outputs, files and exports rows). */
async function clean(userId: string, projectId?: string) {
  const removed = await db.project.deleteMany({ where: { userId, title: { startsWith: LABEL }, ...(projectId ? { id: projectId } : {}) } });
  console.log(`removed ${removed.count} sample projects`);
}

async function main() {
  const [mode, ...args] = process.argv.slice(2);
  if (mode === "list") return list();
  if (mode === "run" && args.length >= 3) return run(args[0], args[1], args[2], Number(args[3] ?? 0.25));
  if (mode === "clean" && args[0]) return clean(args[0], args[1]);
  console.log("usage: list | run <userId> <sourceProjectId> <out.pdf> [lengthScale] | clean <userId> [projectId]");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
    setTimeout(() => process.exit(), 500);
  });
