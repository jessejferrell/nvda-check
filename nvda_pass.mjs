// Real screen reader pass: NVDA (Guidepup's portable build) reads every page top to bottom in browse mode,
// and everything it says is saved, one JSON line per page. Resumable: rounds stop after ~8.5 minutes;
// run again until it prints "0 left". Takes over the screen, keyboard and speakers while it runs.
//
// Runs on GitHub's Windows machines (repo jessejferrell/nvda-city-check, workflow nvda.yml), never on his PC:
// on his PC NVDA reads whatever window is in front (it read his mail and Obsidian on 2026-12-01).
// Local run (only when he is away; needs the driver from Projects/_tools/nvda-check):
//   NODE_PATH="C:\Users\Experienced Results\Projects\_tools\nvda-check\node_modules" node nvda_pass.mjs <urls.txt> <out.jsonl> [maxItems]
// Then: node nvda_report.mjs <out.jsonl> > report.md
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(process.env.NODE_PATH.split(';')[0] + '/');
const { nvda } = require('@guidepup/guidepup');
const { chromium } = require('playwright-core');

const [urlsFile, outFile, maxArg] = process.argv.slice(2);
const MAX_ITEMS = Number(maxArg || 450);
const ROUND_MS = Number(process.env.ROUND_MIN || 8.5) * 60 * 1000; // GitHub's Windows runners: ROUND_MIN=280
const t0 = Date.now();
const urls = fs.readFileSync(urlsFile, 'utf8').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
const done = new Set(fs.existsSync(outFile)
  ? fs.readFileSync(outFile, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l).url) : []);
const todo = urls.filter(u => !done.has(u));
console.log(`${done.size} done, ${todo.length} left`);
if (!todo.length) process.exit(0);

// A fixed profile folder marks OUR Edge, so the front-window check can tell it from every other program.
const PROFILE = path.join(path.dirname(path.resolve(outFile)), 'edge-profile-nvda');
const ctx = await chromium.launchPersistentContext(PROFILE, {
  headless: false, viewport: null,
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args: ['--start-maximized', '--force-renderer-accessibility', '--disable-features=Translate', '--no-first-run'],
});
const browser = ctx;
const page = ctx.pages()[0] || await ctx.newPage();
// NEVER send a key unless our Edge is the front window (the first test read his mail window, 2026-12-01).
// On GitHub's machines (CI set) Edge is the only window: no check, and above all no key taps
// (the check's Alt tap opened Edge's menu and NVDA read the menu 450 times, run 1, 2026-12-01).
function front() {
  if (process.env.CI) return true;
  const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, 'nvda_front.ps1'), '-Marker', PROFILE], { encoding: 'utf8', timeout: 30000 });
  return (r.stdout || '').includes('FRONT') && !(r.stdout || '').includes('NOTFRONT');
}
await nvda.start();
const sleep = ms => new Promise(r => setTimeout(r, ms));
let n = 0;
try {
  for (const url of todo) {
    if (Date.now() - t0 > ROUND_MS) break;
    const started = Date.now();
    let status = null, err = null;
    try {
      const resp = await page.goto(url, { waitUntil: 'load', timeout: 45000 });
      status = resp ? resp.status() : null;
    } catch (e) { err = String(e.message || e).slice(0, 200); }
    await sleep(2500);
    // [2027-01-01] The host's own "One moment, please..." screen, shown now and then to a visitor it does not know: wait for
    // it to pass, as a person does (up to 45 s), so NVDA reads the page behind it (jgrls.org, five pages on 12/31 and 1/1).
    let waited = 0;
    while (!err && waited < 30 && await page.evaluate(() => /^(one moment, please|just a moment)/i.test(document.title) || /request is being verified/i.test(document.body ? document.body.innerText.slice(0, 400) : '')).catch(() => true)) { waited++; await sleep(1500); }
    if (waited) { await page.waitForLoadState('load').catch(() => {}); await sleep(2500); }
    // NVDA_INJECT_CSS: try a style fix on the live page during the run, before deploying it (nothing is saved anywhere)
    if (process.env.NVDA_INJECT_CSS) await page.addStyleTag({ content: process.env.NVDA_INJECT_CSS }).catch(() => {});
    await page.bringToFront();
    if (!front()) { console.log('STOPPED: Edge is not the front window, no keys sent'); break; }
    await sleep(500);
    await nvda.press('Escape');
    await sleep(300);
    await nvda.press('Control+Home');
    await sleep(400);
    await nvda.clearSpokenPhraseLog();
    const items = [];
    let same = 0, last = null;
    let lostFront = false;
    // NVDA_MODE=tab: move with the Tab key only (never Enter or Space, so nothing is ever submitted) and keep what
    // NVDA says on each control: proves every field announces its label the way a screen reader user fills a form.
    const TAB = process.env.NVDA_MODE === 'tab';
    // NVDA_DEBUG=1 (2026-12-03): for each key, the element that has focus and exactly what NVDA said, so a control
    // missing from the log can be told apart from a control NVDA never reached.
    const DEBUG = !!process.env.NVDA_DEBUG;
    const steps = [];
    let seen = 0;
    for (let i = 0; i < MAX_ITEMS; i++) {
      if (i && i % 40 === 0 && !front()) { lostFront = true; err = (err || '') + ' lost front window'; break; }
      if (TAB) await nvda.press('Tab'); else await nvda.next();
      const p = (await nvda.lastSpokenPhrase()) || '';
      items.push(p);
      if (DEBUG) {
        await sleep(1500);   // let NVDA finish speaking before anything is read or pressed
        const lg = await nvda.spokenPhraseLog();
        const focus = await page.evaluate(() => {
          const a = document.activeElement;
          if (!a || a === document.body) return 'body';
          const name = a.getAttribute('aria-label') || (a.labels && a.labels[0] && a.labels[0].textContent) || a.textContent || '';
          return a.tagName.toLowerCase() + (a.id ? '#' + a.id : '') + (a.type ? '[' + a.type + ']' : '') + ' ' + name.trim().replace(/\s+/g, ' ').slice(0, 60);
        }).catch(() => '?');
        const said = lg.slice(seen);
        // then ask NVDA what has focus (NVDA+Tab: reads only, presses nothing on the page)
        await nvda.perform(nvda.keyboardCommands.reportCurrentFocus).catch(() => {});
        await sleep(1500);
        const lg2 = await nvda.spokenPhraseLog();
        const item = await nvda.itemText().catch((e) => 'ERR ' + String(e.message || e).slice(0, 80));   // NVDA's own current object, not speech
        steps.push({ focus, said, report: lg2.slice(lg.length), item });
        seen = lg2.length;
      }
      if (p === last) { same++; if (same >= 3) break; } else same = 0;
      if (TAB && i > 5 && p === items[0]) break; // focus came back round to the start
      last = p;
      if (Date.now() - t0 > ROUND_MS + 60000) { err = (err || '') + ' round time cut'; break; }
    }
    const log = await nvda.spokenPhraseLog();
    const menuish = log.slice(0, 15).filter(s => / \d+ of \d+$/.test(s) && /New tab|New window|Favorites|Downloads/.test(s)).length;
    if (menuish >= 3) err = (err || '') + ' READ THE BROWSER MENU, not the page';
    const title = await page.title().catch(() => '');
    fs.appendFileSync(outFile, JSON.stringify({
      url, status, err, title, items: items.length, capped: items.length >= MAX_ITEMS,
      secs: Math.round((Date.now() - started) / 1000), ...(waited ? { waited } : {}), spoken: log, ...(DEBUG ? { steps } : {}),
    }) + '\n');
    n++;
    if (lostFront) { console.log('STOPPED: lost the front window mid-page'); break; }
    console.log(`${String(n).padStart(3)} ${Math.round((Date.now() - started) / 1000)}s ${items.length} items ${url}`);
  }
} finally {
  await nvda.stop().catch(() => {});
  await browser.close().catch(() => {});
}
const left = urls.length - done.size - n;
console.log(`round: ${n} pages, ${left} left`);
