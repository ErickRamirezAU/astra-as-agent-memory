// Records the README demo: a fact told in one session is recalled in a new one,
// then the memory console shows what was stored and retrieved.
//
// Needs the app running (docker compose up in app/). Run from this folder:
//   npm install && npx playwright install chromium
//   node record.mjs
// Output: ../../images/demo.mp4 and ../../images/demo.gif
//
// Uses a throwaway "demo" user and deletes its memories before and after.

import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, "../../images");
const RAW = path.join(HERE, "raw");
const APP = process.env.APP_URL ?? "http://localhost:3000";
const API = process.env.API_URL ?? "http://localhost:8000";
const USER = "demo";
const SIZE = { width: 1440, height: 900 };

const FACT = "I live in Melbourne and I'm vegetarian.";
const QUESTION = "Where should I eat dinner tonight?";

async function clearMemories() {
  const res = await fetch(`${API}/api/memories?user_id=${USER}`);
  if (!res.ok) throw new Error(`GET memories failed: ${res.status}`);
  for (const m of await res.json()) {
    await fetch(`${API}/api/memories/${m.id}`, { method: "DELETE" });
  }
}

// A caption bar so viewers know which session they're looking at.
async function caption(page, text) {
  await page.evaluate((t) => {
    let el = document.getElementById("demo-caption");
    if (!el) {
      el = document.createElement("div");
      el.id = "demo-caption";
      el.style.cssText =
        "position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:9999;" +
        "background:#1c1917;color:#fff;font:600 18px system-ui;padding:10px 20px;" +
        "border-radius:999px;box-shadow:0 4px 16px rgba(0,0,0,.25)";
      document.body.appendChild(el);
    }
    el.textContent = t;
  }, text);
}

// Long LLM waits are recorded as cuts and shortened in ffmpeg.
const cuts = [];
let t0;
const now = () => (Date.now() - t0) / 1000;

async function sendAndWait(page, text, replies) {
  const box = page.getByLabel("Message", { exact: true });
  await box.click();
  await box.pressSequentially(text, { delay: 22 });
  await page.waitForTimeout(400);
  await box.press("Enter");
  await page.waitForTimeout(800); // keep a moment of "Thinking…"
  const start = now();
  await page.getByText(/recalled$/).nth(replies - 1).waitFor({ timeout: 120_000 });
  cuts.push([start, now() - 0.3]);
}

async function main() {
  await clearMemories();
  rmSync(RAW, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });

  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: SIZE,
    deviceScaleFactor: 1,
    recordVideo: { dir: RAW, size: SIZE },
  });
  t0 = Date.now();
  await context.addInitScript((u) => localStorage.setItem("agent-memory-user", u), USER);
  const page = await context.newPage();

  await page.goto(`${APP}/chat`);
  await page.getByLabel("Message", { exact: true }).waitFor();
  const startAt = now();
  await caption(page, "Session 1: tell it a fact");
  await page.waitForTimeout(600);
  await sendAndWait(page, FACT, 1);
  await page.waitForTimeout(800);

  await page.reload();
  await page.getByLabel("Message", { exact: true }).waitFor();
  await caption(page, "Session 2: new session, chat history gone");
  await page.waitForTimeout(800);
  await sendAndWait(page, QUESTION, 1);
  await page.waitForTimeout(3000);

  await page.goto(`${APP}/admin`);
  await page.getByText("Melbourne", { exact: false }).first().waitFor({ timeout: 30_000 });
  await caption(page, "Memory console: what was stored and recalled");
  await page.waitForTimeout(3500);
  const endAt = now();

  await context.close();
  await browser.close();
  await clearMemories();

  const raw = path.join(RAW, readdirSync(RAW).find((f) => f.endsWith(".webm")));
  encode(raw, keepSegments(startAt, endAt));
  rmSync(RAW, { recursive: true, force: true });
}

// Keep everything except the middle of each LLM wait (leave 0.6 s of it).
function keepSegments(start, end) {
  const keep = [];
  let from = start;
  for (const [a, b] of cuts) {
    if (b - a > 0.8) {
      keep.push([from, a + 0.6]);
      from = b;
    }
  }
  keep.push([from, end]);
  return keep;
}

function encode(input, segments) {
  const parts = segments
    .map(([a, b], i) => `[0:v]trim=${a.toFixed(2)}:${b.toFixed(2)},setpts=PTS-STARTPTS[v${i}]`)
    .join(";");
  const concat = segments.map((_, i) => `[v${i}]`).join("") + `concat=n=${segments.length}:v=1[cut]`;
  const graph = `${parts};${concat}`;
  const mp4 = path.join(OUT, "demo.mp4");
  const gif = path.join(OUT, "demo.gif");

  execFileSync("ffmpeg", ["-y", "-i", input, "-filter_complex", graph, "-map", "[cut]",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "23", "-movflags", "+faststart", mp4],
    { stdio: "inherit" });

  execFileSync("ffmpeg", ["-y", "-i", mp4, "-vf",
    "fps=12,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4",
    gif], { stdio: "inherit" });

  console.log(`Wrote ${mp4}\nWrote ${gif}`);
}

main().catch(async (err) => {
  console.error(err);
  await clearMemories().catch(() => {});
  process.exit(1);
});
