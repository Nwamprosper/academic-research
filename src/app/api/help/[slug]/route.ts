import { getArticle } from "@/lib/help/service";

/** One guide for the "?" side sheets: title, one-sentence answer and the numbered steps. */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }): Promise<Response> {
  const { slug } = await params;
  const article = await getArticle(slug.slice(0, 80)).catch(() => null);
  if (!article) return Response.json({ error: "Not found" }, { status: 404 });
  const steps = article.body
    .split("\n")
    .filter((l) => /^\d+\.\s/.test(l))
    .map((l) => l.replace(/^\d+\.\s/, ""));
  return Response.json({ title: article.title, answer: article.answer, steps }, { headers: { "cache-control": "public, max-age=300" } });
}
