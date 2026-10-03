import { getRecentResearch } from "@/lib/academic/recent-research";

export async function GET() {
  const papers = await getRecentResearch();
  return Response.json(
    { papers },
    { headers: { "Cache-Control": "public, max-age=900, stale-while-revalidate=3600" } },
  );
}
