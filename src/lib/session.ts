import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

/** Cached per request: the shell layout and the page both need the user. */
export const getCurrentUser = cache(async () => {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;
  return db.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, name: true, image: true, plan: true, createdAt: true },
  });
});

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** Papers are shared rows; a user may only open ones that reached them through their own searches or projects. */
export function visiblePaperWhere(paperId: string, userId: string): Prisma.PaperWhereInput {
  return {
    id: paperId,
    OR: [
      { searchHits: { some: { search: { userId } } } },
      { savedIn: { some: { project: { userId } } } },
    ],
  };
}
