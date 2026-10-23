import { execFileSync } from "node:child_process";
import { encode } from "@auth/core/jwt";
import { expect, test, type Page } from "@playwright/test";

const LOCAL_DB = process.env.E2E_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:5433/postgres?sslmode=disable";
const SECRET = "e2e-test-secret-not-for-production";
const COOKIE = "authjs.session-token";
const WIDTHS = [360, 390, 768];

type Seed = { userId: string; projects: Record<string, string>; outputs: Record<string, string>; searchId: string; paperId: string; documentId: string | null };
let seed: Seed;
let token: string;

test.beforeAll(async () => {
  const out = execFileSync("npx", ["tsx", "--conditions=react-server", "e2e/seed.ts"], {
    env: { ...process.env, DATABASE_URL: LOCAL_DB },
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  seed = JSON.parse(out.trim().split("\n").filter((l) => l.startsWith("{")).pop()!);
  token = await encode({
    token: { sub: seed.userId, email: "e2e@example.com", name: "E2E Tester", method: "credentials", checkedAt: Date.now() + 3_600_000_000 },
    secret: SECRET,
    salt: COOKIE,
  });
});

test.beforeEach(async ({ context }) => {
  await context.addCookies([{ name: COOKIE, value: token, url: "http://localhost:3100" }]);
});

/** Pages reachable from a project plus the main tabs. Built after seeding, so ids are real. */
function pages(): { name: string; path: string }[] {
  const p = seed.projects;
  const o = seed.outputs;
  const list: { name: string; path: string }[] = [
    { name: "home", path: "/" },
    { name: "research", path: "/research" },
    { name: "write", path: "/write" },
    { name: "projects", path: "/projects" },
    { name: "account", path: "/account" },
    { name: "save-and-earn", path: "/account/wallet" },
    { name: "coins (pricing)", path: "/pricing" },
    { name: "billing", path: "/account/billing" },
    { name: "paper", path: `/papers/${seed.paperId}` },
    { name: "search results", path: `/projects/${p["general"]}/searches/${seed.searchId}` },
    { name: "corrections (project)", path: `/projects/${p["general"]}/corrections` },
    { name: "new document", path: `/projects/${p["undergraduate-project"]}/documents/new` },
    { name: "new document details", path: `/projects/${p["undergraduate-project"]}/documents/new/details` },
  ];
  for (const [type, id] of Object.entries(p)) list.push({ name: `project hub: ${type}`, path: `/projects/${id}` });
  for (const [kind, id] of Object.entries(o)) list.push({ name: `output: ${kind}`, path: `/projects/${p["general"]}/outputs/${id}` });
  list.push({ name: "output corrections", path: `/projects/${p["general"]}/outputs/${o["lit-review"]}/corrections` });
  if (seed.documentId) list.push({ name: "full document", path: `/projects/${p["undergraduate-project"]}/documents/${seed.documentId}` });
  return list;
}

async function overflow(page: Page) {
  return page.evaluate(() => {
    const width = window.innerWidth;
    const root = document.documentElement;
    const found: { text: string; right: number }[] = [];
    if (root.scrollWidth > width) {
      for (const el of Array.from(document.body.querySelectorAll("*"))) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.right <= width + 1) continue;
        // Skip anything inside its own horizontal scroller: that is the intended behaviour.
        let scroller = false;
        for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
          const ox = getComputedStyle(a).overflowX;
          if (ox === "auto" || ox === "scroll" || ox === "hidden") { scroller = true; break; }
        }
        if (scroller) continue;
        const tag = el.tagName.toLowerCase();
        const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).slice(0, 3).join(".") : "";
        found.push({ text: `${tag}${el.id ? `#${el.id}` : ""}${cls ? `.${cls}` : ""} right=${Math.round(r.right)}`, right: r.right });
      }
    }
    // The widest elements are the cause; their ancestors also overflow, so list the top few only.
    found.sort((a, b) => b.right - a.right);
    return { scrollWidth: root.scrollWidth, innerWidth: width, offenders: found.slice(0, 4).map((f) => f.text) };
  });
}

for (const theme of ["light", "dark"] as const) {
  for (const width of WIDTHS) {
    test(`no horizontal overflow at ${width}px (${theme})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
      const failures: string[] = [];
      for (const target of pages()) {
        const response = await page.goto(target.path, { waitUntil: "load", timeout: 90_000 }).catch(() => null);
        await page.waitForTimeout(600);
        const text = (await page.locator("body").innerText()).slice(0, 4000);
        if (!response || response.status() >= 400 || /Something went wrong/i.test(text)) {
          failures.push(`${target.name}: did not render (${response?.status() ?? "no response"})`);
          continue;
        }
        const result = await overflow(page);
        if (result.scrollWidth > result.innerWidth) {
          failures.push(`${target.name}: scrollWidth ${result.scrollWidth} > ${result.innerWidth}; ${result.offenders.join(" | ")}`);
        }
      }
      expect(failures, failures.join("\n")).toEqual([]);
    });
  }
}
