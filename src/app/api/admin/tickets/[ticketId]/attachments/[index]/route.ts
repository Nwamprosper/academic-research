import { requireAdmin } from "@/lib/admin/access";
import { db } from "@/lib/db";
import { openBlob } from "@/lib/uploads/blob";

/** A ticket's screenshot, for the Support desk only. Paths come from the ticket row, never the URL. */
export async function GET(_request: Request, { params }: { params: Promise<{ ticketId: string; index: string }> }): Promise<Response> {
  await requireAdmin({ permission: "support" });
  const { ticketId, index } = await params;
  const ticket = await db.supportTicket.findUnique({ where: { id: ticketId }, select: { attachments: true } });
  const path = ticket?.attachments[Number(index)];
  if (!path) return new Response("Not found", { status: 404 });
  const file = await openBlob(path);
  if (!file || !file.contentType.startsWith("image/")) return new Response("Not found", { status: 404 });
  return new Response(file.stream, { headers: { "content-type": file.contentType, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
}
