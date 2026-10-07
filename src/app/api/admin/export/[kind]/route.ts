import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/access";
import { recordAudit } from "@/lib/admin/audit";
import { toCsv } from "@/lib/admin/csv";
import { maskEmail } from "@/lib/admin/mask";
import { parseRange } from "@/lib/admin/range";
import { db } from "@/lib/db";

const LIMIT = 10_000;

/** CSV downloads for admin lists. Personal details stay masked; every download is audited. */
export async function GET(request: Request, { params }: { params: Promise<{ kind: string }> }) {
  const admin = await requireAdmin();
  const { kind } = await params;
  const url = new URL(request.url);
  const range = parseRange(url.searchParams.get("range") ?? undefined);
  const createdAt = { gte: range.from, lte: range.to };
  let csv: string;

  switch (kind) {
    case "users": {
      const rows = await db.user.findMany({
        where: { createdAt },
        orderBy: { createdAt: "desc" },
        take: LIMIT,
        select: { id: true, email: true, plan: true, region: true, createdAt: true, lastSeenAt: true, suspendedAt: true, wallet: { select: { balance: true, spentTotal: true } } },
      });
      csv = toCsv(rows, [
        { header: "User ID", value: (r) => r.id },
        { header: "Email", value: (r) => maskEmail(r.email) },
        { header: "Plan", value: (r) => r.plan },
        { header: "Region", value: (r) => r.region },
        { header: "Coins", value: (r) => r.wallet?.balance ?? 0 },
        { header: "Coins spent", value: (r) => r.wallet?.spentTotal ?? 0 },
        { header: "Joined", value: (r) => r.createdAt },
        { header: "Last seen", value: (r) => r.lastSeenAt },
        { header: "Suspended", value: (r) => r.suspendedAt },
      ]);
      break;
    }
    case "orders": {
      const rows = await db.order.findMany({ where: { createdAt }, orderBy: { createdAt: "desc" }, take: LIMIT });
      csv = toCsv(rows, [
        { header: "Order ID", value: (r) => r.id },
        { header: "User ID", value: (r) => r.userId },
        { header: "Kind", value: (r) => r.kind },
        { header: "Status", value: (r) => r.status },
        { header: "Currency", value: (r) => r.currency },
        { header: "Subtotal (minor)", value: (r) => r.subtotalMinor },
        { header: "Discount (minor)", value: (r) => r.discountMinor },
        { header: "Credit (minor)", value: (r) => r.creditMinor },
        { header: "VAT (minor)", value: (r) => r.vatMinor },
        { header: "Total (minor)", value: (r) => r.totalMinor },
        { header: "Coins", value: (r) => r.coins },
        { header: "Processor", value: (r) => r.processor },
        { header: "Created", value: (r) => r.createdAt },
        { header: "Paid", value: (r) => r.paidAt },
        { header: "Refunded", value: (r) => r.refundedAt },
      ]);
      break;
    }
    case "ledger": {
      const rows = await db.coinLedger.findMany({ where: { createdAt }, orderBy: { createdAt: "desc" }, take: LIMIT });
      csv = toCsv(rows, [
        { header: "Row ID", value: (r) => r.id },
        { header: "User ID", value: (r) => r.userId },
        { header: "Action", value: (r) => r.action },
        { header: "Reason", value: (r) => r.reason },
        { header: "Coins", value: (r) => r.coins },
        { header: "Reference", value: (r) => r.referenceId },
        { header: "API cost (USD)", value: (r) => r.apiCostUsd?.toString() },
        { header: "Note", value: (r) => r.note },
        { header: "Created", value: (r) => r.createdAt },
      ]);
      break;
    }
    case "audit": {
      const rows = await db.adminAudit.findMany({ where: { createdAt }, orderBy: { createdAt: "desc" }, take: LIMIT });
      csv = toCsv(rows, [
        { header: "When", value: (r) => r.createdAt },
        { header: "Admin", value: (r) => r.adminEmail ?? r.adminId },
        { header: "Action", value: (r) => r.action },
        { header: "Target type", value: (r) => r.targetType },
        { header: "Target ID", value: (r) => r.targetId },
        { header: "Before", value: (r) => (r.before == null ? "" : JSON.stringify(r.before)) },
        { header: "After", value: (r) => (r.after == null ? "" : JSON.stringify(r.after)) },
        { header: "Reason", value: (r) => r.reason },
      ]);
      break;
    }
    case "consents": {
      const rows = await db.consentRecord.findMany({ where: { createdAt }, orderBy: { createdAt: "desc" }, take: LIMIT });
      csv = toCsv(rows, [
        { header: "When", value: (r) => r.createdAt },
        { header: "User ID", value: (r) => r.userId },
        { header: "Document", value: (r) => r.documentType },
        { header: "Version", value: (r) => r.version },
        { header: "Method", value: (r) => r.method },
        { header: "Network (hashed)", value: (r) => r.ipHash },
      ]);
      break;
    }
    case "tickets": {
      const rows = await db.supportTicket.findMany({ where: { createdAt }, orderBy: { createdAt: "desc" }, take: LIMIT });
      csv = toCsv(rows, [
        { header: "Ticket ID", value: (r) => r.id },
        { header: "User ID", value: (r) => r.userId },
        { header: "Category", value: (r) => r.category },
        { header: "Subject", value: (r) => r.subject },
        { header: "Status", value: (r) => r.status },
        { header: "Priority", value: (r) => r.priority },
        { header: "Created", value: (r) => r.createdAt },
        { header: "First response", value: (r) => r.firstResponseAt },
        { header: "Resolved", value: (r) => r.resolvedAt },
      ]);
      break;
    }
    default:
      return new NextResponse(null, { status: 404 });
  }

  await recordAudit(admin, { action: "export.csv", targetType: kind, after: { range: range.id } });
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${kind}-${range.id}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "cache-control": "no-store",
    },
  });
}
