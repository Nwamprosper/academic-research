import { LEGAL_COPY } from "@/lib/copy/legal";
import { fillFacts, loadHelpFacts } from "@/lib/help/facts";
import { activeDocument } from "@/lib/legal/consent";

export const runtime = "nodejs";

/** The active Terms or Privacy Policy as JSON, for the side sheets at sign-up and in the acceptance gate. */
export async function GET(_request: Request, { params }: { params: Promise<{ type: string }> }): Promise<Response> {
  const { type } = await params;
  if (type !== "terms" && type !== "privacy") return Response.json({ error: "Not found" }, { status: 404 });
  const [doc, facts] = await Promise.all([activeDocument(type), loadHelpFacts().catch(() => ({}))]);
  if (!doc) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(
    { title: LEGAL_COPY.titles[type], version: doc.version, summary: fillFacts(doc.summary, facts), body: fillFacts(doc.body, facts) },
    { headers: { "cache-control": "public, max-age=300" } },
  );
}
