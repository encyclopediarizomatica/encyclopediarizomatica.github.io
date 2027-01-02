/* tests/scenarios/11-by-hand.js — the main paths, pressed as a person does.
 *
 * Every other scenario in the suite works the page from inside: it calls
 * `selectNode`, `applyEdit`, `flipSwitch` and asks the model what came of
 * it. That is quick and exact, and it says nothing about whether the
 * button is there, whether a press reaches it through whatever lies on
 * top, or whether the key a person presses is the one the code listens
 * for. These do it the other way round (the third review's item 12):
 * Playwright's locators, clicks, the wheel, a drag and the keyboard, on
 * the paths a reader and the owner take most — and the page is asked only
 * what a person would see, or, where the screen cannot say it, the one
 * value that shows it.
 *
 * Their names start "hands-on", so `--only=hands-on` runs all of them.
 *
 * Run by tests/regression.js, inside its main(), which is why the names
 * here are free: see SCENARIO_FILES there. */
  const entry = id => page.locator(`#nodeLayer .node[data-id="${id}"]`).first();
  /* Waits for what a person would wait for, and says whether it came:
     a check reads false rather than the scenario throwing on a timeout. */
  const until = (fn, arg, ms = 3000) => page.waitForFunction(fn, arg, {timeout: ms}).then(() => true, () => false);
  const opened = sel => until(s => { const el = document.querySelector(s); return !!el && el.classList.contains('open'); }, sel);
  const shut = sel => until(s => { const el = document.querySelector(s); return !!el && !el.classList.contains('open'); }, sel);
  const asReader = async () => {
    await page.locator('#readerToggle').click();
    return until(() => document.body.classList.contains('read-only'));
  };
  /* An entry is brought into the middle of the view first, as a person
     scrolls to what they mean to press: where the fixture happens to
     leave it is no promise that nothing else is drawn over it. */
  const inView = id => page.evaluate(id => { flyToNode(id, {instant: true}); return new Promise(r => setTimeout(r, 400)); }, id);
  const view = () => page.evaluate(() => ({x: vx, y: vy, s: vs}));
  const middle = async () => {
    const b = await page.locator('#canvas').boundingBox();
    return {x: b.x + b.width / 2, y: b.y + b.height / 2};
  };
  /* A place on the paper with nothing drawn on it, near the middle of
     the view: the first point of a widening ring where the press would
     land on the chart's own ground and nothing on it. (Not a view far off
     the chart: the view is held to the field, so a pan out there goes
     nowhere.) */
  const emptyPaper = () => page.evaluate(() => {
    const box = document.getElementById('canvas').getBoundingClientRect();
    const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
    const bare = (x, y) => {
      const el = document.elementFromPoint(x, y);
      return !!el && (el.id === 'canvas' || !!el.closest('#fieldLayer'));
    };
    for(let r = 0; r < Math.min(box.width, box.height) / 2 - 60; r += 24){
      for(let a = 0; a < 16; a++){
        const x = cx + r * Math.cos(a * Math.PI / 8), y = cy + r * Math.sin(a * Math.PI / 8);
        if([[0, 0], [-40, -40], [40, 40], [160, 100], [-40, 40], [40, -40]].every(([dx, dy]) => bare(x + dx, y + dy))) return {x, y};
      }
    }
    return {x: box.left + 40, y: box.bottom - 40};
  });

  await scenario("hands-on: a reader clicks an entry, its card opens, and its ✕ shuts it", async () => {
    check('hands-on: the reader\'s view is one press of the top bar away', await asReader());
    await inView('n4');
    await entry('n4').click();
    const open = await opened('#detail');
    const title = (await page.locator('#detailTitle').textContent() || '').trim();
    check('hands-on: a click on an entry opens its card with its words', open && title.includes('asdasd'), `open ${open}, title ${JSON.stringify(title)}`);
    await page.locator('#detailClose').click();
    check('hands-on: the card\'s ✕ shuts it', await shut('#detail'));
  });

  await scenario("hands-on: Escape walks back, the card first and then the pick", async () => {
    await asReader();
    await inView('n4');
    await entry('n4').click();
    await opened('#detail');
    await page.keyboard.press('Escape');
    const shutOnce = await shut('#detail');
    const picked = await page.evaluate(() => selectedId);
    check('hands-on: Escape shuts the card and lets go of the entry', shutOnce && !picked, `shut ${shutOnce}, picked ${picked}`);
  });

  await scenario("hands-on: / goes to the search, typing finds, a click on a result opens it", async () => {
    await asReader();
    await page.locator('body').click({position: {x: 5, y: 400}}).catch(() => {});
    await page.keyboard.press('Slash');
    const focused = await page.evaluate(() => document.activeElement && document.activeElement.id);
    check('hands-on: / puts the cursor in the search', focused === 'searchInput', String(focused));
    await page.keyboard.type('Рвивт');
    const shown = await until(() => document.getElementById('searchResults').classList.contains('show'));
    const rows = await page.locator('#searchResults .row').count();
    check('hands-on: what is typed is found, as a list under the box', shown && rows >= 1, `shown ${shown}, rows ${rows}`);
    await page.locator('#searchResults .row').first().click();
    const went = await until(() => selectedId === 'n26');
    check('hands-on: a result clicked picks its entry and opens its card', went && await opened('#detail'));
  });

  await scenario("hands-on: the wheel zooms in about the pointer, and out again", async () => {
    await asReader();
    const m = await middle();
    await page.mouse.move(m.x + 120, m.y + 60);
    const before = await view();
    await page.mouse.wheel(0, -400);
    await until(s => vs > s * 1.05, before.s);
    const near = await view();
    /* The point under the pointer stays under it: the world point there
       before and after differs by less than a pixel's worth. */
    const r = await page.evaluate(({p, a, b}) => {
      const box = document.getElementById('canvas').getBoundingClientRect();
      const wx = v => (p.x - box.left - v.x) / v.s, wy = v => (p.y - box.top - v.y) / v.s;
      return Math.hypot(wx(a) - wx(b), wy(a) - wy(b)) * b.s;
    }, {p: {x: m.x + 120, y: m.y + 60}, a: before, b: near});
    check('hands-on: the wheel rolled away zooms in', near.s > before.s * 1.05, JSON.stringify({before, near}));
    check('hands-on: …about the point under the pointer', r < 2, `drifted ${r.toFixed(2)} px`);
    await page.mouse.wheel(0, 800);
    await until(s => vs < s, near.s);
    check('hands-on: rolled toward, it zooms out', (await view()).s < near.s);
  });

  await scenario("hands-on: a reader drags the paper and the view follows the hand", async () => {
    await asReader();
    const p = await emptyPaper();
    const before = await view();
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x + 60, p.y + 20, {steps: 4});
    await page.mouse.move(p.x + 150, p.y + 90, {steps: 6});
    await page.mouse.up();
    const after = await view();
    const dx = after.x - before.x, dy = after.y - before.y;
    check('hands-on: a drag on the paper carries the view as far as the hand went', Math.abs(dx - 150) < 4 && Math.abs(dy - 90) < 4, JSON.stringify({dx, dy}));
    check('hands-on: …and picks nothing', !(await page.evaluate(() => selectedId)));
  });

  await scenario("hands-on: the drawers open from their tabs and one Escape shuts them all", async () => {
    await asReader();
    await page.locator('#tagsTab').click();
    const tags = await opened('#tagsPanel');
    await page.locator('#refsTab').click();
    const refs = await opened('#refsPanel');
    check('hands-on: a tab opens its drawer, and a second leaves the first open', tags && refs && await page.evaluate(() => tagsPanel.classList.contains('open')));
    await page.keyboard.press('Escape');
    check('hands-on: Escape shuts every open drawer', await shut('#tagsPanel') && await shut('#refsPanel'));
  });

  await scenario("hands-on: the side menu opens from its key and shuts by its veil, its ✕ and Escape", async () => {
    const shown = () => until(() => !document.getElementById('sideDrawer').hidden);
    const gone = () => until(() => document.getElementById('sideDrawer').hidden);
    await page.locator('#menuToggle').click();
    check('hands-on: the side menu opens from the key at the right of the top bar', await shown() &&
          await page.locator('#langToggle').isVisible() && await page.locator('#aboutToggle').isVisible() && await page.locator('#skinToggle').isVisible());
    await page.mouse.click(20, 400);
    check('hands-on: a press on its veil shuts it', await gone());
    await page.locator('#menuToggle').click(); await shown();
    await page.locator('#drawerClose').click();
    check('hands-on: its ✕ shuts it', await gone());
    await page.locator('#menuToggle').click(); await shown();
    await page.keyboard.press('Escape');
    check('hands-on: Escape shuts it', await gone());
  });

  await scenario("hands-on: About opens from the side menu and shuts by its ✕ and by the shade", async () => {
    await page.locator('#menuToggle').click();
    await page.locator('#aboutToggle').click();
    check('hands-on: About opens', await opened('#aboutOverlay'));
    await page.locator('#aboutClose').click();
    check('hands-on: its ✕ shuts it', await shut('#aboutOverlay'));
    await page.locator('#menuToggle').click();
    await page.locator('#aboutToggle').click();
    await opened('#aboutOverlay');
    await page.locator('#aboutOverlay').click({position: {x: 6, y: 6}});
    check('hands-on: a press on the shade around it shuts it', await shut('#aboutOverlay'));
    await page.locator('#menuToggle').click();
    await page.locator('#aboutToggle').click();
    await opened('#aboutOverlay');
    await page.keyboard.press('Escape');
    check('hands-on: Escape shuts it', await shut('#aboutOverlay'));
  });

  await scenario("hands-on: the text version opens from its button, an entry in it opens on the chart", async () => {
    await asReader();
    await page.locator('#menuToggle').click();
    await page.locator('#aboutToggle').click();
    await page.locator('#textViewToggle').click();
    check('hands-on: the text version opens', await opened('#textViewOverlay'));
    const link = page.locator('#textViewBody a[href="#entry=n4"]').first();
    const has = await link.count();
    check('hands-on: an entry is in it as a link', has > 0);
    if(has){
      await link.click();
      check('hands-on: the link picks the entry on the chart', await until(() => selectedId === 'n4'));
    }
    if(await page.evaluate(() => textViewOverlay.classList.contains('open'))){
      await page.locator('#textViewClose').click();
    }
    check('hands-on: …and the text version is out of the way', await shut('#textViewOverlay'));
  });

  await scenario("hands-on: the top bar's theme and overview buttons turn on and off again", async () => {
    const theme = () => page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    const first = await theme();
    await page.locator('#menuToggle').click();
    await page.locator('#themeToggle').click();
    const second = await theme();
    await page.locator('#themeToggle').click();
    await page.keyboard.press('Escape');
    check('hands-on: one press of the theme button changes the page\'s look, a second brings it back', first !== second && await theme() === first, `${first} → ${second}`);
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    check('hands-on: …and the page is painted, not transparent', !/rgba\(0, 0, 0, 0\)|transparent/.test(bg), bg);
    const lit = () => page.locator('#minimapToggle').evaluate(b => b.classList.contains('active') || b.getAttribute('aria-pressed') === 'true');
    const was = await lit();
    await page.locator('#minimapToggle').click();
    const now = await lit();
    await page.locator('#minimapToggle').click();
    check('hands-on: the overview button lights and goes out as it is pressed', now !== was && await lit() === was, `${was} → ${now}`);
  });

  await scenario("hands-on: a link to an entry opens the page on that entry", async () => {
    const url = page.url().split('#')[0] + '#entry=n26';
    await page.goto(url, {waitUntil: 'load'});
    await page.waitForFunction(() => typeof rebuildChart === 'function' && document.querySelector('#nodeLayer .node'));
    const went = await until(() => selectedId === 'n26');
    check('hands-on: an address with #entry= opens with that entry picked', went && await opened('#detail'));
    const onScreen = await entry('n26').boundingBox();
    const vp = page.viewportSize();
    check('hands-on: …and in view', !!onScreen && onScreen.x > 0 && onScreen.y > 0 && onScreen.x < vp.width && onScreen.y < vp.height, JSON.stringify(onScreen));
    await page.goto(url.split('#')[0], {waitUntil: 'load'});
  });

  await scenario("hands-on: the owner adds an entry from the + button, put down where they press", async () => {
    const count = () => page.evaluate(() => workingNodes.length);
    const before = await count();
    const p = await emptyPaper();
    await page.locator('#addFabBtn').click();
    const style = page.locator('#addFabStyles .node-style-btn').first();
    check('hands-on: the + button offers the kinds of entry', await style.isVisible());
    await style.click();
    await page.mouse.move(p.x + 30, p.y + 20, {steps: 3});
    await page.mouse.click(p.x + 40, p.y + 30);
    const added = await until(n => workingNodes.length === n + 1, before);
    check('hands-on: a kind picked and a press on the paper adds one entry', added, `${before} → ${await count()}`);
    const at = await page.evaluate(({x, y}) => {
      const id = idOf(workingNodes[workingNodes.length - 1]);
      const g = document.querySelector(`#nodeLayer .node[data-id="${CSS.escape(id)}"]`);
      if(!g) return null;
      const b = g.getBoundingClientRect();
      return {inside: x >= b.left - 40 && x <= b.right + 40 && y >= b.top - 40 && y <= b.bottom + 40, b: [b.left, b.top, b.width, b.height]};
    }, {x: p.x + 40, y: p.y + 30});
    check('hands-on: …where the press was', !!at && at.inside, JSON.stringify(at));
  });

  await scenario("hands-on: a double click writes in an entry, and a click away keeps what was written", async () => {
    await inView('n4');
    await entry('n4').dblclick();
    const editing = await until(() => !!nodeEditorTarget);
    check('hands-on: a double click on an entry opens it for writing', editing);
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('Written by hand');
    await page.keyboard.press('Escape');
    const label = await page.evaluate(() => labelOf(workingNodes.find(e => idOf(e) === 'n4')));
    check('hands-on: what is typed is the entry\'s words once the field is left', label === 'Written by hand', JSON.stringify(label));
    /* Each word is drawn as a piece of its own, so the drawing's text is
       read without the spaces between them. */
    const drawn = (await entry('n4').locator('text').allTextContents()).join('').replace(/\s+/g, '');
    check('hands-on: …and drawn on the chart', drawn.includes('Writtenbyhand'), drawn.slice(0, 60));
  });

  await scenario("hands-on: Ctrl+Z takes an edit back and Ctrl+Shift+Z puts it again", async () => {
    const label = () => page.evaluate(() => labelOf(workingNodes.find(e => idOf(e) === 'n4')));
    const first = await label();
    await inView('n4');
    await entry('n4').dblclick();
    await until(() => !!nodeEditorTarget);
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('Changed');
    await page.keyboard.press('Escape');
    await until(() => !nodeEditorTarget);
    await page.locator('body').click({position: {x: 5, y: 400}}).catch(() => {});
    await page.keyboard.press('ControlOrMeta+KeyZ');
    const back = await until(w => labelOf(workingNodes.find(e => idOf(e) === 'n4')) === w, first);
    check('hands-on: Ctrl+Z takes the edit back', back, JSON.stringify(await label()));
    await page.keyboard.press('ControlOrMeta+Shift+KeyZ');
    check('hands-on: Ctrl+Shift+Z puts it again', await until(() => labelOf(workingNodes.find(e => idOf(e) === 'n4')) === 'Changed'));
    await page.keyboard.press('ControlOrMeta+KeyZ');
    await page.keyboard.press('ControlOrMeta+KeyY');
    check('hands-on: Ctrl+Y puts it again too', await until(() => labelOf(workingNodes.find(e => idOf(e) === 'n4')) === 'Changed'));
  });

  await scenario("hands-on: Delete takes away the picked entry and Ctrl+Z brings it back", async () => {
    await inView('n12');
    await entry('n12').click();
    await until(() => selectedId === 'n12');
    await page.keyboard.press('Delete');
    const gone = await until(() => !workingNodes.some(e => idOf(e) === 'n12'));
    check('hands-on: Delete takes the picked entry off the chart', gone && await entry('n12').count() === 0);
    await page.keyboard.press('ControlOrMeta+KeyZ');
    check('hands-on: Ctrl+Z brings it back, drawn', await until(() => !!document.querySelector('#nodeLayer .node[data-id="n12"]')));
  });

  await scenario("hands-on: a reader's Delete takes nothing away", async () => {
    await asReader();
    await inView('n12');
    await entry('n12').click();
    await until(() => selectedId === 'n12');
    await page.keyboard.press('Delete');
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(200);
    check('hands-on: Delete and Backspace leave a reader\'s chart as it was', await entry('n12').count() === 1 && await page.evaluate(() => workingNodes.some(e => idOf(e) === 'n12')));
  });

  await scenario("hands-on: the arrow keys move the picked entry, Shift further, Alt along its lines", async () => {
    const pos = () => page.evaluate(() => optsOf(workingNodes.find(e => idOf(e) === 'n4')).pos.slice());
    await inView('n4');
    await entry('n4').click();
    await until(() => selectedId === 'n4');
    const a = await pos();
    await page.keyboard.press('ArrowRight');
    const b = await pos();
    await page.keyboard.press('Shift+ArrowDown');
    const c = await pos();
    check('hands-on: → moves the picked entry right, and only right', b[0] > a[0] && b[1] === a[1], JSON.stringify([a, b]));
    check('hands-on: Shift+↓ moves it down, further than one step', c[1] > b[1] && c[1] - b[1] > b[0] - a[0] && c[0] === b[0], JSON.stringify([b, c]));
    await page.keyboard.press('Alt+ArrowUp');
    const went = await until(() => selectedId && selectedId !== 'n4');
    const to = await page.evaluate(() => selectedId);
    check('hands-on: Alt+↑ walks to the entry it comes from', went && to === 'n3', String(to));
  });

  await scenario("hands-on: an entry carried by the mouse is put down where it is let go", async () => {
    const pos = () => page.evaluate(() => optsOf(workingNodes.find(e => idOf(e) === 'n12')).pos.slice());
    await inView('n12');
    const a = await pos();
    const box = await entry('n12').boundingBox();
    const s = (await view()).s;
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 40, y + 10, {steps: 4});
    await page.mouse.move(x + 120, y + 80, {steps: 8});
    await page.mouse.up();
    await page.waitForTimeout(150);
    const b = await pos();
    const dx = (b[0] - a[0]) * s, dy = (b[1] - a[1]) * s;
    /* The grid may round where it lands, so within a cell of the hand. */
    check('hands-on: a drag carries the entry as far as the hand went', Math.abs(dx - 120) < 30 && Math.abs(dy - 80) < 30, JSON.stringify({dx, dy, s}));
    await page.keyboard.press('ControlOrMeta+KeyZ');
    check('hands-on: …and Ctrl+Z puts it back', await until(p => { const q = optsOf(workingNodes.find(e => idOf(e) === 'n12')).pos; return q[0] === p[0] && q[1] === p[1]; }, a));
  });

  await scenario("hands-on: Ctrl+C and Ctrl+V copy the picked entry", async () => {
    const count = () => page.evaluate(() => workingNodes.length);
    await inView('n12');
    await entry('n12').click();
    await until(() => selectedId === 'n12');
    const before = await count();
    await page.keyboard.press('ControlOrMeta+KeyC');
    await page.keyboard.press('ControlOrMeta+KeyV');
    const added = await until(n => workingNodes.length === n + 1, before);
    const copy = await page.evaluate(() => labelOf(workingNodes[workingNodes.length - 1]));
    check('hands-on: Ctrl+C, Ctrl+V adds a copy with the same words', added && copy === 'sdafsdf', `${before} → ${await count()}, ${JSON.stringify(copy)}`);
  });

  await scenario("hands-on: the File menu opens from the side menu and Escape shuts it", async () => {
    await page.locator('#menuToggle').click();
    await page.locator('#fileToggle').click();
    const open = await until(() => [...document.querySelectorAll('.open')].some(el => /file/i.test(el.id) && el.id !== 'fileToggle'));
    check('hands-on: the File button opens its menu', open);
    await page.keyboard.press('Escape');
    check('hands-on: Escape shuts it', await until(() => ![...document.querySelectorAll('.open')].some(el => /file/i.test(el.id) && el.id !== 'fileToggle')));
  });

  await scenario("hands-on: Ctrl+S keeps the holder's chart, and the page opens on it again", async () => {
    await inView('n4');
    await entry('n4').dblclick();
    await until(() => !!nodeEditorTarget);
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('Kept by Ctrl+S');
    await page.keyboard.press('Escape');
    await until(() => !nodeEditorTarget);
    const dirty = await page.evaluate(() => isDirty());
    await page.keyboard.press('ControlOrMeta+KeyS');
    const kept = await until(() => !isDirty());
    check('hands-on: Ctrl+S saves what was changed', dirty && kept, `dirty ${dirty}, kept ${kept}`);
    await page.reload({waitUntil: 'load'});
    await page.waitForFunction(() => typeof rebuildChart === 'function' && document.querySelector('#nodeLayer .node'));
    const label = await page.evaluate(() => labelOf(workingNodes.find(e => idOf(e) === 'n4')));
    check('hands-on: …and the page opens on it again', label === 'Kept by Ctrl+S', JSON.stringify(label));
  });


  await scenario("hands-on: the pencil's own bar, an overview sized by its corner, a menu that leaves as it came, lists of the page's own", async () => {
    const canvasTop = () => page.evaluate(() => svg.getBoundingClientRect().top);
    const topBefore = await canvasTop();
    await page.locator('#inkPen').click();
    const out = await page.evaluate(() => { const b = document.getElementById('inkBar'); return b.classList.contains('open') && getComputedStyle(b).animationName; });
    const opened = await until(() => { const b = document.getElementById('inkBar').getBoundingClientRect(), t = document.getElementById('toolRow').getBoundingClientRect();
      return b.height > 0 && Math.abs(b.height - t.height / 2) < 1.5 && b.top >= t.bottom - 1; });
    check('hands-on: the pencil in the hand brings out a bar of its own under the toolbar, half its height', out === 'inkbar-in' && opened, String(out));
    const topOpen = await canvasTop();
    check('hands-on: the pencil\'s bar lies over the chart, so coming out it moves nothing under it', Math.abs(topOpen - topBefore) < 0.5, `${topBefore} → ${topOpen}`);
    const tabsClear = await until(() => document.getElementById('sideTabs').getBoundingClientRect().top >= document.getElementById('inkBar').getBoundingClientRect().bottom + 4);
    check('hands-on: …and the side tabs step down clear of it', tabsClear, 'covered');
    await page.locator('#inkBar .inkbar-weight-drop').click();
    const listed = await page.locator('.tb-drop.weights .tb-drop-item').count();
    await page.locator('.tb-drop .tb-drop-item[data-value="5"]').click();
    await page.locator('#inkBar .inkbar-style-drop').click();
    await page.locator('.tb-drop .tb-drop-item[data-value="spray"]').click();
    const r = await page.evaluate(() => svg.getBoundingClientRect().toJSON());
    await page.mouse.move(r.x + r.width * 0.4, r.y + r.height * 0.4); await page.mouse.down();
    await page.mouse.move(r.x + r.width * 0.5, r.y + r.height * 0.45, {steps: 6}); await page.mouse.up();
    const w = await page.evaluate(() => { const s = inkStrokes(); const last = s[s.length - 1]; return last && {w: last.w, s: last.s, drawn: !!document.querySelector('#inkLayer .ink-spray')}; });
    check('hands-on: the bar\'s lists offer the border\'s weights and the pencil\'s styles, and it writes as picked', listed === 6 && w && w.w === 5 && w.s === 'spray' && w.drawn, `${listed} widths, ${JSON.stringify(w)}`);
    await page.locator('#inkBar .inkbar-style-drop').click();
    await page.locator('.tb-drop .tb-drop-item[data-value="pencil"]').click();
    await page.evaluate(() => setPenColour('#1f9d55'));
    await page.locator('#inkBar .inkbar-keep').click();
    await page.evaluate(() => setPenColour(null));
    await page.locator('#inkBar .inkbar-kept[data-colour="#1f9d55"]').click();
    const kept = await page.evaluate(() => ({c: inkColour, saved: savedInkColours()}));
    await page.locator('#inkBar .inkbar-kept[data-colour="#1f9d55"]').click({button: 'right'});
    const let_go = await page.evaluate(() => savedInkColours().length === 0 && !document.querySelector('#inkBar .inkbar-kept'));
    check('hands-on: a colour is kept on the bar as a square, pressed to write in it, right-pressed to let it go',
      kept.c === '#1f9d55' && kept.saved.join() === '#1f9d55' && let_go, JSON.stringify(kept));
    await page.evaluate(() => setPenColour(null));
    await page.locator('#inkPen').click();
    const barLeaving = await page.evaluate(() => { const b = document.getElementById('inkBar'); return b.classList.contains('leaving') && getComputedStyle(b).display !== 'none'; });
    const down = await until(() => inkTool === null && getComputedStyle(document.getElementById('inkBar')).display === 'none');
    check('hands-on: …put down, the pencil\'s bar goes as it came', barLeaving && down, `leaving ${barLeaving}, down ${down}`);
    await page.evaluate(() => openTbDrop(document.getElementById('areaTool'), [{value: 'a', html: 'A'}, {value: 'b', html: 'B'}], 'a', () => {}));
    await page.locator('.tb-drop .tb-drop-item[data-value="b"]').click();
    const lifting = await page.evaluate(() => { const d = document.querySelector('.tb-drop'); return d.hidden && getComputedStyle(d).display !== 'none' && getComputedStyle(d).animationName; });
    check('hands-on: a top bar\'s list is seen folding up as it goes', lifting === 'menu-lift', String(lifting));

    await page.locator('#minimapToggle').click();
    const before = await page.locator('#minimapPanel').boundingBox();
    const grip = await page.locator('#minimapSize').boundingBox();
    await page.mouse.move(grip.x + 8, grip.y + 8); await page.mouse.down();
    await page.mouse.move(grip.x + 108, grip.y - 20, {steps: 6}); await page.mouse.up();
    const after = await page.locator('#minimapPanel').boundingBox();
    check('hands-on: the overview is sized by its corner', after.width > before.width + 90, `${before.width} → ${after.width}`);
    await page.locator('#minimapToggle').click();
    await page.locator('#minimapToggle').click();
    const again = await page.locator('#minimapPanel').boundingBox();
    check('hands-on: …and shown again, it is its own size in its corner', Math.abs(again.width - before.width) < 1 && Math.abs(again.x - before.x) < 1, `${before.width} → ${after.width} → ${again.width}`);

    await page.locator('#studioToggle').click();
    await until(() => !document.getElementById('studioPanel').hidden);
    await page.locator('#studioClose').click();
    const going = await page.evaluate(() => { const p = document.getElementById('studioPanel'); return p.hidden && getComputedStyle(p).display !== 'none' && getComputedStyle(p).animationName; });
    check('hands-on: the studio goes as it came, seen sinking before it is gone', going === 'window-sink' && await until(() => getComputedStyle(document.getElementById('studioPanel')).display === 'none'), String(going));

    await page.locator('#menuToggle').click();
    await page.locator('#fileToggle').click();
    await until(() => document.getElementById('filePopover').classList.contains('open'));
    const clear = await page.evaluate(() => {
      const p = document.getElementById('filePopover').getBoundingClientRect();
      return [...document.querySelectorAll('.side-tab-handle')].every(t => { const r = t.getBoundingClientRect(); return r.right <= p.left || r.bottom <= p.top || r.top >= p.bottom; });
    });
    check('hands-on: Import and Export open clear of the drawers\' tabs', clear);
    await page.locator('#fileClose').click();
    const leaving = await page.evaluate(() => document.getElementById('filePopover').classList.contains('leaving'));
    check('hands-on: …and fade as they go, then are gone', leaving && await until(() => !document.getElementById('filePopover').matches('.open, .leaving')));

    await page.evaluate(() => { const s = document.createElement('select'); s.id = 'probeSelect'; s.innerHTML = '<option value="a">A</option><option value="b">B</option>'; document.getElementById('studioPanel').before(s); });
    const dressed = await until(() => { const s = document.getElementById('probeSelect'); return s.classList.contains('tb-native') && s.nextElementSibling.classList.contains('select-face'); });
    check('hands-on: a list the editor puts up opens as the page\'s own, not the browser\'s', dressed);
    const ringWeight = await page.evaluate(() => {
      const cell = document.createElement('button'); cell.className = 'file-cell cloud-item';
      const ring = cloudRing('cloud-ring'); cell.appendChild(ring); document.body.appendChild(cell);
      const w = getComputedStyle(ring.querySelector('.track')).strokeWidth; cell.remove(); return w;
    });
    check('hands-on: a drive\'s loading ring keeps its own weight inside a button, as MEGA\'s does', ringWeight === '3px', ringWeight);
  });

  await scenario("hands-on: with the pencil, the right button rubs out and the middle one carries the view", async () => {
    await page.locator('#inkPen').click();
    const r = await page.evaluate(() => svg.getBoundingClientRect().toJSON());
    const x0 = r.x + r.width * 0.3, y0 = r.y + r.height * 0.6;
    await page.mouse.move(x0, y0); await page.mouse.down();
    await page.mouse.move(x0 + 120, y0, {steps: 8}); await page.mouse.up();
    const drawn = await page.evaluate(() => inkStrokes().length);
    await page.mouse.move(x0 + 60, y0 - 30); await page.mouse.down({button: 'right'});
    const lent = await page.evaluate(() => document.body.classList.contains('ink-eraser') && !document.body.classList.contains('ink-pen'));
    await page.mouse.move(x0 + 60, y0 + 30, {steps: 8}); await page.mouse.up({button: 'right'});
    const after = await page.evaluate(() => ({left: inkStrokes().length, tool: inkTool, pen: document.body.classList.contains('ink-pen'),
      eraser: document.body.classList.contains('ink-eraser'), menu: !!document.querySelector('.touch-menu:not([hidden])')}));
    check('hands-on: held, the right button is the eraser, shown as the pointer, and rubs the stroke out', drawn === 1 && lent && after.left === 0, JSON.stringify({drawn, lent, after}));
    check('hands-on: …let go, the pencil is back in the hand, with no menu opened', after.tool === 'pen' && after.pen && !after.eraser && !after.menu, JSON.stringify(after));
    // A browser's mouse gesture may keep the release from the page: the next move without the button ends it.
    await page.mouse.move(x0, y0 + 60); await page.mouse.down();
    await page.mouse.move(x0 + 120, y0 + 60, {steps: 8}); await page.mouse.up();
    await page.mouse.move(x0 + 60, y0 + 30); await page.mouse.down({button: 'right'});
    await page.mouse.move(x0 + 60, y0 + 90, {steps: 8});
    const lost = await page.evaluate(([x, y]) => {
      svg.dispatchEvent(new PointerEvent('pointermove', {pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 0,
        clientX: x, clientY: y, bubbles: true, cancelable: true}));
      return {left: inkStrokes().length, pen: document.body.classList.contains('ink-pen'), eraser: document.body.classList.contains('ink-eraser')};
    }, [x0 + 200, y0 + 90]);
    await page.mouse.up({button: 'right'});
    await page.mouse.move(x0 + 200, y0 - 60); await page.mouse.down({button: 'right'}); await page.mouse.up({button: 'right'});
    const kept = await page.evaluate(() => inkStrokes().length);
    check('hands-on: …a release the page never heard still puts the pencil back, and what was rubbed out stays out',
          lost.left === 0 && lost.pen && !lost.eraser && kept === 0, JSON.stringify({lost, kept}));
    const was = await page.evaluate(() => [vx, vy]);
    await page.mouse.move(x0, y0); await page.mouse.down({button: 'middle'});
    await page.mouse.move(x0 + 80, y0 + 40, {steps: 6}); await page.mouse.up({button: 'middle'});
    const now = await page.evaluate(() => ({v: [vx, vy], left: inkStrokes().length, tool: inkTool}));
    check('hands-on: the middle button carries the view and writes nothing', Math.abs(now.v[0] - was[0] - 80) < 2 && Math.abs(now.v[1] - was[1] - 40) < 2 && now.left === 0 && now.tool === 'pen',
          JSON.stringify({was, now}));
    const cursor = await page.evaluate(() => getComputedStyle(svg).cursor);
    check('hands-on: the pointer is the pencil itself', /^url\(/.test(cursor) && / 4 20,/.test(cursor), cursor.slice(-40));
    await page.keyboard.press('Escape');
  });
  await scenario("hands-on: a merge's dots swell under the mouse, and a split carried keeps its ports in sight", async () => {
    const at = await page.evaluate(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      applyEdit(() => {
        workingNodes = [['bA', 'A', null, null, null, null, {pos: [0, 0]}], ['bB', 'B', null, null, null, null, {pos: [200, 0]}],
                        ['bC', 'C', null, null, null, null, {pos: [400, 0]}],
                        ['bM', 'M', ['bA', 'bB', 'bC'], null, null, null, {merge: true, pos: [60, 220]}],
                        ['sP', 'P', null, null, null, null, {pos: [700, 0]}], ['sS', '', 'sP', null, null, 'split', {pos: [700, 150]}],
                        ['sC', 'Q', 'sS', null, null, null, {pos: [700, 300]}]];
        refill(EDGE_STYLES, []);
      });
      rebuildChart(); await wait(200);
      zoomToPatch(-60, -40, 820, 380); await wait(300);
      const mid = q => { const r = document.querySelector(q).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
      return {joint: mid('#edgeLayer .amalgam-joint'), junction: mid('#edgeLayer .amalgam-junction'), split: mid('.node-split .bio-ring')};
    });
    const grown = q => page.evaluate(q => [...document.querySelectorAll(q)].map(c => c.getBoundingClientRect().width), q);
    const joint0 = await grown('#edgeLayer .amalgam-joint');
    await page.mouse.move(at.joint[0], at.joint[1]); await page.waitForTimeout(200);
    const joint1 = await grown('#edgeLayer .amalgam-joint');
    await page.mouse.move(at.junction[0], at.junction[1]); await page.waitForTimeout(200);
    const junction = await page.evaluate(() => ({bead: document.querySelector('#edgeLayer .amalgam-junction').classList.contains('bead-hover'),
      ground: [...document.querySelectorAll('#edgeLayer .amalgam-bead-ground.bead-hover')].length, joints: document.querySelectorAll('#edgeLayer .amalgam-joint.bead-hover').length}));
    await page.mouse.move(at.junction[0] + 200, at.junction[1] + 120); await page.waitForTimeout(200);
    const left = await page.evaluate(() => document.querySelectorAll('#edgeLayer .bead-hover').length);
    check('hands-on: the bead under the mouse swells, and that one alone',
          joint1.filter((w, i) => w > joint0[i] * 1.4).length === 1, JSON.stringify({joint0, joint1}));
    check('hands-on: …the junction too, with the paper under it, and none stays swollen once the mouse has gone',
          junction.bead && junction.ground === 1 && junction.joints === 0 && left === 0, JSON.stringify({junction, left}));
    await page.mouse.move(at.split[0], at.split[1]); await page.waitForTimeout(150);
    await page.mouse.down();
    await page.mouse.move(at.split[0], at.split[1] + 20, {steps: 6}); await page.waitForTimeout(250);
    const held = await page.evaluate(() => {
      const g = document.querySelector('.node-split');
      const dot = g.querySelector('.bio-ring').getBoundingClientRect();
      const bands = [...g.querySelectorAll('.split-port .node-handle-band')].map(b => b.getBoundingClientRect());
      return {dragging: g.classList.contains('dragging'), n: bands.length,
              clear: bands.every(b => b.right < dot.left + 0.5 || b.left > dot.right - 0.5 || b.bottom < dot.top + 0.5 || b.top > dot.bottom - 0.5),
              shown: [...g.querySelectorAll('.split-port .node-handle-band')].every(b => +getComputedStyle(b).opacity > 0)};
    });
    await page.mouse.up();
    check('hands-on: a split in the hand keeps its four ports in sight, clear of its swollen dot',
          held.dragging && held.n === 4 && held.clear && held.shown, JSON.stringify(held));
  });
  await scenario("hands-on: the selection frame's own bar, an outline clicked out corner by corner, and a chart that answers nothing while the frame is in the hand", async () => {
    await page.evaluate(async () => {
      applyEdit(() => {
        workingNodes = [['oA', 'A', null, null, null, null, {pos: [0, 0]}], ['oB', 'B', null, null, null, null, {pos: [300, 0]}],
                        ['oC', 'C', 'oA', null, null, null, {pos: [0, 260]}]];
        refill(EDGE_STYLES, []);
      });
      rebuildChart(); deselect();
      await new Promise(r => setTimeout(r, 150));
      zoomToPatch(-150, -120, 600, 500);
      await new Promise(r => setTimeout(r, 300));
    });
    const toS = (x, y) => page.evaluate(([x, y]) => { const b = svg.getBoundingClientRect(); return {x: b.left + x * vs + vx, y: b.top + y * vs + vy}; }, [x, y]);
    const mid = q => page.evaluate(q => { const r = document.querySelector(q).getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2}; }, q);
    await page.click('#areaTool');
    await page.waitForTimeout(350);
    const bar = await page.evaluate(() => {
      const b = document.getElementById('inkBar');
      return {open: b.classList.contains('open') && b.dataset.tool === 'area',
              words: [...b.querySelectorAll('.area-mode')].map(x => x.textContent),
              shapes: [...b.querySelectorAll('.area-shape')].map(x => x.dataset.shape),
              floating: !!document.getElementById('areaModes')};
    });
    check('hands-on: the selection frame opens its own bar under the toolbar, with Pick, Add and Subtract and a box or an outline',
          bar.open && bar.words.join() === 'Pick,Add,Subtract' && bar.shapes.join() === 'rect,poly' && !bar.floating, JSON.stringify(bar));
    const poly = await mid('#inkBar .area-shape[data-shape="poly"]');
    await page.mouse.click(poly.x, poly.y);
    // A triangle round A and B, clicked out, closed on its first corner.
    const corners = [await toS(-200, -60), await toS(450, -60), await toS(180, 120)];
    for(const c of corners){ await page.mouse.click(c.x, c.y); await page.waitForTimeout(400); }
    const drawing = await page.evaluate(() => !!(selArea && selArea.drawing) && !!document.querySelector('.sel-area-frame.drawing'));
    await page.mouse.click(corners[0].x, corners[0].y);
    await page.waitForTimeout(150);
    const closed = await page.evaluate(() => ({poly: selArea && selArea.poly && selArea.poly.length, drawing: selArea && selArea.drawing,
                                               picked: [...multiSelection].sort().join(',')}));
    check('hands-on: an outline is clicked out corner by corner and closed on its first, and takes what it touches',
          drawing && closed.poly === 3 && !closed.drawing && closed.picked === 'oA,oB', JSON.stringify({drawing, closed}));
    // The third corner pulled down over C; then a side's middle pulled out is a fourth.
    const third = await toS(180, 120), to = await toS(-20, 330);
    await page.mouse.move(third.x, third.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, {steps: 5}); await page.mouse.up();
    const grew = await page.evaluate(() => [...multiSelection].sort().join(','));
    const m = await mid('.sel-area-mid[data-area="m0"]'), out = await toS(120, -160);
    await page.mouse.move(m.x, m.y); await page.mouse.down(); await page.mouse.move(out.x, out.y, {steps: 5}); await page.mouse.up();
    const four = await page.evaluate(() => selArea.poly.length);
    await page.waitForTimeout(600);
    const v = await mid('.sel-area-corner[data-area="v1"]');
    await page.mouse.dblclick(v.x, v.y);
    const three = await page.evaluate(() => selArea.poly.length);
    check('hands-on: an outline\'s corner is carried, a side\'s middle pulled out is a new corner, and a corner double-clicked goes',
          grew === 'oA,oB,oC' && four === 4 && three === 3, JSON.stringify({grew, four, three}));
    // Nothing on the chart answers: no focus, no menu, no bar.
    const a = await toS(40, 20);
    await page.mouse.move(a.x, a.y); await page.waitForTimeout(250);
    const hover = await page.evaluate(() => ({bar: !styleBar.hidden, free: freeMenu.classList.contains('open')}));
    await page.keyboard.press('Escape'); await page.waitForTimeout(100);
    await page.click('#areaTool'); await page.waitForTimeout(200);
    await page.mouse.click(a.x, a.y); await page.waitForTimeout(150);
    await page.mouse.dblclick(a.x, a.y); await page.waitForTimeout(250);
    await page.mouse.click(a.x, a.y, {button: 'right'}); await page.waitForTimeout(250);
    const quiet = await page.evaluate(() => ({focus: selectedId, editing: !!document.querySelector('.node-editor-field, .node-editor:not([hidden])'),
      bar: !styleBar.hidden, free: freeMenu.classList.contains('open'), edge: edgePopover.classList.contains('open')}));
    check('hands-on: while the frame is in the hand an entry takes no focus and opens no bar or menu, hovered, clicked, double-clicked or right-clicked',
          !hover.bar && !hover.free && quiet.focus !== 'oA' && !quiet.editing && !quiet.bar && !quiet.free && !quiet.edge, JSON.stringify({hover, quiet}));
    await page.keyboard.press('Escape'); await page.waitForTimeout(350);
    const put = await page.evaluate(() => ({tool: areaToolOn, bar: document.getElementById('inkBar').classList.contains('open')}));
    check('hands-on: …and put down, it takes its bar with it', !put.tool && !put.bar, JSON.stringify(put));
  });
