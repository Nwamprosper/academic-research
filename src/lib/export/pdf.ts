import "server-only";
import { existsSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { resolveLayout } from "@/lib/templates/layout";
import { printSettings, type PrintSettings } from "./html";
import { paginate } from "./paginate";

/**
 * Prints HTML to PDF with headless Chromium. On Vercel (Linux) the browser comes from @sparticuz/chromium;
 * locally a Chrome or Edge install is used: CHROME_EXECUTABLE_PATH, else common install paths.
 */
export class BrowserUnavailableError extends Error {
  constructor() {
    super("No Chromium executable found");
    this.name = "BrowserUnavailableError";
  }
}

const LOCAL_BROWSERS: Partial<Record<NodeJS.Platform, string[]>> = {
  win32: [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ],
  darwin: [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  ],
  linux: ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"],
};

export function isServerless(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.VERCEL || env.AWS_LAMBDA_FUNCTION_NAME);
}

/** A configured or installed local browser, or null. */
export function findLocalBrowser(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  exists: (file: string) => boolean = existsSync,
): string | null {
  const configured = env.CHROME_EXECUTABLE_PATH?.trim();
  if (configured) return exists(configured) ? configured : null;
  return (LOCAL_BROWSERS[platform] ?? []).find((file) => exists(file)) ?? null;
}

type Launch = { executablePath: string; args: string[] };

async function launchOptions(): Promise<Launch> {
  if (!process.env.CHROME_EXECUTABLE_PATH?.trim() && isServerless() && process.platform === "linux") {
    const { default: chromium } = await import("@sparticuz/chromium");
    chromium.setGraphicsMode = false;
    return { executablePath: await chromium.executablePath(), args: chromium.args };
  }
  const local = findLocalBrowser();
  if (!local) throw new BrowserUnavailableError();
  return {
    executablePath: local,
    args: ["--disable-gpu", "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--mute-audio"],
  };
}

const cm = (n: number) => `${n}cm`;
const TIMEOUT_MS = 45_000;
/** The shared browser closes after this long without an export. */
export const BROWSER_IDLE_MS = 2 * 60 * 1000;

type Browser = import("puppeteer-core").Browser;

/** Milliseconds per stage of one render (logged by the export service). */
/** `frontPages`: preliminary pages printed before the body (numbered apart from it). */
export type RenderTimings = { launchMs: number; pageMs: number; setContentMs: number; pdfMs: number; numberMs: number; parts: number; reused: boolean; frontPages: number };

/**
 * One headless browser per server process, launched on first use and reused by later exports (launching
 * costs most of an export). Each export gets its own page. The browser closes after `BROWSER_IDLE_MS`
 * without work and is relaunched when it has crashed or disconnected.
 */
let shared: Promise<Browser> | null = null;
let active = 0;
let idleTimer: ReturnType<typeof setTimeout> | null = null;

async function launchBrowser(): Promise<Browser> {
  const { executablePath, args } = await launchOptions();
  const { default: puppeteer } = await import("puppeteer-core");
  const browser = await puppeteer.launch({ executablePath, args, headless: true, timeout: TIMEOUT_MS });
  browser.on("disconnected", () => {
    if (shared) void shared.then((b) => b === browser && (shared = null), () => {});
  });
  return browser;
}

async function acquireBrowser(): Promise<{ browser: Browser; reused: boolean }> {
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
  if (shared) {
    const browser = await shared.catch(() => null);
    if (browser?.connected) return { browser, reused: true };
    shared = null;
  }
  const launching = launchBrowser();
  shared = launching;
  launching.catch(() => {
    if (shared === launching) shared = null;
  });
  return { browser: await launching, reused: false };
}

function releaseBrowser() {
  active = Math.max(0, active - 1);
  if (active > 0 || idleTimer) return;
  idleTimer = setTimeout(() => {
    idleTimer = null;
    if (active > 0 || !shared) return;
    const closing = shared;
    shared = null;
    void closing.then((b) => b.close()).catch(() => {});
  }, BROWSER_IDLE_MS);
  idleTimer.unref?.();
}

/** Closes the shared browser now (scripts call this so the process can exit). */
export async function closeBrowser(): Promise<void> {
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
  const closing = shared;
  shared = null;
  if (closing) await closing.then((b) => b.close()).catch(() => {});
}

/** Prints slide HTML (`buildSlidesHtml`: 13.333 × 7.5 in pages set by `@page`) to a PDF, with no page numbering added. */
export async function renderSlidesPdf(html: string): Promise<Uint8Array> {
  active++;
  try {
    const { browser } = await acquireBrowser();
    const page = await browser.newPage();
    try {
      await page.setRequestInterception(true);
      page.on("request", (request) => {
        const url = request.url();
        if (url.startsWith("data:") || url === "about:blank") void request.continue();
        else void request.abort();
      });
      await page.setContent(html, { waitUntil: "load", timeout: TIMEOUT_MS });
      return await page.pdf({ preferCSSPageSize: true, printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 }, timeout: TIMEOUT_MS });
    } finally {
      await page.close().catch(() => {});
    }
  } finally {
    releaseBrowser();
  }
}

/**
 * Renders standalone HTML from `buildPrintDocument` (no network: only data: URLs load) to a PDF. The
 * content is loaded once; when it has a preliminary part and numbering restarts at Chapter One, the same
 * page prints twice (preliminary pages, then the body, toggled by `body[data-part]`) and `paginate` joins
 * the parts and stamps lower-roman then Arabic page numbers.
 */
export async function renderPdf(
  html: string,
  timings?: Partial<RenderTimings>,
  settings: PrintSettings = printSettings(resolveLayout({ kind: "lit-review" })),
): Promise<Uint8Array> {
  active++;
  let t = performance.now();
  const lap = () => {
    const now = performance.now();
    const ms = Math.round(now - t);
    t = now;
    return ms;
  };
  try {
    const { browser, reused } = await acquireBrowser();
    if (timings) Object.assign(timings, { launchMs: lap(), reused });
    const page = await browser.newPage();
    try {
      await page.setRequestInterception(true);
      page.on("request", (request) => {
        const url = request.url();
        if (url.startsWith("data:") || url === "about:blank") void request.continue();
        else void request.abort();
      });
      if (timings) timings.pageMs = lap();
      // Fonts are inlined as data URLs, so "load" plus document.fonts.ready is enough (no network to idle on).
      await page.setContent(html, { waitUntil: "load", timeout: TIMEOUT_MS });
      await page.evaluate(() => document.fonts.ready.then(() => true)).catch(() => true);
      const hasFront = await page.evaluate(() => Boolean(document.querySelector(".part-front")?.childElementCount));
      if (timings) timings.setContentMs = lap();
      const options = {
        format: settings.size,
        printBackground: true,
        margin: { top: cm(settings.marginsCm.top), right: cm(settings.marginsCm.right), bottom: cm(settings.marginsCm.bottom), left: cm(settings.marginsCm.left) },
        timeout: TIMEOUT_MS,
      } as const;
      const split = hasFront && settings.restart;
      let front: Uint8Array | null = null;
      if (split) {
        await page.evaluate(() => document.body.setAttribute("data-part", "front"));
        front = await page.pdf(options);
        await page.evaluate(() => document.body.setAttribute("data-part", "body"));
      }
      const body = await page.pdf(options);
      const frontPages = front ? (await PDFDocument.load(front)).getPageCount() : 0;
      if (timings) Object.assign(timings, { pdfMs: lap(), parts: split ? 2 : 1, frontPages });
      const pdf = await paginate(front, body, { ...settings.paginate, titlePage: settings.paginate.titlePage && hasFront }, settings.restart);
      if (timings) timings.numberMs = lap();
      return pdf;
    } finally {
      await page.close().catch(() => {});
    }
  } catch (error) {
    // A crashed browser is replaced on the next export.
    if (shared) {
      const current = shared;
      void current.then((b) => (b.connected ? null : (shared === current ? (shared = null) : null))).catch(() => {});
    }
    throw error;
  } finally {
    releaseBrowser();
  }
}
