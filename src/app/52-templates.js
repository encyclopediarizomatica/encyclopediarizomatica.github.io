/* =========================================================================
   ENTRIES OF THE OWNER'S OWN MAKING, AND PORTS FIXED BY HAND
   Save as template (right click or held finger on one entry) keeps its look
   under a name; ports fixed by hand are its own, where connectors meet it. */
const portsMenu = document.createElement('div');
portsMenu.className = 'bg-menu ports-menu';
portsMenu.id = 'portsMenu';
portsMenu.hidden = true;
portsMenu.setAttribute('role', 'dialog');
portsMenu.setAttribute('aria-label', 'Ports');
function setPorts(id, ports){
  applyEdit(()=>{
    const w = workingEntry(id);
    if(!w) return;
    const opts = entryOpts(w.entry);
    const clean = cleanPorts(ports);
    if(clean) opts.ports = clean; else delete opts.ports;
    putEntry(w.index, w.entry, opts);
  });
}
function buildPortsMenu(id){
  const w = workingEntry(id);
  const now = (w && cleanPorts(optsOf(w.entry) && optsOf(w.entry).ports)) || null;
  portsMenu.textContent = '';
  const head = document.createElement('div');
  head.className = 'bg-menu-head';
  head.textContent = 'Ports';
  portsMenu.appendChild(head);
  const fields = {};
  [['top', 'Top'], ['right', 'Right'], ['bottom', 'Bottom'], ['left', 'Left']].forEach(([k, label])=>{
    const r = document.createElement('div');
    r.className = 'bg-menu-row';
    const l = document.createElement('span');
    l.className = 'bg-menu-label';
    l.textContent = label;
    r.appendChild(l);
    const box = document.createElement('input');
    box.type = 'number'; box.min = '0'; box.max = String(PORTS_MAX); box.step = '1';
    box.className = 'ports-count'; box.dataset.side = k;
    box.value = now ? String(now[k] || 0) : '';
    box.placeholder = 'any';
    fields[k] = box;
    box.addEventListener('change', ()=>{
      /* The first count given fixes the rest at none: a side left empty
         has no ports once any side has some. */
      const next = {};
      PORT_SIDES.forEach(s=>{ next[s] = +fields[s].value || 0; });
      setPorts(id, next);
      buildPortsMenu(id);
    });
    box.addEventListener('keydown', ev=>{ if(ev.key === 'Enter') box.blur(); ev.stopPropagation(); });
    r.appendChild(box);
    portsMenu.appendChild(r);
  });
  const any = document.createElement('button');
  any.type = 'button'; any.className = 'ports-any';
  any.textContent = 'Anywhere';
  any.title = 'Connectors meet it anywhere along its sides again';
  any.disabled = !now;
  any.addEventListener('click', ev=>{ ev.stopPropagation(); setPorts(id, null); buildPortsMenu(id); });
  portsMenu.appendChild(any);
}
/* Only on an entry that has them: ports are made with it in the maker. */
function openPortsMenu(x, y, id){
  const pn = nodes.get(id);
  if(readOnlyView || !switchable(pn) || !pn.ports) return;
  buildPortsMenu(id);
  portsMenu.hidden = false;
  const host = document.querySelector('.app > .main').getBoundingClientRect();
  const w = portsMenu.offsetWidth, h = portsMenu.offsetHeight;
  let left = x - host.left + 2, top = y - host.top + 2;
  if(left + w > host.width - 4) left = x - host.left - w - 2;
  if(top + h > host.height - 4) top = y - host.top - h - 2;
  portsMenu.style.left = Math.max(4, left) + 'px';
  portsMenu.style.top = Math.max(4, top) + 'px';
}
function closePortsMenu(){ portsMenu.hidden = true; }
portsMenu.addEventListener('mousedown', ev=> ev.stopPropagation());
portsMenu.addEventListener('click', ev=> ev.stopPropagation());
document.addEventListener('pointerdown', ev=>{
  if(portsMenu.hidden || portsMenu.contains(ev.target)) return;
  closePortsMenu();
}, true);
document.addEventListener('keydown', ev=>{ if(ev.key === 'Escape' && !portsMenu.hidden) closePortsMenu(); });
(document.querySelector('.app > .main') || document.body).appendChild(portsMenu);

/* ---- Templates ---- */
function nodeTemplates(){ return cleanNodeTemplates(SETTINGS.nodeTemplates); }
function saveAsTemplate(id){
  const w = workingEntry(id);
  const n = nodes.get(id);
  if(!w || !n || readOnlyView) return;
  const look = templateLookOf(entryOpts(w.entry));
  /* The size it is drawn at, so the copies come out as big as this one. */
  if(!look.size) look.size = [Math.round(n.w), Math.round(n.h)];
  const list = nodeTemplates();
  const taken = new Set(list.map(t=> t.id));
  let k = list.length + 1;
  while(taken.has('tpl' + k)) k++;
  /* Named Custom and the number it was made as, until it is given a name in the "..." card. */
  const name = 'Custom ' + k;
  applyEdit(()=>{ SETTINGS.nodeTemplates = list.concat([{id: 'tpl' + k, name, opts: look}]); });
  flashStatus(`Saved as a template: “${name}” — it is under ... in the + menu`);
}
function renameTemplate(tid, name){
  const list = nodeTemplates().map(t=> t.id === tid ? Object.assign({}, t, {name: name.slice(0, 80)}) : t);
  applyEdit(()=>{ SETTINGS.nodeTemplates = list; });
  syncTemplatePicks();
}
function dropTemplate(tid){
  const list = nodeTemplates().filter(t=> t.id !== tid);
  applyEdit(()=>{ if(list.length) SETTINGS.nodeTemplates = list; else delete SETTINGS.nodeTemplates; });
  syncTemplatePicks();
}
function addFromTemplate(t, at){
  if(readOnlyView) return null;
  const id = newEntryId(new Set(workingNodes.map(it=> idOf(it))));
  const spot = at || emptySpotNearCentre(undefined);
  applyEdit(()=> workingNodes.push(newEntry({id, label: ''}, Object.assign(JSON.parse(JSON.stringify(t.opts || {})), {pos: [spot.x, spot.y]}))));
  selectNode(id);
  openNodeEditor(id);
  return id;
}
/* A template drawn by the chart's own drawing into its own <svg>, at `fit`'s
   size and its own proportion; nobody can point at it. */
let entryPreviewSeq = 0;
function entryPreviewSvg(opts, fit){
  const id = 'tpl-preview-' + (++entryPreviewSeq);
  const look = JSON.parse(JSON.stringify(opts || {}));
  /* With no size of its own a template would be tiny, so it is shown at the
     maker's 120 by 48. */
  const draw = ()=>{
    const n = entryModelOf([id, '', undefined, undefined, undefined, undefined, Object.assign(look, {pos: [0, 0]})]);
    n.x = 0; n.y = 0;
    let got = null;
    try { got = renderNodes({preview: n}); } catch(e){ got = null; }
    return {n, got};
  };
  let made = null;
  if(!Array.isArray(look.size)){
    if(look.figure){
      made = draw();
      const w = made.n.w, h = made.n.h;
      if(w > 0 && h > 0){ const k = Math.min(120 / w, 60 / h); look.size = [round2(w * k), round2(h * k)]; made = null; }
    } else look.size = [120, 48];
  }
  const {n, got} = made || draw();
  const out = el('svg', {class: 'entry-preview', 'aria-hidden': 'true', preserveAspectRatio: 'xMidYMid meet'});
  const pad = 6;
  out.setAttribute('viewBox', `${-pad} ${-pad} ${(n.w || 40) + pad*2} ${(n.h || 30) + pad*2}`);
  if(fit){ out.setAttribute('width', fit.w); out.setAttribute('height', fit.h); }
  if(got){
    const defs = el('defs', {}, out);
    got.defs.forEach(d=> defs.appendChild(d));
    got.pieces.forEach(p=> out.appendChild(p));
    /* Framed on what was drawn, not on the box, so a figure is centred. */
    const probe = el('svg', {width: 1, height: 1, style: 'position:absolute;left:-9999px;top:0;visibility:hidden'});
    probe.appendChild(out);
    document.body.appendChild(probe);
    let box = null;
    try { box = out.getBBox(); } catch(e){ box = null; }
    probe.remove();
    if(box && box.width > 0 && box.height > 0){
      out.setAttribute('viewBox', [box.x - pad, box.y - pad, box.width + pad*2, box.height + pad*2].map(round2).join(' '));
    }
  }
  return out;
}

/* ---- The maker
   Custom... opens a window to make an entry of one's own, laid out like
   Windows' private character editor: the entry on top as it will be drawn, its
   settings below. */
const makerOverlay = document.createElement('div');
makerOverlay.className = 'about-overlay maker-overlay';
makerOverlay.id = 'makerOverlay';
const makerSheet = document.createElement('div');
makerSheet.className = 'about-card maker-sheet';
makerOverlay.appendChild(makerSheet);
makerOverlay.addEventListener('click', ev=>{ if(ev.target === makerOverlay) closeMaker(); });
makerOverlay.addEventListener('mousedown', ev=> ev.stopPropagation());
{
  const home = document.getElementById('aboutOverlay');
  (home ? home.parentNode : document.body).appendChild(makerOverlay);
  leavesAsWindows(makerOverlay);
}
document.addEventListener('keydown', ev=>{
  if(ev.key === 'Escape' && makerOverlay.classList.contains('open')){ ev.stopPropagation(); closeMaker(); }
}, true);
const MAKER_SIZE = [120, 48];
const MAKER_COLOURS_MAX = 4;
let makerDraft = null;
/* `seed`, with no template, is a look to start the new one from: the
   Default preset's, from its card. */
function openMaker(tid, seed){
  if(readOnlyView) return;
  const t = tid ? nodeTemplates().find(x=> x.id === tid) : null;
  const look = JSON.parse(JSON.stringify(t ? (t.opts || {}) : (seed || {})));
  /* No size unless one is asked for (the Size switch below): such an
     entry starts as small as Default does and grows with its words. */
  makerDraft = {id: t ? t.id : null, name: t ? t.name : '', opts: look};
  buildMaker();
  makerOverlay.classList.add('open');
  const name = makerSheet.querySelector('.maker-name');
  if(name && !t) name.focus();
}
function closeMaker(){
  closeBarDrop();
  makerOverlay.classList.remove('open');
  makerDraft = null;
}
function makerSet(k, v){
  if(!makerDraft) return;
  if(v === undefined || v === null) delete makerDraft.opts[k]; else makerDraft.opts[k] = v;
  syncMakerPreview();
}
function syncMakerPreview(){
  const stage = makerSheet.querySelector('.maker-stage');
  if(!stage || !makerDraft) return;
  stage.textContent = '';
  stage.appendChild(entryPreviewSvg(makerDraft.opts));
}
function saveMaker(){
  const d = makerDraft;
  if(!d) return;
  const look = templateLookOf(d.opts);
  const list = nodeTemplates();
  let id = d.id, name = d.name.trim();
  if(id && list.some(t=> t.id === id)){
    applyEdit(()=>{ SETTINGS.nodeTemplates = list.map(t=> t.id === id ? {id, name: (name || t.name).slice(0, 80), opts: look} : t); });
  } else {
    const taken = new Set(list.map(t=> t.id));
    let k = list.length + 1;
    while(taken.has('tpl' + k)) k++;
    id = 'tpl' + k;
    if(!name) name = 'Custom ' + k;
    applyEdit(()=>{ SETTINGS.nodeTemplates = list.concat([{id, name: name.slice(0, 80), opts: look}]); });
    setAddKindShown('tpl:' + id, true);
  }
  closeMaker();
  syncTemplatePicks();
  if(typeof specialsOverlay !== 'undefined' && specialsOverlay.classList.contains('open')) buildSpecialsMenu();
  flashStatus(`Saved: “${name || 'Custom'}” — it is among the special entries and in the + menu`);
}
function buildMaker(){
  const d = makerDraft;
  makerSheet.textContent = '';
  const head = document.createElement('div');
  head.className = 'detail-head';
  head.style.borderBottom = '1px solid var(--line)';
  const h = document.createElement('h2');
  h.className = 'head-type';
  h.textContent = d.id ? 'Edit a custom entry' : 'Make a custom entry';
  const x = document.createElement('button');
  x.className = 'detail-close';
  x.setAttribute('aria-label', 'Close');
  x.textContent = '✕';
  x.addEventListener('click', ()=> closeMaker());
  const paste = pasteLookButton(()=>{
    const look = copiedLook();
    if(!look) return;
    Object.assign(d.opts, look);
    buildMaker();
  });
  head.append(h, paste, x);
  const stage = document.createElement('div');
  stage.className = 'maker-stage';
  const body = document.createElement('div');
  body.className = 'maker-fields';
  makerSheet.append(head, stage, body);
  const row = label=>{
    const r = document.createElement('div');
    r.className = 'bg-menu-row maker-row';
    const l = document.createElement('span');
    l.className = 'bg-menu-label';
    l.textContent = label;
    r.appendChild(l);
    body.appendChild(r);
    return r;
  };
  // Its name, under its button.
  const nr = row('Name');
  const name = document.createElement('input');
  name.type = 'text'; name.className = 'maker-name'; name.maxLength = 80;
  name.value = d.name; name.placeholder = 'Custom';
  name.setAttribute('translate', 'no');
  name.addEventListener('input', ()=>{ d.name = name.value; });
  name.addEventListener('keydown', ev=>{ ev.stopPropagation(); if(ev.key === 'Enter') saveMaker(); });
  nr.appendChild(name);
  /* Its figure, a box or a flowchart one, picked by picture. */
  const fr = row('Figure');
  const grid = document.createElement('div');
  grid.className = 'maker-figures';
  const fig = d.opts.figure;
  const curFig = typeof fig === 'string' && isBuiltinFigure(fig) ? fig : '';
  const curD = fig && typeof fig === 'object' ? fig.d : null;
  /* …and after them the chart's own shapes, the ones My shapes in the
     figure card offers. */
  const mine = figureTemplatesOffered().map(t=> ({
    value: Object.assign({name: t.name, d: t.d}, t.ar ? {ar: t.ar} : {}), label: t.name, icon: t, mine: true,
  }));
  [{value: '', label: 'Box'}].concat(figurePicks(), mine).forEach(p=>{
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'maker-figure' + (p.mine ? ' mine' : '');
    if(!p.mine) b.dataset.value = p.value;
    b.title = p.label;
    if(p.mine) b.setAttribute('translate', 'no');
    b.appendChild(figureIcon(p.mine ? p.icon : (p.value || 'process')));
    b.classList.toggle('on', p.mine ? p.value.d === curD : (!curD && p.value === curFig));
    b.addEventListener('click', ev=>{
      ev.stopPropagation();
      grid.querySelectorAll('.maker-figure.on').forEach(x=> x.classList.remove('on'));
      b.classList.add('on');
      makerSet('figure', p.value || undefined);
      /* A figure has no pop-up card: it is no plain box. */
      const pop = makerSheet.querySelector('.maker-pop-switch');
      if(pop) pop.hidden = !!p.value;
      if(p.value && pop){ pop.querySelector('input').checked = false; makerSet('popCard', undefined); }
    });
    grid.appendChild(b);
  });
  fr.appendChild(grid);
  /* Its colours, as an entry's are set: a square for each, pressed to
     change it and emptied to take it out, and a dashed square to add one. */
  const colours = (label, key, blankTitle)=>{
    const r = row(label);
    const strip = document.createElement('div');
    strip.className = 'swatch-strip maker-swatches';
    strip.dataset.key = key;
    r.appendChild(strip);
    const paint = ()=>{
      strip.textContent = '';
      const list = Array.isArray(d.opts[key]) ? d.opts[key].slice() : [];
      list.forEach((c, i)=>{
        const chip = document.createElement('span');
        chip.className = 'swatch-chip swatch-pick';
        chip.style.background = c;
        chip.title = c + '; press to change, empty to remove';
        chip.addEventListener('click', ev=>{
          ev.stopPropagation();
          openHexBox(chip, {value: c, placeholder: c, swatch: c, onCommit: v=>{
            const next = list.slice();
            if(v) next[i] = v.toLowerCase(); else next.splice(i, 1);
            makerSet(key, next.length ? next : undefined);
            paint();
          }});
        });
        strip.appendChild(chip);
      });
      if(list.length < MAKER_COLOURS_MAX){
        const add = document.createElement('span');
        add.className = 'swatch-chip swatch-pick swatch-blank';
        add.title = blankTitle;
        add.addEventListener('click', ev=>{
          ev.stopPropagation();
          const last = list[list.length - 1];
          openHexBox(add, {value: '', placeholder: last || '#ffffff', swatch: last, onCommit: v=>{
            if(v){ makerSet(key, list.concat([v.toLowerCase()])); paint(); }
          }});
        });
        strip.appendChild(add);
      }
    };
    paint();
  };
  colours('Border', 'colors', 'Add a colour to the border');
  colours('Fill', 'bg', 'Add a colour to the fill');
  /* Its outline and corners as the style bar has them; the size has its own
     switch below. */
  const lr = row('Outline');
  const bar = document.createElement('div');
  bar.className = 'style-bar preset-bar maker-bar';
  lr.appendChild(bar);
  /* The border's menu is the bar's own list, dropped over the page
     (openBarDrop), so the sheet's scrolling box does not cut it short. */
  const brow = document.createElement('div');
  brow.className = 'style-bar-group style-bar-drop maker-border';
  const bface = document.createElement('button');
  bface.type = 'button';
  bface.className = 'style-bar-drop-face';
  const showBorder = ()=>{
    const cur = BORDER_STYLES[d.opts.border] ? d.opts.border : 'solid';
    const lit = STYLE_BAR_BORDERS.find(x=> x[0] === cur) || STYLE_BAR_BORDERS[0];
    if(lit[1].startsWith('<svg')) bface.innerHTML = lit[1]; else bface.textContent = lit[1];
    bface.title = 'Border: ' + lit[2];
    return cur;
  };
  bface.addEventListener('click', ev=>{
    ev.stopPropagation();
    openBarDrop(bface, STYLE_BAR_BORDERS, showBorder(), v=>{ makerSet('border', v === 'solid' ? undefined : v); showBorder(); });
  });
  brow.appendChild(bface);
  bar.appendChild(brow);
  showBorder();
  bar.appendChild(weightDrop(()=> d.opts.borderW, v=> makerSet('borderW', v)));
  const crow = document.createElement('div');
  crow.className = 'style-bar-group maker-corners';
  const [cv, cglyph, ctitle] = STYLE_BAR_CORNERS[0];
  const cb = document.createElement('button');
  cb.type = 'button';
  cb.dataset.value = cv;
  cb.innerHTML = cglyph;
  cb.title = ctitle;
  cb.classList.toggle('on', d.opts.square === false);
  cb.addEventListener('click', ev=>{
    ev.stopPropagation();
    const round = d.opts.square !== false;
    makerSet('square', round ? false : undefined);
    cb.classList.toggle('on', round);
  });
  crow.appendChild(cb);
  bar.appendChild(crow);
  lookSwitches(body, d, makerSet, buildMaker, row, MAKER_KEYS);
  foot();
  function foot(){
    const f = document.createElement('div');
    f.className = 'maker-foot';
    const cancel = document.createElement('button');
    cancel.type = 'button'; cancel.className = 'editor-btn maker-cancel'; cancel.textContent = 'Cancel';
    cancel.addEventListener('click', ev=>{ ev.stopPropagation(); closeMaker(); });
    const save = document.createElement('button');
    save.type = 'button'; save.className = 'editor-btn primary maker-save'; save.textContent = 'Save';
    save.addEventListener('click', ev=>{ ev.stopPropagation(); saveMaker(); });
    f.append(cancel, save);
    makerSheet.appendChild(f);
    syncMakerPreview();
  }
}

/* The look's fields beyond the bar — size, card layout, multi-connecting, a
   pop-up card, ports, and each kind's own — for the maker and the kinds'
   preset cards. `keys` says which; `d.opts` is the look, `put` sets a field,
   `again` draws them anew and `row` adds a labelled row. */
const MAKER_KEYS = ['size', 'card', 'cardCrop', 'cardCut', 'mediaType', 'anim', 'multi', 'popCard', 'ports'];
function lookSwitches(body, d, put, again, row, keys){
  const has = k=> keys.includes(k);
  const number = (r, value, min, max, take, cls)=>{
    const box = document.createElement('input');
    box.type = 'number'; box.min = String(min); box.max = String(max); box.step = '1';
    box.className = 'maker-num' + (cls ? ' ' + cls : '');
    box.value = String(value);
    box.addEventListener('input', ()=>{
      const v = Math.round(+box.value);
      if(Number.isFinite(v) && v >= min && v <= max) take(v);
    });
    box.addEventListener('keydown', ev=>{ if(ev.key === 'Enter') box.blur(); ev.stopPropagation(); });
    r.appendChild(box);
    return box;
  };
  /* Off, the entry does what its kind does; on, its fields show. */
  const section = (caption, on, flip)=>{
    const wrap = document.createElement('label');
    wrap.className = 'checkbox-field-row maker-switch';
    const sw = document.createElement('span');
    sw.className = 'toggle-switch';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = !!on;
    const track = document.createElement('span'); track.className = 'toggle-track';
    const thumb = document.createElement('span'); thumb.className = 'toggle-thumb';
    sw.append(box, track, thumb);
    const cap = document.createElement('span');
    cap.className = 'toggle-caption';
    cap.textContent = caption;
    wrap.append(sw, cap);
    body.appendChild(wrap);
    box.addEventListener('change', ()=> flip(box.checked));
    return box;
  };
  /* A row of buttons, one lit; '' is the kind's own. */
  const choice = (label, cls, list, cur, take)=>{
    const r = row(label);
    r.classList.add(cls);
    const c = document.createElement('div');
    c.className = 'style-choice';
    list.forEach(([v, text])=>{
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.value = v;
      b.textContent = text;
      b.classList.toggle('on', (cur || '') === v);
      b.addEventListener('click', ev=>{
        ev.stopPropagation();
        take(v || undefined);
        c.querySelectorAll('button').forEach(x=> x.classList.toggle('on', x === b));
      });
      c.appendChild(b);
    });
    r.appendChild(c);
    return c;
  };
  const animRow = ()=> choice('Picture', 'maker-anim', [['', 'Moves'], ['hover', 'On hover'], ['still', 'Still']], d.opts.anim, v=> put('anim', v));
  /* Its size, in the fine cells of the alignment grid. Off, it has
     none: it starts as small as Default and grows with its words. */
  if(has('size')){
    const sizeOn = Array.isArray(d.opts.size);
    section('Its own size', sizeOn, on=>{
      put('size', on ? MAKER_SIZE.map(v=> Math.round(v / GRID) * GRID) : undefined);
      again();
    }).classList.add('maker-size-switch');
    if(sizeOn){
      const sr = row('Size');
      sr.classList.add('maker-size');
      [['w', 'Width', 0], ['h', 'Height', 1]].forEach(([k, label, i])=>{
        const cell = document.createElement('label');
        cell.className = 'maker-port';
        const cap = document.createElement('span');
        cap.textContent = label;
        cell.appendChild(cap);
        const box = number(cell, Math.max(1, Math.round(d.opts.size[i] / GRID)), 1, 200, v=>{
          const next = d.opts.size.slice();
          next[i] = v * GRID;
          put('size', next);
        }, 'maker-cells');
        box.dataset.axis = k;
        box.title = 'In cells of the grid';
        sr.appendChild(cell);
      });
      const unit = document.createElement('span');
      unit.className = 'maker-unit';
      unit.textContent = 'cells of the grid';
      sr.appendChild(unit);
    }
  }
  /* Card layout, with what goes with it: the kind of medium its middle line
     is written by, how its picture sits in the band and how it moves. */
  if(has('card')){
    const cardOn = d.opts.card === true;
    section('Card layout', cardOn, on=>{
      if(on) put('card', true);
      else ['card', 'cardCrop', 'cardCut', 'mediaType', 'anim'].forEach(k=> put(k, undefined));
      again();
    }).classList.add('maker-card-switch');
    if(cardOn){
      const kinds = mediaTypesOf();
      if(kinds.length){
        const mr = row('Medium');
        mr.classList.add('maker-medium');
        const pick = document.createElement('select');
        pick.className = 'maker-medium-pick';
        [['', 'None']].concat(kinds.map(k=> [k.id, k.name])).forEach(([v, name])=>{
          const o = document.createElement('option');
          o.value = v; o.textContent = name;
          if(v) o.setAttribute('translate', 'no');
          pick.appendChild(o);
        });
        pick.value = kinds.some(k=> k.id === d.opts.mediaType) ? d.opts.mediaType : '';
        pick.addEventListener('change', ()=> put('mediaType', pick.value || undefined));
        mr.appendChild(pick);
      }
      /* Crop and cut answer one question, so one turns the other off. */
      section('Crop the picture to fill its band', d.opts.cardCrop === true, on=>{
        if(on) put('cardCut', undefined);
        put('cardCrop', on ? true : undefined);
        again();
      }).classList.add('maker-card-crop');
      section('Cut the frame to the picture', d.opts.cardCut === true && d.opts.cardCrop !== true, on=>{
        if(on) put('cardCrop', undefined);
        put('cardCut', on ? true : undefined);
        again();
      }).classList.add('maker-card-cut');
      animRow();
    }
  } else if(has('anim')) animRow();
  /* A portrait's card: kept open, and on which side. */
  if(has('bioCard')) section('Its card always open', d.opts.bioCard === true, on=> put('bioCard', on ? true : undefined))
    .classList.add('maker-biocard-switch');
  if(has('bioSide')) choice('Card on', 'maker-bioside', [['', 'Auto'], ['left', '◀'], ['right', '▶']], d.opts.bioSide, v=> put('bioSide', v));
  /* A link's own symbol in place of the arrow. */
  if(has('linkMark')){
    const r = row('Symbol');
    r.classList.add('maker-linkmark');
    const box = document.createElement('input');
    box.type = 'text';
    box.className = 'maker-num maker-linkmark-input';
    box.maxLength = 8;
    box.placeholder = '→';
    box.value = d.opts.linkMark || '';
    box.setAttribute('translate', 'no');
    box.addEventListener('input', ()=>{
      const m = Array.from(box.value.trim()).slice(0, LINK_MARK_MAX).join('');
      put('linkMark', m || undefined);
    });
    box.addEventListener('keydown', ev=>{ if(ev.key === 'Enter') box.blur(); ev.stopPropagation(); });
    r.appendChild(box);
  }
  /* A switch as its own bar has it: the range and the step, and a colour
     for each position. */
  if(has('switch')){
    const L = leverState(Object.assign({look: 'lever'}, d.opts.switch || {}));
    const inks = (d.opts.switch && Array.isArray(d.opts.switch.inks) ? d.opts.switch.inks : []).slice(0, L.count);
    const keep = (from, step, count, ks)=>{
      const next = {};
      if(count !== 2) next.count = count;
      if(from !== 1) next.from = from;
      if(step !== 1) next.step = step;
      while(ks.length && !ks[ks.length - 1]) ks.pop();
      if(ks.length) next.inks = ks;
      put('switch', Object.keys(next).length ? next : undefined);
      again();
    };
    const last = leverValue(L, L.count - 1);
    const lay = (from, to, step)=>{ const lv = leverLaid(from, to, step); keep(lv.from, lv.step, lv.count, inks.slice(0, lv.count)); };
    const r = row('Range');
    r.classList.add('maker-switch-range');
    const field = (cls, value, title, take)=>{
      const f = document.createElement('input');
      f.type = 'text'; f.className = 'maker-num lever-num-field ' + cls;
      f.inputMode = 'decimal'; f.spellcheck = false; f.title = title; f.value = String(value);
      f.addEventListener('keydown', ev=>{ ev.stopPropagation(); if(ev.key === 'Enter') f.blur(); });
      f.addEventListener('change', ()=>{ const v = leverNumber(f.value); if(Number.isFinite(v)) take(v); else again(); });
      r.appendChild(f);
    };
    const sep = t=>{ const e = document.createElement('span'); e.className = 'lever-sep'; e.textContent = t; e.setAttribute('aria-hidden', 'true'); r.appendChild(e); };
    field('lever-from', L.from, 'The value of the first position', v=> lay(v, last, L.step));
    sep('\u2013');
    field('lever-to', last, 'The value of the last position', v=> lay(L.from, v, L.step));
    sep(';');
    field('lever-step', L.step, 'How far apart the positions\' values are', v=> lay(L.from, last, v));
    const cr = row('Colours');
    cr.classList.add('maker-switch-inks');
    const grid = document.createElement('div');
    grid.className = 'lever-inks';
    const own = ()=> (Array.isArray(d.opts.colors) && d.opts.colors[0]) || DEFAULT_NODE_COLOR;
    for(let k = 0; k < L.count; k++){
      const chip = document.createElement('span');
      const ink = inks[k] || own();
      chip.className = 'swatch-chip swatch-pick lever-ink' + (inks[k] ? '' : ' inherited');
      chip.dataset.at = String(k);
      chip.style.background = ink;
      chip.style.color = leverInkOn(ink);
      chip.textContent = String(leverValue(L, k));
      chip.setAttribute('translate', 'no');
      chip.title = 'The colour it wears at ' + leverValue(L, k);
      chip.addEventListener('click', ev=>{
        ev.stopPropagation();
        openHexBox(chip, {value: inks[k] || '', placeholder: ink, swatch: ink, onCommit: c=>{
          const next = inks.slice();
          while(next.length < k) next.push(null);
          next[k] = c ? c.toLowerCase() : null;
          keep(L.from, L.step, L.count, next);
        }});
      });
      grid.appendChild(chip);
    }
    cr.appendChild(grid);
  }
  /* Behind the connectors, as the stack button on the bar puts it. */
  if(has('z')) section('Behind the connectors', d.opts.z === -1, on=> put('z', on ? -1 : undefined)).classList.add('maker-z-switch');
  /* Multi-connecting: on, two entries may be joined by as many connectors as
     are drawn (joinsAgain). */
  if(has('multi')) section('Multi-connecting', d.opts.multi === true, on=> put('multi', on ? true : undefined))
    .classList.add('maker-multi-switch');
  /* A card beside it, as a character has; a figure hides the whole row. */
  if(has('popCard')){
    const popSwitch = section('A pop-up card', d.opts.popCard === true && !d.opts.figure, on=> put('popCard', on ? true : undefined)).closest('.maker-switch');
    popSwitch.classList.add('maker-pop-switch');
    popSwitch.hidden = !!d.opts.figure;
  }
  /* Its ports, side by side, once asked for: a count on any side fixes
     every side, the rest at none. */
  if(!has('ports')) return;
  const portsOn = !!cleanPorts(d.opts.ports) || !!d.portsAsked;
  section('Ports of its own', portsOn, on=>{
    d.portsAsked = on;
    if(!on) put('ports', undefined);
    again();
  }).classList.add('maker-ports-switch');
  if(!portsOn) return;
  const pr = row('Ports');
  pr.classList.add('maker-ports');
  const now = cleanPorts(d.opts.ports) || {};
  [['top', 'Top'], ['right', 'Right'], ['bottom', 'Bottom'], ['left', 'Left']].forEach(([k, label])=>{
    const cell = document.createElement('label');
    cell.className = 'maker-port';
    const cap = document.createElement('span');
    cap.textContent = label;
    cell.appendChild(cap);
    const box = number(cell, now[k] || 0, 0, PORTS_MAX, v=>{
      const next = Object.assign({}, cleanPorts(d.opts.ports) || {});
      next[k] = v;
      put('ports', cleanPorts(next) || undefined);
    }, 'ports-count');
    box.dataset.side = k;
    pr.appendChild(cell);
  });
}

/* The templates' own buttons, after the kinds, each with a × to let it go. */
function syncTemplatePicks(){
  const host = document.getElementById('addFabStyles');
  if(!host) return;
  host.querySelectorAll('.node-style-btn.tpl').forEach(b=> b.remove());
  if(SHELVED.template) return;
  const shown = addKindsShown();
  const foot = document.getElementById('addFabMore');
  nodeTemplates().filter(t=> shown.has('tpl:' + t.id)).forEach(t=>{
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'node-style-btn tpl';
    b.dataset.template = t.id;
    b.setAttribute('role', 'menuitem');
    b.title = t.name;
    b.appendChild(templateIcon(t));
    const cap = document.createElement('span');
    cap.className = 'node-style-cap';
    cap.textContent = t.name;
    cap.setAttribute('translate', 'no');
    b.appendChild(cap);
    // No × here: a template is forgotten from the node manager, after a
    // question.
    b.addEventListener('click', ev=>{
      ev.stopPropagation();
      if(ev.pointerType === 'mouse'){ beginPlacing('rect', at=> addFromTemplate(t, at)); return; }
      closeAddFab();
      addFromTemplate(t);
    });
    if(foot && foot.parentElement === host) host.insertBefore(b, foot); else host.appendChild(b);
  });
}
/* A template's picture on its buttons: the entry it puts down, drawn. */
function templateIcon(t){
  const svgEl = entryPreviewSvg(t.opts);
  svgEl.classList.add('node-style-icon');
  return svgEl;
}
