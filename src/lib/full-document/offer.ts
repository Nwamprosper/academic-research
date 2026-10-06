import "server-only";
import { canStartFullDocument, fullDocumentActionFor, type FullDocumentAction } from "@/lib/billing/full-document";
import { FULL_DOCUMENT_COPY } from "@/lib/copy/full-document";
import { UPGRADE_COPY } from "@/lib/copy/upgrade";
import { relativeDay } from "@/lib/format";
import { activeDocument, listProjectDocuments } from "./runner";
import { documentNounFor, sourceMinimum, type DocumentStatus, type FullDocumentOffer } from "./types";

const P = FULL_DOCUMENT_COPY.progress;

export const documentHref = (projectId: string, documentId: string) => `/projects/${projectId}/documents/${documentId}`;
export const setupHref = (projectId: string) => `/projects/${projectId}/documents/new`;

/** The "Write full …" option, or null when the work type has none. A document in progress links to its progress page. */
export async function fullDocumentOffer(userId: string, project: { id: string; projectType: string | null }): Promise<FullDocumentOffer | null> {
  const action = fullDocumentActionFor(project.projectType);
  if (!action) return null;
  const noun = documentNounFor(action);
  const label = FULL_DOCUMENT_COPY.option(noun);
  const title = FULL_DOCUMENT_COPY.listTitle(noun);
  const active = await activeDocument(userId, project.id);
  if (active) return { label, title, note: P.statuses[active.status as DocumentStatus] ?? P.statuses.running, href: documentHref(project.id, active.id), upgrade: false };
  const check = await canStartFullDocument(userId, project.projectType);
  const upgrade = !check.ok && check.reason === "NEED_UPGRADE";
  return {
    label,
    title,
    note: upgrade ? FULL_DOCUMENT_COPY.optionUpgrade : check.preview ? FULL_DOCUMENT_COPY.optionPreview(check.price) : FULL_DOCUMENT_COPY.optionPrice(check.price),
    href: setupHref(project.id),
    upgrade,
    minSources: sourceMinimum(action, project.projectType),
    ...(upgrade && (action === "full-dissertation" || action === "full-thesis") ? { upgradeMessage: UPGRADE_COPY.friction.higherDegree } : {}),
  };
}

const DOT_STATUS: Record<string, string> = { complete: "complete", preview: "complete", failed: "failed", cancelled: "failed" };
/** Statuses that keep their own words in the outputs list; finished and running documents read "Saved …" / "In progress". */
const OWN_LABEL = new Set<string>(["awaiting_upload", "awaiting_approval", "preview", "failed", "cancelled"]);

/** The project's full documents as entries of the outputs list. */
export async function fullDocumentOutputs(userId: string, projectId: string) {
  const docs = await listProjectDocuments(userId, projectId);
  return docs.map((d) => {
    const when = `${relativeDay(d.createdAt)}, ${d.createdAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
    const label = P.statuses[d.status as DocumentStatus] ?? d.status;
    return {
      id: d.id,
      title: FULL_DOCUMENT_COPY.listTitle(documentNounFor(d.coinAction as FullDocumentAction)),
      when,
      status: DOT_STATUS[d.status] ?? "streaming",
      ...(OWN_LABEL.has(d.status) ? { statusLabel: `${label} · ${when}` } : {}),
      href: documentHref(projectId, d.id),
    };
  });
}
