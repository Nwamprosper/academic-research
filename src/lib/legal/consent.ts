import "server-only";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { ensureHelpContent } from "@/lib/help/seed";
import { saltedHash } from "@/lib/security/hash";
import { acceptanceState, type AcceptanceState, type ActiveDoc } from "./acceptance";

export type ConsentMethod = "email_signup" | "google" | "reaccept" | "checkout";

type ActiveDocInfo = ActiveDoc & { effectiveAt: Date; summary: string; publishedAt: Date | null };

export async function activeDocuments(): Promise<ActiveDocInfo[]> {
  await ensureHelpContent();
  return db.legalDocument.findMany({
    where: { status: "active", type: { in: ["terms", "privacy"] } },
    select: { id: true, type: true, version: true, material: true, effectiveAt: true, summary: true, publishedAt: true },
    orderBy: { type: "desc" },
  });
}

/** The active document of one type, with its full text. */
export async function activeDocument(type: "terms" | "privacy") {
  await ensureHelpContent();
  return db.legalDocument.findFirst({ where: { type, status: "active" }, orderBy: { publishedAt: "desc" } });
}

export async function userAcceptance(userId: string): Promise<AcceptanceState<ActiveDocInfo>> {
  const active = await activeDocuments();
  if (!active.length) return { pending: [], reaccept: false };
  const records = await db.consentRecord.findMany({
    where: { userId, documentType: { in: active.map((d) => d.type) } },
    select: { documentId: true, documentType: true },
  });
  return acceptanceState(active, records);
}

async function requestMeta() {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
  return { ipHash: ip ? saltedHash(`ip:${ip}`) : null, userAgent: h.get("user-agent")?.slice(0, 300) ?? null };
}

/** Appends one consent record per active document (Terms and Privacy). Records are never updated or deleted. */
export async function recordConsent(userId: string, method: ConsentMethod): Promise<number> {
  const [active, meta] = await Promise.all([activeDocuments(), requestMeta().catch(() => ({ ipHash: null, userAgent: null }))]);
  if (!active.length) return 0;
  const { count } = await db.consentRecord.createMany({
    data: active.map((doc) => ({ userId, documentId: doc.id, documentType: doc.type, version: doc.version, method, ipHash: meta.ipHash, userAgent: meta.userAgent })),
  });
  return count;
}

/** The latest marketing choice is the current one. */
export async function marketingOptedIn(userId: string): Promise<boolean> {
  const latest = await db.marketingConsent.findFirst({ where: { userId }, orderBy: { createdAt: "desc" }, select: { status: true } });
  return latest?.status === "opted_in";
}

export async function setMarketing(userId: string, optIn: boolean, source: string): Promise<void> {
  await db.marketingConsent.create({
    data: { userId, status: optIn ? "opted_in" : "withdrawn", source, withdrawnAt: optIn ? null : new Date() },
  });
}
