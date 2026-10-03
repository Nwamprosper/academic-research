"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type SVGProps,
  type TouchEvent as ReactTouchEvent,
} from "react";
import {
  deleteProjectFromMenuAction,
  setProjectHiddenAction,
  setProjectPinnedAction,
  type ProjectMenuResult,
} from "@/lib/actions/project-menu";
import { PROJECT_MENU_COPY as COPY } from "@/lib/copy/project-menu";
import type { ProjectPatch } from "@/lib/projects/order";
import { MoreIcon } from "./icons";
import { cx } from "./ui";

export type MenuTarget = { id: string; title: string; pinnedAt: Date | null; hiddenAt: Date | null };

type Point = { x: number; y: number };
type OpenMenu = { target: MenuTarget; point: Point; trigger: HTMLElement | null };
type Toast = { id: number; message: string; error: boolean };

type ProjectMenuContextValue = {
  patches: ProjectPatch[];
  openId: string | null;
  openMenu: (target: MenuTarget, point: Point, trigger: HTMLElement | null) => void;
};

const ProjectMenuContext = createContext<ProjectMenuContextValue>({
  patches: [],
  openId: null,
  openMenu: () => {},
});

export function useProjectPatches() {
  return useContext(ProjectMenuContext).patches;
}

const LONG_PRESS_MS = 500;
const VIEWPORT_MARGIN = 8;

function SvgIcon({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      {children}
    </svg>
  );
}

export const PinIcon = (p: SVGProps<SVGSVGElement>) => (
  <SvgIcon {...p}><path d="M9 4h6l-1 6 3.5 3.5v1.5h-11v-1.5L10 10 9 4ZM12 15v5" /></SvgIcon>
);
const PinOffIcon = (p: SVGProps<SVGSVGElement>) => (
  <SvgIcon {...p}><path d="M9 4h6l-1 6 3.5 3.5v1.5H6.5v-1.5L10 10 9 4ZM12 15v5M4 4l16 16" /></SvgIcon>
);
const HideIcon = (p: SVGProps<SVGSVGElement>) => (
  <SvgIcon {...p}><path d="M9.9 5.8A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.6 3.4M6.6 6.9C3.9 8.6 2.5 12 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4.8-1.4M10 10.1a2.8 2.8 0 0 0 3.9 3.9M3.5 3.5l17 17" /></SvgIcon>
);
const UnhideIcon = (p: SVGProps<SVGSVGElement>) => (
  <SvgIcon {...p}><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="2.8" /></SvgIcon>
);
const TrashIcon = (p: SVGProps<SVGSVGElement>) => (
  <SvgIcon {...p}><path d="M4.5 7h15M10 11v6M14 11v6M6.5 7l.8 11.2A2 2 0 0 0 9.3 20h5.4a2 2 0 0 0 2-1.8L17.5 7M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2" /></SvgIcon>
);

/** Shared state for the project menu: optimistic patches, the open menu, the delete dialog and the toast. */
export function ProjectMenuProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [, startTransition] = useTransition();
  const [patches, addPatch] = useOptimistic<ProjectPatch[], ProjectPatch>([], (state, patch) => [...state, patch]);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [confirm, setConfirm] = useState<{ target: MenuTarget; trigger: HTMLElement | null } | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);

  const openMenu = useCallback((target: MenuTarget, point: Point, trigger: HTMLElement | null) => {
    setMenu({ target, point, trigger });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function showToast(message: string, error: boolean) {
    setToast({ id: Date.now(), message, error });
  }

  function run(patch: ProjectPatch, action: () => Promise<ProjectMenuResult>, success: string, failure: string) {
    startTransition(async () => {
      addPatch(patch);
      let ok = false;
      try {
        ok = (await action()).ok;
      } catch {
        ok = false;
      }
      showToast(ok ? success : failure, !ok);
    });
  }

  function onSelect(kind: "pin" | "hide" | "delete", target: MenuTarget, trigger: HTMLElement | null) {
    setMenu(null);
    if (kind === "pin") {
      const pin = !target.pinnedAt;
      run(
        { id: target.id, pinnedAt: pin ? new Date() : null },
        () => setProjectPinnedAction(target.id, pin),
        pin ? COPY.toast.pinned : COPY.toast.unpinned,
        COPY.toast.failed,
      );
      if (trigger instanceof HTMLButtonElement) trigger.focus();
    } else if (kind === "hide") {
      const hide = !target.hiddenAt;
      run(
        { id: target.id, hiddenAt: hide ? new Date() : null },
        () => setProjectHiddenAction(target.id, hide),
        hide ? COPY.toast.hidden : COPY.toast.unhidden,
        COPY.toast.failed,
      );
    } else {
      setConfirm({ target, trigger });
    }
  }

  function confirmDelete() {
    if (!confirm) return;
    const { target } = confirm;
    setConfirm(null);
    const base = `/projects/${target.id}`;
    if (pathname === base || pathname.startsWith(`${base}/`)) router.replace("/");
    run({ id: target.id, deleted: true }, () => deleteProjectFromMenuAction(target.id), COPY.toast.deleted, COPY.toast.deleteFailed);
  }

  return (
    <ProjectMenuContext.Provider value={{ patches, openId: menu?.target.id ?? null, openMenu }}>
      {children}
      {menu && (
        <ContextMenu
          key={`${menu.target.id}-${menu.point.x}-${menu.point.y}`}
          menu={menu}
          onClose={(restoreFocus) => {
            setMenu(null);
            if (restoreFocus) menu.trigger?.focus();
          }}
          onSelect={(kind) => onSelect(kind, menu.target, menu.trigger)}
        />
      )}
      {confirm && (
        <DeleteDialog
          onCancel={() => {
            confirm.trigger?.focus();
            setConfirm(null);
          }}
          onConfirm={confirmDelete}
        />
      )}
      <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 bottom-6 z-[80] flex justify-center px-4">
        {toast && (
          <p
            key={toast.id}
            className={cx(
              "animate-fade-up rounded-xl border border-line bg-surface px-4 py-2.5 text-sm shadow-pop",
              toast.error ? "text-danger" : "text-ink",
            )}
          >
            {toast.message}
          </p>
        )}
      </div>
    </ProjectMenuContext.Provider>
  );
}

function ContextMenu({
  menu,
  onClose,
  onSelect,
}: {
  menu: OpenMenu;
  onClose: (restoreFocus: boolean) => void;
  onSelect: (kind: "pin" | "hide" | "delete") => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<Point | null>(null);
  const { target, point } = menu;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const maxX = window.innerWidth - width - VIEWPORT_MARGIN;
    const maxY = window.innerHeight - height - VIEWPORT_MARGIN;
    const x = Math.max(VIEWPORT_MARGIN, Math.min(point.x, maxX));
    const y = point.y > maxY ? Math.max(VIEWPORT_MARGIN, point.y - height) : point.y;
    setPosition({ x, y });
  }, [point]);

  useEffect(() => {
    if (position) ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [position]);

  useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose(false);
    };
    const onScroll = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) onClose(false);
    };
    const onResize = () => onClose(false);
    document.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    window.addEventListener("blur", onResize);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("blur", onResize);
    };
  }, [onClose]);

  function onKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    const items = Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const index = items.indexOf(document.activeElement as HTMLElement);
    const focusAt = (i: number) => items[(i + items.length) % items.length]?.focus();
    if (e.key === "ArrowDown") focusAt(index + 1);
    else if (e.key === "ArrowUp") focusAt(index - 1);
    else if (e.key === "Home") focusAt(0);
    else if (e.key === "End") focusAt(items.length - 1);
    else if (e.key === "Escape") onClose(true);
    else if (e.key === "Tab") onClose(true);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  const item =
    "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm outline-none transition-colors focus-visible:bg-sunken";

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={COPY.label(target.title)}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: position?.x ?? point.x, top: position?.y ?? point.y, visibility: position ? "visible" : "hidden" }}
      className="animate-fade-up fixed z-[70] w-44 rounded-xl border border-line bg-surface p-1 shadow-pop"
    >
      {!target.hiddenAt && (
        <button type="button" role="menuitem" tabIndex={-1} className={cx(item, "text-ink hover:bg-sunken")} onClick={() => onSelect("pin")}>
          {target.pinnedAt ? <PinOffIcon className="size-4 text-muted" /> : <PinIcon className="size-4 text-muted" />}
          {target.pinnedAt ? COPY.unpin : COPY.pin}
        </button>
      )}
      <button type="button" role="menuitem" tabIndex={-1} className={cx(item, "text-ink hover:bg-sunken")} onClick={() => onSelect("hide")}>
        {target.hiddenAt ? <UnhideIcon className="size-4 text-muted" /> : <HideIcon className="size-4 text-muted" />}
        {target.hiddenAt ? COPY.unhide : COPY.hide}
      </button>
      <div className="my-1 border-t border-line" role="separator" />
      <button
        type="button"
        role="menuitem"
        tabIndex={-1}
        className={cx(item, "text-danger hover:bg-danger-bg focus-visible:bg-danger-bg")}
        onClick={() => onSelect("delete")}
      >
        <TrashIcon className="size-4" />
        {COPY.delete}
      </button>
    </div>
  );
}

function DeleteDialog({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
  }, []);

  function onKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    } else if (e.key === "Tab") {
      const buttons = Array.from(ref.current?.querySelectorAll<HTMLElement>("button") ?? []);
      const index = buttons.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? index - 1 : index + 1;
      e.preventDefault();
      buttons[(next + buttons.length) % buttons.length]?.focus();
    }
  }

  return (
    <div className="fixed inset-0 z-[75] grid place-items-center bg-overlay p-4" onPointerDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div
        ref={ref}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="project-delete-title"
        aria-describedby="project-delete-body"
        onKeyDown={onKeyDown}
        className="animate-fade-up w-full max-w-sm rounded-2xl border border-line bg-surface p-5 shadow-pop"
      >
        <h2 id="project-delete-title" className="text-base font-semibold text-ink">
          {COPY.deleteTitle}
        </h2>
        <p id="project-delete-body" className="mt-2 text-sm leading-relaxed text-muted">
          {COPY.deleteBody}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" data-autofocus onClick={onCancel} className="h-9 rounded-lg px-3.5 text-sm font-semibold text-muted transition-colors hover:bg-sunken hover:text-ink">
            {COPY.cancel}
          </button>
          <button type="button" onClick={onConfirm} className="h-9 rounded-lg bg-danger px-3.5 text-sm font-semibold text-white transition-opacity hover:opacity-90">
            {COPY.deleteConfirm}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Right-click and long-press (touch) handlers for one project row; spread them on the row's link. */
export function useProjectMenuTrigger(target: MenuTarget) {
  const { openMenu } = useContext(ProjectMenuContext);
  const timer = useRef<number | null>(null);
  const start = useRef<Point | null>(null);
  const fired = useRef(false);

  const clear = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };

  useEffect(() => clear, []);

  const rowProps = {
    onContextMenu(e: ReactMouseEvent<HTMLElement>) {
      e.preventDefault();
      if (fired.current) return;
      openMenu(target, { x: e.clientX, y: e.clientY }, e.currentTarget);
    },
    onTouchStart(e: ReactTouchEvent<HTMLElement>) {
      fired.current = false;
      const touch = e.touches[0];
      if (!touch || e.touches.length > 1) return;
      start.current = { x: touch.clientX, y: touch.clientY };
      const el = e.currentTarget;
      clear();
      timer.current = window.setTimeout(() => {
        fired.current = true;
        if (start.current) openMenu(target, start.current, el);
      }, LONG_PRESS_MS);
    },
    onTouchMove(e: ReactTouchEvent<HTMLElement>) {
      const touch = e.touches[0];
      if (!touch || !start.current) return;
      if (Math.hypot(touch.clientX - start.current.x, touch.clientY - start.current.y) > 10) clear();
    },
    onTouchEnd(e: ReactTouchEvent<HTMLElement>) {
      clear();
      if (fired.current) e.preventDefault();
    },
    onTouchCancel: clear,
    onClickCapture(e: ReactMouseEvent<HTMLElement>) {
      if (!fired.current) return;
      fired.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };

  return rowProps;
}

/** "More options" button; visible on hover or focus of the row (`group`), always on touch screens. */
export function ProjectMoreButton({ target, className }: { target: MenuTarget; className?: string }) {
  const { openMenu, openId } = useContext(ProjectMenuContext);
  const show = (el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    openMenu(target, { x: rect.left, y: rect.bottom + 4 }, el);
  };
  return (
    <button
      type="button"
      aria-haspopup="menu"
      aria-expanded={openId === target.id}
      aria-label={COPY.label(target.title)}
      title={COPY.moreOptions}
      onClick={(e) => show(e.currentTarget)}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          show(e.currentTarget);
        }
      }}
      className={cx(
        "grid size-6 place-items-center rounded-md text-faint opacity-0 transition hover:bg-line hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 aria-expanded:opacity-100 [@media(hover:none)]:opacity-100",
        className,
      )}
    >
      <MoreIcon className="size-4" />
    </button>
  );
}
