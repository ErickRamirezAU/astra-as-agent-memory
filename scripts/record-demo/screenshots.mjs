// Takes the README screenshots: /chat recalling a memory in a new session,
// and /admin with the memories and the retrieval trace.
//
// Needs the app running (docker compose up in app/). Run from this folder:
//   node screenshots.mjs
// Output: ../../images/chat.png and ../../images/console.png
//
// Uses a throwaway "demo" user and deletes its memories before and after.

import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, "../../images");
const APP = process.env.APP_URL ?? "http://localhost:3000";
const API = process.env.API_URL ?? "http://localhost:8000";
const USER = "demo";

async function clearMemories() {
  const res = await fetch(`${API}/api/memories?user_id=${USER}`);
  if (!res.ok) throw new Error(`GET memories failed: ${res.status}`);
  for (const m of await res.json()) {
    await fetch(`${API}/api/memories/${m.id}`, { method: "DELETE" });
  }
}

async function send(page, text) {
  const box = page.getByLabel("Message", { exact: true });
  await box.fill(text);
  await box.press("Enter");
  await page.getByText(/recalled$/).last().waitFor({ timeout: 120_000 });
}

async function main() {
  await clearMemories();
  mkdirSync(OUT, { recursive: true });

  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 2,
  });
  await context.addInitScript((u) => localStorage.setItem("agent-memory-user", u), USER);
  const page = await context.newPage();

  // Session 1 saves the facts; session 2 (after a reload) recalls them.
  await page.goto(`${APP}/chat`);
  await send(page, "I live in Melbourne and I'm vegetarian.");
  await page.reload();
  await send(page, "Where should I eat dinner tonight?");
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, "chat.png") });

  await page.goto(`${APP}/admin`);
  await page.getByText("Melbourne", { exact: false }).first().waitFor({ timeout: 30_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, "console.png") });

  await browser.close();
  await clearMemories();
  console.log(`Wrote ${OUT}/chat.png and ${OUT}/console.png`);
}

main().catch(async (err) => {
  console.error(err);
  await clearMemories().catch(() => {});
  process.exit(1);
});
