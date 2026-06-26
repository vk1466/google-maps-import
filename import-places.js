#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROFILE_DIR = path.join(__dirname, ".chrome-profile");

function parseArgs(argv) {
  const opts = { list: "want to go", path: null, connect: null, jobs: null };
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--list" || arg === "-l") opts.list = argv[++i];
    else if (arg === "--path" || arg === "-p") opts.path = argv[++i];
    else if (arg === "--input" || arg === "-i") opts.path = argv[++i];
    else if (arg === "--takeout-dir" || arg === "-t") opts.path = argv[++i];
    else if (arg === "--connect" || arg === "-c") opts.connect = argv[++i];
    else if (arg === "--jobs" || arg === "-j") opts.jobs = argv[++i];
    else if (arg === "--help" || arg === "-h") opts.help = true;
  }
  if (!opts.connect && process.env.CHROME_DEBUG_URL) {
    opts.connect = process.env.CHROME_DEBUG_URL;
  }
  return opts;
}

function usage() {
  console.log(`Usage:
  node import-places.js --path <file-or-directory> [--list "Want to go"]
  node import-places.js --jobs jobs.json

Options:
  -p, --path         CSV file, URL text file, or directory of CSVs
  -l, --list         Saved list name (default: "Want to go")
  -j, --jobs         JSON file with [{ "list": "...", "urls": [...] }, ...]
  -c, --connect      Attach to Chrome at debug URL (e.g. http://127.0.0.1:9222)
  -h, --help         Show this help

Path handling:
  - .csv file        Takeout-style CSV (Title,Note,URL,...)
  - .txt file        One Google Maps URL per line
  - directory        All .csv files inside (uses Saved/ if present, e.g. Takeout)

Sign in manually in the browser window, then press Enter in this terminal.`);
}

function readUrls(filepath) {
  return fs
    .readFileSync(filepath, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("https://www.google.com/maps/"));
}

function loadJobs(opts) {
  if (opts.jobs) {
    const jobs = JSON.parse(fs.readFileSync(opts.jobs, "utf8"));
    if (!Array.isArray(jobs) || !jobs.length) {
      throw new Error(`No jobs found in ${opts.jobs}`);
    }
    return jobs;
  }

  if (!opts.path) return null;

  const urls = loadUrlsFromPath(opts.path);
  if (!urls.length) {
    throw new Error(`No Google Maps URLs found at ${opts.path}`);
  }

  return [{ list: opts.list, urls }];
}

function loadUrlsFromPath(targetPath) {
  const resolved = path.resolve(targetPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Path not found: ${resolved}`);
  }

  const seen = new Set();
  const urls = [];

  function addUrls(newUrls) {
    for (const url of newUrls) {
      if (!seen.has(url)) {
        seen.add(url);
        urls.push(url);
      }
    }
  }

  const stat = fs.statSync(resolved);
  if (stat.isFile()) {
    addUrls(readUrlsFromFile(resolved));
    return urls;
  }

  if (!stat.isDirectory()) {
    throw new Error(`Not a file or directory: ${resolved}`);
  }

  const savedDir = path.join(resolved, "Saved");
  const searchDir = fs.existsSync(savedDir) ? savedDir : resolved;
  const csvFiles = fs
    .readdirSync(searchDir)
    .filter((name) => name.toLowerCase().endsWith(".csv"))
    .sort((a, b) => a.localeCompare(b));

  if (!csvFiles.length) {
    throw new Error(`No CSV files found in ${searchDir}`);
  }

  for (const name of csvFiles) {
    addUrls(readUrlsFromCsv(path.join(searchDir, name)));
  }

  return urls;
}

function readUrlsFromFile(filepath) {
  if (filepath.toLowerCase().endsWith(".csv")) {
    return readUrlsFromCsv(filepath);
  }
  return readUrls(filepath);
}

function readUrlsFromCsv(csvPath) {
  const text = fs.readFileSync(csvPath, "utf8");
  const lines = text.split(/\r?\n/).filter(Boolean);
  if (!lines.length) return [];

  const header = parseCsvLine(lines[0]).map((col) => col.trim().toLowerCase());
  const urlIndex = header.indexOf("url");

  const urls = [];
  for (const line of lines.slice(1)) {
    const cols = parseCsvLine(line);
    const url = ((urlIndex >= 0 ? cols[urlIndex] : cols[2]) || "").trim();
    if (url.startsWith("https://www.google.com/maps/")) {
      urls.push(url);
    }
  }
  return urls;
}

function parseCsvLine(line) {
  const cols = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cols.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  cols.push(current);
  return cols;
}

async function waitForManualSignIn() {
  const rl = readline.createInterface({ input, output });
  console.log("\n1. Sign in to your Google account in the browser window.");
  console.log("2. Open https://maps.google.com and confirm you are signed in.");
  console.log("3. Return here and press Enter.\n");
  await rl.question("Press Enter to start importing places... ");
  rl.close();
}

async function applyStealth(page) {
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => undefined });
  });
}

async function launchBrowser(connectUrl) {
  if (connectUrl) {
    console.log(`Attaching to Chrome at ${connectUrl}`);
    const browser = await puppeteer.connect({
      browserURL: connectUrl,
      defaultViewport: null,
    });
    const pages = await browser.pages();
    const page = pages[0] ?? (await browser.newPage());
    await applyStealth(page);
    return { browser, page, attached: true };
  }

  console.log("Launching Google Chrome (installed app, not bundled Chromium)...");
  const browser = await puppeteer.launch({
    headless: false,
    channel: "chrome",
    userDataDir: PROFILE_DIR,
    defaultViewport: null,
    ignoreDefaultArgs: ["--enable-automation"],
    args: [
      "--start-maximized",
      "--disable-blink-features=AutomationControlled",
      "--no-first-run",
      "--no-default-browser-check",
    ],
  });

  const page = await browser.newPage();
  await applyStealth(page);
  return { browser, page, attached: false };
}

async function savePlaceToList(page, listName) {
  const normalizedList = listName.trim().toLowerCase();
  const saveSelector = 'button[aria-label^="Save"], button[aria-label^="save"]';

  const found = await page
    .waitForSelector(saveSelector, { timeout: 15000 })
    .catch(() => null);

  if (!found) {
    return { ok: false, reason: "Save button not found" };
  }

  const label = await page.$eval(saveSelector, (el) =>
    (el.getAttribute("aria-label") || "").trim().toLowerCase()
  );

  if (!label.startsWith("save")) {
    return { ok: true, reason: "already saved" };
  }

  await page.click(saveSelector);
  await new Promise((r) => setTimeout(r, 800));

  const picked = await page.evaluate((targetList) => {
    const entries = [
      ...document.querySelectorAll(
        '#hovercard div[data-index][jsaction], [role="menuitem"], [role="menuitemradio"], [role="option"]'
      ),
    ];

    for (const entry of entries) {
      const text = (entry.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
      if (!text.includes(targetList)) continue;

      const checked =
        entry.querySelector(
          "div.badge-icon.maps-sprite-pane-action-ic-check-small, [aria-checked='true'], [aria-selected='true']"
        ) !== null;

      if (!checked) entry.click();
      return { ok: true, reason: checked ? "already in list" : "added" };
    }

    return { ok: false, reason: `list "${targetList}" not found in save menu` };
  }, normalizedList);

  return picked;
}

async function importJob(page, job, jobIndex, jobCount) {
  const urls = job.urls;
  const prefix = jobCount > 1 ? `[${jobIndex + 1}/${jobCount} ${job.list}]` : "";

  console.log(`\n${prefix} Importing ${urls.length} place(s) into list: ${job.list}`);

  let ok = 0;
  let skipped = 0;
  let failed = 0;

  for (const [index, url] of urls.entries()) {
    const label = prefix
      ? `${prefix} [${index + 1}/${urls.length}]`
      : `[${index + 1}/${urls.length}]`;
    console.log(`${label} ${url}`);

    try {
      await page.goto(url, { waitUntil: "networkidle2", timeout: 60000 });
      const result = await savePlaceToList(page, job.list);

      if (result.ok) {
        if (result.reason === "already saved" || result.reason === "already in list") {
          skipped++;
          console.log(`${label} skipped (${result.reason})`);
        } else {
          ok++;
          console.log(`${label} saved (${result.reason})`);
        }
      } else {
        failed++;
        console.log(`${label} failed (${result.reason})`);
      }
    } catch (err) {
      failed++;
      console.log(`${label} failed (${err.message})`);
    }

    await new Promise((r) => setTimeout(r, 300));
  }

  return { ok, skipped, failed, total: urls.length };
}

async function main() {
  const opts = parseArgs(process.argv);
  if (opts.help) {
    usage();
    process.exit(0);
  }

  let jobs;
  try {
    jobs = loadJobs(opts);
  } catch (err) {
    console.error(err.message);
    usage();
    process.exit(1);
  }

  if (!jobs?.length) {
    usage();
    process.exit(1);
  }

  const totalPlaces = jobs.reduce((sum, job) => sum + job.urls.length, 0);
  console.log(`Importing ${totalPlaces} place(s) into list: ${jobs[0].list}`);
  if (opts.path) {
    console.log(`Source: ${path.resolve(opts.path)}`);
  }

  const { browser, page, attached } = await launchBrowser(opts.connect);
  await page.goto("https://maps.google.com/", { waitUntil: "domcontentloaded" });

  await waitForManualSignIn();

  let ok = 0;
  let skipped = 0;
  let failed = 0;

  for (const [index, job] of jobs.entries()) {
    const result = await importJob(page, job, index, jobs.length);
    ok += result.ok;
    skipped += result.skipped;
    failed += result.failed;
  }

  console.log(`\nAll done. saved=${ok}, skipped=${skipped}, failed=${failed}`);
  if (attached) {
    console.log("Detached from Chrome. Your browser window stays open.");
    browser.disconnect();
  } else {
    console.log("Close the browser window when finished.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
