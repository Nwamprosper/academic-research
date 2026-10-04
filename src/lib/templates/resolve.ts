/**
 * Template resolution: walks a chain root → child, applies each layer's `structure.ops` in order and
 * deep-merges `formatting` field by field (arrays replace). Invalid ops are skipped and reported, never
 * thrown, so one bad edit cannot break an export. A broken chain (cycle, missing parent, wrong order)
 * does throw: that is a programming or data error. Pure and client-safe.
 */
import {
  backItemSchema,
  chapterSchema,
  formattingSchema,
  frontItemSchema,
  LAYERS,
  sectionSchema,
  type BackItem,
  type Chapter,
  type FormattingDiff,
  type FrontItem,
  type ResolvedTemplate,
  type Section,
  type StructureOp,
  type Template,
  type Zone,
} from "./schema";

export class TemplateChainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TemplateChainError";
  }
}

/** Ancestors first: [root, …, template]. Throws on a missing parent or a cycle. */
export function buildChain(templateId: string, lookup: (id: string) => Template | undefined): Template[] {
  const chain: Template[] = [];
  const seen = new Set<string>();
  let id: string | null = templateId;
  while (id) {
    if (seen.has(id)) throw new TemplateChainError(`Cycle in template chain at "${id}"`);
    seen.add(id);
    const template = lookup(id);
    if (!template) throw new TemplateChainError(`Missing template "${id}"`);
    chain.unshift(template);
    id = template.extends;
  }
  return chain;
}

/* ---------------------------------------------------------------- deep merge */

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Child values win field by field; `undefined` keeps the parent value, `null` sets null, arrays replace. */
export function deepMerge<T>(base: T, patch: unknown): T {
  if (patch === undefined) return base;
  if (!isPlainObject(base) || !isPlainObject(patch)) return structuredClone(patch) as T;
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    out[key] = isPlainObject(value) && isPlainObject(out[key]) ? deepMerge(out[key], value) : structuredClone(value);
  }
  return out as T;
}

/* ---------------------------------------------------------------- structure ops */

type Tree = { front_matter: FrontItem[]; body: Chapter[]; back_matter: BackItem[] };
type Node = FrontItem | Chapter | Section | BackItem;
type Kind = "front" | "chapter" | "section" | "back";

/** Where a node lives: its container array, its index there, its kind and zone. */
type Location = { list: Node[]; index: number; kind: Kind; zone: Zone; node: Node };

function locate(tree: Tree, targetId: string): Location | null {
  const scanSections = (list: Section[], zone: Zone): Location | null => {
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === targetId) return { list, index: i, kind: "section", zone, node: list[i] };
      const found = list[i].children ? scanSections(list[i].children!, zone) : null;
      if (found) return found;
    }
    return null;
  };
  const front = tree.front_matter.findIndex((n) => n.id === targetId);
  if (front >= 0) return { list: tree.front_matter, index: front, kind: "front", zone: "front_matter", node: tree.front_matter[front] };
  for (let i = 0; i < tree.body.length; i++) {
    if (tree.body[i].id === targetId) return { list: tree.body, index: i, kind: "chapter", zone: "body", node: tree.body[i] };
    const found = scanSections(tree.body[i].sections, "body");
    if (found) return found;
  }
  const back = tree.back_matter.findIndex((n) => n.id === targetId);
  if (back >= 0) return { list: tree.back_matter, index: back, kind: "back", zone: "back_matter", node: tree.back_matter[back] };
  return null;
}

function allIds(tree: Tree): Set<string> {
  const ids = new Set<string>();
  const walk = (list: Section[]) => list.forEach((s) => (ids.add(s.id), s.children && walk(s.children)));
  tree.front_matter.forEach((n) => ids.add(n.id));
  tree.body.forEach((c) => (ids.add(c.id), walk(c.sections)));
  tree.back_matter.forEach((n) => ids.add(n.id));
  return ids;
}

function nodeIds(node: Node): string[] {
  const ids = [node.id];
  const children = "sections" in node ? node.sections : "children" in node ? (node.children ?? []) : [];
  for (const child of children) ids.push(...nodeIds(child));
  return ids;
}

/** The container an add/move targets, with the kind of node it holds. */
function container(tree: Tree, zone: Zone, parentId: string | null | undefined): { list: Node[]; kind: Kind } | string {
  if (!parentId) {
    if (zone === "front_matter") return { list: tree.front_matter, kind: "front" };
    if (zone === "body") return { list: tree.body, kind: "chapter" };
    return { list: tree.back_matter, kind: "back" };
  }
  if (zone !== "body") return `parent_id is only allowed in the body (got "${parentId}" in ${zone})`;
  const parent = locate(tree, parentId);
  if (!parent) return `parent "${parentId}" not found`;
  if (parent.kind === "chapter") return { list: (parent.node as Chapter).sections, kind: "section" };
  if (parent.kind === "section") {
    const section = parent.node as Section;
    section.children ??= [];
    return { list: section.children, kind: "section" };
  }
  return `parent "${parentId}" cannot hold sections`;
}

const SCHEMA_BY_KIND = { front: frontItemSchema, chapter: chapterSchema, section: sectionSchema, back: backItemSchema } as const;

function parseNode(kind: Kind, value: unknown): Node | string {
  const parsed = SCHEMA_BY_KIND[kind].safeParse(value);
  if (parsed.success) return parsed.data as Node;
  return `value is not a valid ${kind}: ${parsed.error.issues[0]?.message ?? "invalid"}`;
}

function insertAt(list: Node[], node: Node, position: { after_id?: string; before_id?: string; index?: number } | undefined): string | null {
  if (position?.after_id || position?.before_id) {
    const anchor = list.findIndex((n) => n.id === (position.after_id ?? position.before_id));
    if (anchor < 0) return `position anchor "${position.after_id ?? position.before_id}" is not in the same container`;
    list.splice(position.after_id ? anchor + 1 : anchor, 0, node);
    return null;
  }
  const index = position?.index === undefined ? list.length : Math.min(position.index, list.length);
  list.splice(index, 0, node);
  return null;
}

/** Applies one op in place; returns an error message when the op cannot apply (the tree is then unchanged). */
export function applyOp(tree: Tree, op: StructureOp): string | null {
  switch (op.op) {
    case "add": {
      const target = container(tree, op.zone, op.parent_id);
      if (typeof target === "string") return target;
      const node = parseNode(target.kind, op.value);
      if (typeof node === "string") return node;
      const existing = allIds(tree);
      const clash = nodeIds(node).find((nid) => existing.has(nid));
      if (clash) return `id "${clash}" already exists`;
      return insertAt(target.list, node, op.position);
    }
    case "remove": {
      const at = locate(tree, op.target_id);
      if (!at) return `"${op.target_id}" not found`;
      at.list.splice(at.index, 1);
      return null;
    }
    case "replace": {
      const at = locate(tree, op.target_id);
      if (!at) return `"${op.target_id}" not found`;
      const node = parseNode(at.kind, { id: op.target_id, ...op.value });
      if (typeof node === "string") return node;
      const others = allIds(tree);
      for (const nid of nodeIds(at.node)) others.delete(nid);
      const clash = nodeIds(node).find((nid) => others.has(nid));
      if (clash) return `id "${clash}" already exists`;
      at.list[at.index] = node;
      return null;
    }
    case "move": {
      const at = locate(tree, op.target_id);
      if (!at) return `"${op.target_id}" not found`;
      const zone = op.zone ?? at.zone;
      if (op.parent_id && nodeIds(at.node).includes(op.parent_id)) return `cannot move "${op.target_id}" into itself`;
      if (op.position?.after_id === op.target_id || op.position?.before_id === op.target_id) return "cannot position an item relative to itself";
      // Detach first, then resolve the destination; restore on failure so the tree is unchanged.
      at.list.splice(at.index, 1);
      const parentId = op.parent_id === undefined && op.zone === undefined && at.kind === "section" ? parentOf(tree, at) : op.parent_id;
      const target = container(tree, zone, parentId);
      const fail = (message: string) => (at.list.splice(at.index, 0, at.node), message);
      if (typeof target === "string") return fail(target);
      if (target.kind !== at.kind) return fail(`a ${at.kind} cannot move into a container of ${target.kind}s`);
      const error = insertAt(target.list, at.node, op.position);
      return error ? fail(error) : null;
    }
    case "set_requirement": {
      const at = locate(tree, op.target_id);
      if (!at) return `"${op.target_id}" not found`;
      (at.node as { requirement?: string }).requirement = op.requirement;
      return null;
    }
    case "set_content_source": {
      const at = locate(tree, op.target_id);
      if (!at) return `"${op.target_id}" not found`;
      if (at.kind !== "chapter" && at.kind !== "section") return `"${op.target_id}" is not a chapter or section`;
      const node = at.node as Chapter | Section;
      node.content_source = op.content_source;
      if (op.upload_request) node.upload_request = op.upload_request;
      else if (op.content_source === "ai_generated") delete node.upload_request;
      return null;
    }
  }
}

/** Id of the chapter or section that holds a (detached) section's former list. */
function parentOf(tree: Tree, at: Location): string | null {
  for (const chapter of tree.body) {
    if (chapter.sections === at.list) return chapter.id;
    const find = (list: Section[]): string | null => {
      for (const s of list) {
        if (s.children === at.list) return s.id;
        const inner = s.children ? find(s.children) : null;
        if (inner) return inner;
      }
      return null;
    };
    const found = find(chapter.sections);
    if (found) return found;
  }
  return null;
}

/* ---------------------------------------------------------------- resolve */

export type ResolveIssue = { templateId: string; opIndex: number; op: StructureOp["op"]; message: string };

const LAYER_RANK = new Map(LAYERS.map((l, i) => [l, i]));

/**
 * Resolves a chain (root first). The root supplies the full structure and complete formatting; each child
 * edits the structure only through `ops` and overrides formatting field by field. A child's own
 * front_matter/body/back_matter lists are ignored (ops are the only structure edit). Issues from skipped
 * ops go to `onIssue`.
 */
export function resolveTemplate(chain: Template[], options: { onIssue?: (issue: ResolveIssue) => void } = {}): ResolvedTemplate {
  if (!chain.length) throw new TemplateChainError("Empty template chain");
  const [root] = chain;
  if (root.extends) throw new TemplateChainError(`Missing parent "${root.extends}" of "${root.template_id}"`);
  const seen = new Set<string>();
  chain.forEach((t, i) => {
    if (seen.has(t.template_id)) throw new TemplateChainError(`Cycle in template chain at "${t.template_id}"`);
    seen.add(t.template_id);
    if (i === 0) return;
    const parent = chain[i - 1];
    if (t.extends !== parent.template_id) throw new TemplateChainError(`"${t.template_id}" does not extend "${parent.template_id}"`);
    if (LAYER_RANK.get(t.layer)! < LAYER_RANK.get(parent.layer)!) {
      throw new TemplateChainError(`Layer "${t.layer}" of "${t.template_id}" cannot sit above "${parent.layer}"`);
    }
  });

  const tree: Tree = structuredClone({
    front_matter: root.structure?.front_matter ?? [],
    body: root.structure?.body ?? [],
    back_matter: root.structure?.back_matter ?? [],
  });
  let formatting: FormattingDiff = structuredClone(root.formatting ?? {});
  let scope = { ...root.scope };

  for (const template of chain.slice(1)) {
    (template.structure?.ops ?? []).forEach((op, opIndex) => {
      const message = applyOp(tree, op);
      if (message) options.onIssue?.({ templateId: template.template_id, opIndex, op: op.op, message });
    });
    formatting = deepMerge(formatting, template.formatting);
    scope = { ...scope, ...template.scope };
  }

  const complete = formattingSchema.safeParse(formatting);
  if (!complete.success) {
    const issue = complete.error.issues[0];
    throw new TemplateChainError(`Resolved formatting is incomplete at ${issue?.path.join(".") || "root"}: ${issue?.message}`);
  }
  const last = chain[chain.length - 1];
  return { template_id: last.template_id, chain: chain.map((t) => t.template_id), layer: last.layer, scope, structure: tree, formatting: complete.data };
}
