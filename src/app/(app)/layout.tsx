import { cookies } from "next/headers";
import { auth } from "@/auth";
import { AppShell } from "@/components/app-shell";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const userId = session?.user?.id;
  // Projects are filtered by the session's user id, so they can load alongside the user lookup.
  const [user, projects, cookieStore] = await Promise.all([
    getCurrentUser(),
    userId
      ? db.project.findMany({
          where: { userId },
          orderBy: { updatedAt: "desc" },
          take: 50,
          select: { id: true, title: true },
        })
      : [],
    cookies(),
  ]);

  return (
    <AppShell
      user={user ? { image: user.image } : null}
      projects={user ? projects : []}
      initialCollapsed={cookieStore.get("sidebar")?.value === "collapsed"}
    >
      {children}
    </AppShell>
  );
}
