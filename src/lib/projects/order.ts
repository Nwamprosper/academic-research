export type OrderableProject = {
  id: string;
  pinnedAt: Date | null;
  hiddenAt: Date | null;
  updatedAt: Date;
};

/** Optimistic change to one project; `deleted` removes it from every list. */
export type ProjectPatch = {
  id: string;
  pinnedAt?: Date | null;
  hiddenAt?: Date | null;
  deleted?: boolean;
};

const time = (date: Date | null | undefined) => (date ? new Date(date).getTime() : 0);

/** Pinned first (most recently pinned on top), then the rest by last activity. */
export function compareProjects(a: OrderableProject, b: OrderableProject) {
  const pinned = time(b.pinnedAt) - time(a.pinnedAt);
  if (pinned !== 0) return pinned;
  return time(b.updatedAt) - time(a.updatedAt);
}

export function applyPatches<T extends OrderableProject>(projects: T[], patches: ProjectPatch[]): T[] {
  if (patches.length === 0) return projects;
  const result: T[] = [];
  for (const project of projects) {
    let next: T | null = project;
    for (const patch of patches) {
      if (patch.id !== project.id || !next) continue;
      if (patch.deleted) next = null;
      else
        next = {
          ...next,
          ...(patch.pinnedAt !== undefined && { pinnedAt: patch.pinnedAt }),
          ...(patch.hiddenAt !== undefined && { hiddenAt: patch.hiddenAt }),
        };
    }
    if (next) result.push(next);
  }
  return result;
}

/** Splits projects into the main list (pinned first) and the hidden list (most recently hidden first). */
export function arrangeProjects<T extends OrderableProject>(projects: T[], patches: ProjectPatch[] = []) {
  const patched = applyPatches(projects, patches);
  const visible = patched.filter((p) => !p.hiddenAt).sort(compareProjects);
  const hidden = patched.filter((p) => p.hiddenAt).sort((a, b) => time(b.hiddenAt) - time(a.hiddenAt));
  return { visible, hidden };
}
