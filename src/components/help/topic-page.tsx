import { ArticleList, HelpPageHeader } from "@/components/help/article-list";
import { listArticles } from "@/lib/help/service";

/** A Help Centre topic page: the guides of a few categories under one heading. */
export async function TopicPage({ title, body, categories, children }: { title: string; body: string; categories: string[]; children?: React.ReactNode }) {
  const articles = await listArticles(categories);
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <HelpPageHeader title={title} body={body} />
      {children}
      <ArticleList articles={articles} />
    </div>
  );
}
