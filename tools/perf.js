#!/usr/bin/env node
/*
 * What the page does for each gesture and each edit on a big chart, held to
 * a budget (tests/perf.json) the way tests/weight.json holds what a reader
 * downloads.
 *
 * A chart of PERF_ENTRIES entries (lineages that merge, tags, notes, lines of
 * several looks) is opened in Chromium, and each scenario below is played
 * one step at a time, waiting for the frame the step asked for. For each
 * step it counts:
 *
 *   calls      every call of a function of the page, from V8's own counts
 *              (precise coverage): how much of the chart the program walks
 *   changes    what it changed in the document (nodes added or removed,
 *              attributes written), from a MutationObserver
 *   styled     the elements the browser gave a style again (its trace)
 *   ms         the time, which is reported and never held: a machine's
 *              speed is not the program's
 *
 * The first three do not depend on the machine, so they are held: more
 * than BUDGET_SLACK over the record is a failure, and so is less, until the
 * record says so — what came off stays off.
 *
 *     node tools/perf.js            run, compare with tests/perf.json
 *     node tools/perf.js --record   write what it measured as the record
 *     node tools/perf.js --only=carry  some of it
 *     node tools/perf.js --only=carry --why   and the functions called most in it, and what it changed
 */
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const {chromium} = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const RECORD = path.join(ROOT, 'tests', 'perf.json');
const PORT = Number(process.env.PERF_PORT || 8861);
const ENTRIES = Number(process.env.PERF_ENTRIES || 400);
/* Calls and changes wander a little with the browser's own timers; styling
   more, with the frames an opening drawer's transition happens to take. */
const BUDGET_SLACK = {calls: 0.05, changes: 0.05, styled: 0.15};
const args = process.argv.slice(2);
const only = (args.find(a => a.startsWith('--only=')) || '').slice(7);
const recording = args.includes('--record');
const why = args.includes('--why');

/* Lineages of ten side by side; every eighth entry merges its lineage and the
   next; tags, second lines, colours, borders, and lines of several looks. */
function chartOf(n){
  const nodes = [], styles = [];
  const COLS = Math.ceil(n / 10);
  const BORDERS = [null, 'dashed', 'double', 'wavy'];
  for(let i = 0; i < n; i++){
    const col = Math.floor(i / 10), row = i % 10;
    const id = 'e' + i;
    const rec = {id, label: `Entry ${i}` + (i % 3 === 0 ? '\nA second line, longer' : ''),
                 pos: [col * 240 - COLS * 120, row * 130 - 650], tags: ['tag ' + (i % 12)]};
    if(row > 0) rec.parent = 'e' + (i - 1);
    if(row > 1 && i % 8 === 0 && col + 1 < COLS){ rec.parent = ['e' + (i - 1), 'e' + (i + 9)]; rec.merge = true; }
    if(i % 5 === 0) rec.colors = ['#c22'];
    if(BORDERS[i % 4]) rec.border = BORDERS[i % 4];
    if(i % 7 === 0) rec.note = 'A note on entry ' + i;
    nodes.push(rec);
    if(row > 0 && i % 6 === 0) styles.push({from: 'e' + (i - 1), to: id, routing: 'orthogonal', dash: 'solid', arrow: true, note: 'note ' + i});
    if(row > 0 && i % 6 === 3) styles.push({from: 'e' + (i - 1), to: id, routing: 'curve', dash: 'double', arrow: true});
  }
  return {format: 4, nodes, edgeStyles: styles, settings: {}};
}

function pageWith(chart){
  const html = fs.readFileSync(path.join(ROOT, 'dist', 'rizomatica.html'), 'utf8');
  const text = JSON.stringify(chart).replace(/</g, '\\u003c');
  return html.replace(/(<script type="application\/json" id="chart-data">\n)[\s\S]*?(\n<\/script>)/, (_, a, b) => a + text + b);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  if(!fs.existsSync(path.join(ROOT, 'dist', 'rizomatica.html'))){ console.error('Build first: python3 build.py'); process.exit(2); }
  const srv = http.createServer((q, r) => {
    const rel = decodeURIComponent(q.url.split('?')[0]).replace(/^\/+/, '');
    if(rel === '' || rel === 'rizomatica.html'){ r.setHeader('content-type', 'text/html; charset=utf-8'); return r.end(srv.page); }
    fs.readFile(path.join(ROOT, 'dist', rel), (e, b) => { if(e){ r.statusCode = 404; return r.end(); } r.end(b); });
  });
  srv.page = pageWith(chartOf(ENTRIES));
  await new Promise(r => srv.listen(PORT, r));
  const PINNED = '/opt/pw-browsers/chromium';
  const browser = await chromium.launch(process.env.CI || !fs.existsSync(PINNED) ? {} : {executablePath: PINNED});
  const ctx = await browser.newContext({viewport: {width: 1400, height: 900}});
  await ctx.route('https://fonts.googleapis.com/**', r => r.fulfill({status: 200, contentType: 'text/css', body: ''}));
  await ctx.route('https://fonts.gstatic.com/**', r => r.fulfill({status: 200, contentType: 'text/css', body: ''}));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  const cdp = await ctx.newCDPSession(page);

  await page.addInitScript(() => {
    window.__changes = 0;
    window.__changed = new Map();
    const what = m => {
      const t = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      const layer = t && t.closest('[id]');
      return (m.type === 'attributes' ? '@' + m.attributeName : m.type) + ' on ' + (t ? t.tagName.toLowerCase() : '?') +
        (t && t.classList && t.classList[0] ? '.' + t.classList[0] : '') + (layer ? ' in #' + layer.id : '');
    };
    new MutationObserver(list => {
      for(const m of list){
        const n = m.type === 'childList' ? m.addedNodes.length + m.removedNodes.length : 1;
        window.__changes += n;
        const k = what(m);
        window.__changed.set(k, (window.__changed.get(k) || 0) + n);
      }
    }).observe(document, {subtree: true, childList: true, attributes: true, characterData: true});
  });
  await page.goto(`http://127.0.0.1:${PORT}/rizomatica.html`, {waitUntil: 'load'});
  await page.waitForFunction(() => typeof rebuildChart === 'function' && document.querySelector('#nodeLayer .node'));
  await sleep(1000);
  /* The lines' fade is restyled once a frame while it runs, so how many
     frames a step spans would be counted; without it the count is the page's. */
  await page.addStyleTag({content: '.edge{transition:none !important;}'});
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.startPreciseCoverage', {callCount: true, detailed: false});

  const frame = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  // Where an entry is on screen, from the view's own numbers.
  const at = id => page.evaluate(id => {
    const n = nodes.get(id), o = svg.getBoundingClientRect();
    return {x: o.left + vx + (n.x + n.w / 2) * vs, y: o.top + vy + (n.y + n.h / 2) * vs};
  }, id);
  let byName = null;
  const calls = async () => {
    const {result} = await cdp.send('Profiler.takePreciseCoverage');
    let k = 0;
    byName = new Map();
    for(const s of result) if(/rizomatica\.html/.test(s.url)){
      // An arrow function is told by the named function it is written in.
      const named = s.functions.filter(f => f.functionName).map(f => f.ranges[0]);
      const names = s.functions.filter(f => f.functionName).map(f => f.functionName);
      for(const f of s.functions){
        const c = f.ranges[0].count;
        k += c;
        if(!c || !why) continue;
        let name = f.functionName;
        if(!name){
          const r = f.ranges[0];
          let best = -1;
          named.forEach((q, i) => { if(q.startOffset <= r.startOffset && q.endOffset >= r.endOffset && (best < 0 || q.endOffset - q.startOffset < named[best].endOffset - named[best].startOffset)) best = i; });
          name = best < 0 ? '(top level)' : '… in ' + names[best];
        }
        byName.set(name, (byName.get(name) || 0) + c);
      }
    }
    return k;
  };
  async function styledDuring(fn){
    const chunks = [];
    const got = new Promise(res => cdp.once('Tracing.tracingComplete', res));
    const collect = d => chunks.push(...d.value);
    cdp.on('Tracing.dataCollected', collect);
    await cdp.send('Tracing.start', {categories: 'devtools.timeline', transferMode: 'ReportEvents'});
    await fn();
    await cdp.send('Tracing.end');
    await got;
    cdp.off('Tracing.dataCollected', collect);
    let k = 0;
    for(const e of chunks) if(e.name === 'UpdateLayoutTree' && e.args && e.args.elementCount) k += e.args.elementCount;
    return k;
  }
  /* One scenario: set up, then `steps` steps, each followed by its frame;
     counted per step. */
  async function measure(name, setup, step, steps, after){
    if(only && !name.includes(only)) return null;
    // Near enough that entries are drawn as themselves, not the far view's patches.
    await page.evaluate(() => {
      deselect();
      const xs = [...nodes.values()].map(n => n.x);
      centreViewOn(Math.min(...xs) + 1200, 0, 0.55);
    });
    await frame();
    const s = setup ? await setup() : null;
    await frame(); await sleep(150);
    /* What a step sets going later (the lines' fade, silenceEdgeFade; a
       drawer's transition) is waited for in every step but a carry's, which
       redraws every frame, so it falls in the same step on every machine. */
    const quiet = async () => { await page.waitForFunction(() => !edgeFadeFrame); await sleep(300); await frame(); };
    const settle = !name.startsWith('carry');
    await quiet();
    await calls();
    const c0 = await page.evaluate(() => { window.__changed.clear(); return window.__changes; });
    let ms = 0;
    const styled = await styledDuring(async () => {
      for(let k = 0; k < steps; k++){
        const t0 = Date.now();
        await step(k, s);
        await frame();
        if(settle) await quiet();
        ms += Date.now() - t0;
      }
    });
    const row = {name, calls: Math.round(await calls() / steps),
                 changes: Math.round((await page.evaluate(() => window.__changes) - c0) / steps),
                 styled: Math.round(styled / steps), ms: Math.round(ms / steps)};
    if(why){
      row.most = [...byName].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([f, c]) => [f, Math.round(c / steps)]);
      row.changed = (await page.evaluate(() => [...window.__changed])).sort((a, b) => b[1] - a[1]).slice(0, 12)
        .map(([f, c]) => [f, Math.round(c / steps)]);
    }
    if(after) await after(s);
    await frame(); await sleep(150);
    return row;
  }

  const carry = (count) => ({
    setup: async () => {
      const ids = await page.evaluate(count => {
        const pick = [...nodes.values()].filter(n => n.x !== undefined).sort((a, b) => a.x - b.x || a.y - b.y).slice(0, count).map(n => n.id);
        if(pick.length > 1) setSelection(pick, pick[0]); else selectNode(pick[0]);
        return pick;
      }, count);
      const p = await at(ids[0]);
      await page.mouse.move(p.x, p.y);
      await page.mouse.down();
      return p;
    },
    step: (k, p) => page.mouse.move(p.x + 3 * (k + 1), p.y + 2 * (k + 1)),
    after: () => page.mouse.up()
  });

  const rows = [];
  const push = r => { if(r) rows.push(r); };
  push(await measure('pan the view', async () => {
    // A point of open paper: nothing there but the chart's own ground.
    const o = await page.evaluate(() => {
      const r = svg.getBoundingClientRect();
      for(let y = r.top + r.height * 0.3; y < r.bottom - 20; y += 17) for(let x = r.left + r.width * 0.3; x < r.right - 20; x += 23){
        const e = document.elementFromPoint(x, y);
        if(e && (e === svg || e.closest('.field-page, #fieldLayer')) && !e.closest('.node, [data-from]')) return {x, y};
      }
      return null;
    });
    await page.mouse.move(o.x, o.y); await page.mouse.down(); return o;
  }, (k, o) => page.mouse.move(o.x + 4 * (k + 1), o.y - 3 * (k + 1)), 20, () => page.mouse.up()));
  push(await measure('zoom with the wheel', async () => {
    const o = await page.evaluate(() => { const r = svg.getBoundingClientRect(); return {x: r.left + r.width / 2, y: r.top + r.height / 2}; });
    await page.mouse.move(o.x, o.y);
  }, k => page.mouse.wheel(0, k % 2 ? 60 : -60), 10));
  for(const count of [1, 20, 100]){
    const c = carry(count);
    push(await measure(`carry ${count} with a mouse`, c.setup, c.step, 20, c.after));
  }
  push(await measure('drop 20 carried', async () => {
    const c = carry(20); const p = await c.setup();
    for(let k = 1; k <= 5; k++){ await page.mouse.move(p.x + 6 * k, p.y + 4 * k); await frame(); }
  }, () => page.mouse.up(), 1));
  push(await measure('pick one entry', null, k => page.evaluate(k => selectNode(idOf(workingNodes[50 + k])), k), 5));
  push(await measure('add one to 100 picked', async () => {
    await page.evaluate(() => { const ids = [...nodes.keys()].slice(0, 100); setSelection(ids, ids[0]); });
  }, k => page.evaluate(k => toggleInSelection(idOf(workingNodes[200 + k])), k), 5));
  push(await measure('recolour an entry', null, k => page.evaluate(k => {
    applyEdit(() => { const it = workingNodes[57]; ownOpts(it).colors = [k % 2 ? '#2a6' : '#26a']; });
  }, k), 5));
  push(await measure('undo an edit', async () => {
    await page.evaluate(() => { for(let k = 0; k < 5; k++) applyEdit(() => { const it = workingNodes[58]; ownOpts(it).colors = [k % 2 ? '#2a6' : '#26a']; }); });
  }, async () => { await page.evaluate(() => { undoLastEdit(); if(historyFrame) drawHistoryStep(); }); }, 5));
  push(await measure('rebuild the whole chart', null, () => page.evaluate(() => rebuildChart()), 3));

  await browser.close(); srv.close();
  if(errors.length){ console.error('The page threw:\n  ' + errors.join('\n  ')); process.exit(1); }

  const record = fs.existsSync(RECORD) ? JSON.parse(fs.readFileSync(RECORD, 'utf8')) : {entries: ENTRIES, scenarios: {}};
  const w = Math.max(...rows.map(r => r.name.length));
  console.log(`${ENTRIES} entries, per step:`);
  console.log(`  ${'scenario'.padEnd(w)}  ${'calls'.padStart(8)} ${'changes'.padStart(8)} ${'styled'.padStart(8)} ${'ms'.padStart(6)}`);
  const off = [];
  for(const r of rows){
    const was = record.scenarios[r.name];
    const mark = k => {
      if(!was || was[k] == null) return '';
      const d = r[k] - was[k], lim = Math.max(2, was[k] * BUDGET_SLACK[k]);
      if(d > lim){ off.push(`${r.name}: ${k} ${r[k]}, the record is ${was[k]}`); return ' ▲'; }
      if(-d > lim){ off.push(`${r.name}: ${k} ${r[k]}, below the record ${was[k]}: record it (--record)`); return ' ▼'; }
      return '';
    };
    console.log(`  ${r.name.padEnd(w)}  ${(r.calls + mark('calls')).padStart(8)} ${(r.changes + mark('changes')).padStart(8)} ` +
                `${(r.styled + mark('styled')).padStart(8)} ${String(r.ms).padStart(6)}`);
    if(r.most) r.most.forEach(([f, c]) => console.log(`      ${String(c).padStart(9)}  ${f}`));
    if(r.changed) r.changed.forEach(([f, c]) => console.log(`      ${String(c).padStart(9)}  ${f}`));
  }
  if(recording){
    rows.forEach(r => { record.scenarios[r.name] = {calls: r.calls, changes: r.changes, styled: r.styled, ms: r.ms}; });
    record.entries = ENTRIES;
    fs.writeFileSync(RECORD, JSON.stringify(record, null, 2) + '\n');
    console.log(`Recorded in ${path.relative(ROOT, RECORD)}.`);
    return;
  }
  if(off.length){ console.error('\nOff the record:\n  ' + off.join('\n  ')); process.exit(1); }
  console.log('\nAll within the record.');
})().catch(e => { console.error(e); process.exit(1); });
