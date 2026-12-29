/* ---- The studio of scenarios: where they are written
   Editor only, lazy on the site; a reader plays scenarios and never writes one. */
/* ---- The studio ---- */
function setStudio(open){
  const p = studioPanelEl(), b = document.getElementById('studioToggle');
  if(!p) return;
  p.hidden = !open;
  if(b){ b.classList.toggle('active', open); b.setAttribute('aria-pressed', open ? 'true' : 'false'); }
  if(!open){ scnPick = null; document.body.classList.remove('scn-picking'); }
  if(open){ closeToolbarMenus('studioPanel'); buildStudio(); placeStudio(); }
}
/* On a computer the studio opens under its own key; a phone keeps it full
   width. */
function placeStudio(){
  const p = studioPanelEl(), b = document.getElementById('studioToggle');
  if(!p || p.hidden) return;
  if(window.matchMedia('(max-width: 720px)').matches){
    p.style.left = p.style.top = p.style.right = '';
    return;
  }
  p.style.right = 'auto';
  placeUnderButton(p, b);
}
window.addEventListener('resize', placeStudio);
function editScenarios(fn){
  applyEdit(()=>{
    const list = cleanScenarios(scenarioList());
    fn(list);
    const next = cleanScenarios(list);
    if(next.length) SETTINGS.scenarios = next; else delete SETTINGS.scenarios;
  });
  buildStudio();
}
function scnEl(tag, cls, text){
  const e = document.createElement(tag);
  if(cls) e.className = cls;
  if(text !== undefined) e.textContent = text;
  return e;
}
function scnSelect(values, labels, value, onChange){
  const s = scnEl('select', 'scn-select');
  values.forEach((v, i)=>{ const o = scnEl('option', '', labels[i]); o.value = v; s.appendChild(o); });
  s.value = value;
  s.addEventListener('change', ()=> onChange(s.value));
  return s;
}
/* An entry as the chart draws it, small, with its id: a copy of its drawing
   with ids removed and references renamed. */
function scnEntryPicture(id){
  const g = qNode(`.node[data-id="${cssEscape(id)}"]`);
  const n = nodes.get(id);
  if(!g || !n) return null;
  const NS = 'http://www.w3.org/2000/svg';
  const pic = document.createElementNS(NS, 'svg');
  pic.setAttribute('class', 'scn-pic');
  const m = 3;
  pic.setAttribute('viewBox', [n.x - m, n.y - m, n.w + m * 2, n.h + m * 2].map(v=> v.toFixed(1)).join(' '));
  pic.setAttribute('aria-hidden', 'true');
  const copy = g.cloneNode(true);
  copy.removeAttribute('id');
  copy.querySelectorAll('[id]').forEach(e=> e.removeAttribute('id'));
  copy.querySelectorAll('.node-controls, .node-hover-pad, title').forEach(e=> e.remove());
  copy.classList.remove('selected', 'hover', 'multi', 'beacon', 'drop-onto', 'scn-held');
  pic.appendChild(copy);
  return pic;
}
/* Empty, a press waits for an entry pressed on the chart; with one, a press
   picks it and a double press clears it. */
function scnChip(id, onPick, onClear){
  const n = id && nodes.get(id);
  const b = scnEl('button', 'scn-chip' + (n ? ' has-entry' : ' empty'));
  b.type = 'button';
  if(n){
    const pic = scnEntryPicture(n.id);
    if(pic) b.appendChild(pic);
    const idEl = scnEl('span', 'scn-chip-id', '(' + n.id + ')');
    idEl.setAttribute('translate', 'no');
    if(!pic) b.appendChild(scnEl('span', 'scn-chip-name', textViewName(n) || ''));
    b.appendChild(idEl);
    b.title = (textViewName(n) || n.id) + ' — press to go to it, a double press to let it go';
  } else {
    b.textContent = 'Pick an entry';
    b.title = 'Press, then press an entry on the chart';
  }
  const wait = ()=>{
    scnPick = onPick;
    document.body.classList.add('scn-picking');
    b.classList.add('picking');
    b.textContent = 'Press an entry…';
  };
  b.addEventListener('click', ()=>{
    if(!n){ wait(); return; }
    flyToNode(n.id);
    selectNode(n.id);
  });
  b.addEventListener('dblclick', ev=>{
    ev.preventDefault();
    if(n && onClear) onClear();
  });
  return b;
}
/* A predicate's entry, its kind and its value, in a row. */
function scnPredicateParts(row, p, set){
  if(p.type !== 'start') row.appendChild(scnChip(p.node, id=> set(q=>{ q.node = id; }), ()=> set(q=>{ delete q.node; })));
  row.appendChild(scnSelect(SCN_TRIGGERS, SCN_TRIGGER_WORDS, p.type,
    v=> set(q=>{ q.type = v; if(!SCN_VALUED.includes(v)) delete q.value; })));
  if(SCN_VALUED.includes(p.type)){
    const num = scnEl('input', 'scn-secs scn-value');
    const lever = p.type === 'switchAt';
    num.type = 'number'; num.step = 'any';
    num.inputMode = 'decimal';
    num.value = String(p.value);
    num.title = lever ? 'The value of the position, as the lever shows it' : 'The number it holds';
    num.addEventListener('change', ()=>{
      const v = parseFloat(String(num.value).replace(',', '.'));
      if(Number.isFinite(v)) set(q=>{ q.value = v; });
    });
    num.addEventListener('keydown', ev=> ev.stopPropagation());
    row.appendChild(num);
  }
}
/* Seconds something stays on the screen. */
function scnSecsField(a, set, fallback){
  const sec = scnEl('input', 'scn-secs');
  sec.type = 'number'; sec.min = '0.1'; sec.max = String(SCN_SHOW_MAX); sec.step = '0.1';
  sec.inputMode = 'decimal'; sec.placeholder = String(fallback);
  sec.value = a.secs ? String(a.secs) : '';
  sec.title = 'Seconds it stays on the screen';
  sec.addEventListener('change', ()=>{
    const v = parseFloat(String(sec.value).replace(',', '.'));
    set(b=>{ if(v > 0) b.secs = v; else delete b.secs; });
  });
  sec.addEventListener('keydown', ev=> ev.stopPropagation());
  const lab = scnEl('label', 'scn-wait');
  lab.appendChild(scnEl('span', 'scn-word', 'for'));
  lab.appendChild(sec);
  lab.appendChild(scnEl('span', 'scn-word', 's'));
  return lab;
}
/* A caption over the middle of the screen, steady or blinking. */
function scnSayParts(row, a, set){
  const t = scnEl('input', 'scn-text');
  t.type = 'text'; t.maxLength = 200;
  t.value = a.text || '';
  t.placeholder = 'What it says';
  t.title = 'Words shown over the middle of the screen; the chart can still be used under them';
  t.addEventListener('change', ()=> set(b=>{ b.text = t.value; }));
  t.addEventListener('keydown', ev=>{ if(ev.key === 'Enter') t.blur(); ev.stopPropagation(); });
  row.appendChild(t);
  row.appendChild(scnSelect(['steady', 'blink'], ['steady', 'blinking'], a.blink ? 'blink' : 'steady',
    v=> set(b=>{ if(v === 'blink') b.blink = true; else delete b.blink; })));
  row.appendChild(scnSecsField(a, set, SCN_SAY_SECS));
}
/* A picture of the owner's, best with a clear ground, that turns and grows
   from the middle of the screen until it fills it. */
const scnPictureFile = document.createElement('input');
scnPictureFile.type = 'file';
scnPictureFile.accept = 'image/png,image/webp,image/gif,image/svg+xml,image/jpeg';
scnPictureFile.hidden = true;
document.body.appendChild(scnPictureFile);
var scnPictureFor = null;
scnPictureFile.addEventListener('change', ()=>{
  const f = scnPictureFile.files && scnPictureFile.files[0];
  scnPictureFile.value = '';
  const set = scnPictureFor;
  scnPictureFor = null;
  if(!f || !set) return;
  backgroundFromFile(f, 1600, true).then(src=> set(b=>{ b.src = src; }))
    .catch(err=> flashStatus(String(err && err.message || err)));
});
function scnPictureParts(row, a, set){
  const pick = scnEl('button', 'scn-chip scn-picture-pick' + (a.src ? ' has-entry' : ' empty'));
  pick.type = 'button';
  if(a.src){
    const img = scnEl('img', 'scn-pic');
    img.src = shownSrc(a.src); img.alt = '';
    pick.appendChild(img);
    pick.appendChild(scnEl('span', 'scn-chip-id', 'replace…'));
  } else pick.textContent = 'Choose a picture…';
  pick.title = 'A picture from a file: PNG, WebP, GIF or SVG keep a clear ground';
  pick.addEventListener('click', ()=>{ scnPictureFor = set; scnPictureFile.click(); });
  row.appendChild(pick);
  const turns = scnEl('input', 'scn-secs scn-value');
  turns.type = 'number'; turns.step = '0.25'; turns.min = '-20'; turns.max = '20'; turns.inputMode = 'decimal';
  turns.value = String(a.turns != null ? a.turns : 1);
  turns.title = 'Turns it makes while it grows; less than nought turns it the other way';
  turns.addEventListener('change', ()=>{
    const v = parseFloat(String(turns.value).replace(',', '.'));
    if(Number.isFinite(v)) set(b=>{ if(v === 1) delete b.turns; else b.turns = v; });
  });
  turns.addEventListener('keydown', ev=> ev.stopPropagation());
  const tl = scnEl('label', 'scn-wait');
  tl.appendChild(turns);
  tl.appendChild(scnEl('span', 'scn-word', 'turns'));
  row.appendChild(tl);
  row.appendChild(scnSecsField(a, set, SCN_PICTURE_SECS));
}
/* NOT, pressed on and off before a predicate. */
function scnNot(p, set){
  const b = scnEl('button', 'scn-not' + (p.not ? ' on' : ''), 'NOT');
  b.type = 'button';
  b.setAttribute('aria-pressed', p.not ? 'true' : 'false');
  b.title = p.not ? 'Turned round: holds when this does not — press to take NOT off' : 'Press to turn this round: NOT';
  b.addEventListener('click', ()=> set(q=>{ if(q.not) delete q.not; else q.not = true; }));
  return b;
}
/* What a scenario is called: its own name, or «Scenario» and its place. */
function scenarioName(s, i){ return (s && s.name) || 'Scenario ' + (i + 1); }
function buildStudioIfChanged(){
  const key = JSON.stringify(scenarioList());
  if(key !== scnPanelKey) buildStudio();
}
function buildStudio(){
  const body = document.getElementById('studioList');
  if(!body) return;
  scnPanelKey = JSON.stringify(scenarioList());
  body.innerHTML = '';
  const list = scenarioList();
  if(!list.length) body.appendChild(scnEl('div', 'scn-empty', 'No scenarios yet. Add one, then Play to see it as a reader does.'));
  list.forEach((s, si)=>{
    const card = scnEl('div', 'scn-card' + (scnFolded.has(s.id) ? ' folded' : ''));
    /* Each scenario has a name and folds under it; unnamed it is «Scenario» and
       its number, typed over in place. */
    const top = scnEl('div', 'scn-row scn-top');
    const fold = scnEl('button', 'scn-fold', '▸');
    fold.type = 'button';
    fold.title = scnFolded.has(s.id) ? 'Unfold this scenario' : 'Fold this scenario away';
    fold.addEventListener('click', ()=>{
      const shutting = !scnFolded.has(s.id);
      foldWithMotion(card, shutting, ()=>{
        if(shutting) scnFolded.add(s.id); else scnFolded.delete(s.id);
        buildStudio();
      }, ()=> body.children[si]);
    });
    top.appendChild(fold);
    const name = scnEl('input', 'scn-name');
    name.type = 'text'; name.maxLength = 80; name.spellcheck = false;
    name.value = s.name || '';
    name.placeholder = scenarioName(s, si);
    name.title = 'The name of this scenario';
    name.addEventListener('change', ()=> editScenarios(l=>{
      const v = name.value.replace(/\s+/g, ' ').trim();
      if(v) l[si].name = v; else delete l[si].name;
    }));
    name.addEventListener('keydown', ev=>{ if(ev.key === 'Enter') name.blur(); ev.stopPropagation(); });
    top.appendChild(name);
    // Off, it is kept as written and does nothing until it is on again.
    const on = scnEl('label', 'toggle-switch scn-on');
    on.title = s.off ? 'Off: switch this scenario on' : 'On: switch this scenario off';
    on.innerHTML = '<input type="checkbox"><span class="toggle-track"></span><span class="toggle-thumb"></span>';
    const box = on.querySelector('input');
    box.checked = !s.off;
    box.setAttribute('aria-label', 'This scenario is on');
    box.addEventListener('change', ()=> editScenarios(l=>{ if(box.checked) delete l[si].off; else l[si].off = true; }));
    top.appendChild(on);
    if(s.off) card.classList.add('off');
    const del = scnEl('button', 'scn-x', '✕');
    del.type = 'button'; del.title = 'Remove this scenario';
    del.addEventListener('click', ()=> confirmThen('Remove this scenario?', 'Its conditions and actions go with it.', ()=>
      editScenarios(l=>{ l.splice(si, 1); })));
    top.appendChild(del);
    card.appendChild(top);
    if(scnFolded.has(s.id)){ body.appendChild(card); return; }
    const head = scnEl('div', 'scn-row');
    head.appendChild(scnEl('span', 'scn-word', 'When'));
    const setWhen = fn=> editScenarios(l=>{ fn(l[si].when); });
    head.appendChild(scnNot(s.when, setWhen));
    scnPredicateParts(head, s.when, setWhen);
    if(s.when.type !== 'start'){
      const rep = scnSelect(['every', 'once'], ['every time', 'once'], s.once ? 'once' : 'every',
        v=> editScenarios(l=>{ if(v === 'once') l[si].once = true; else delete l[si].once; }));
      rep.title = 'Every time it happens, or only the first time';
      head.appendChild(rep);
    }
    // A cutscene holds the chart still while it plays; a reader may skip it.
    const cut = scnEl('label', 'scn-cut-pick');
    cut.title = 'A cutscene: while it plays the reader cannot use the chart, and may skip it';
    cut.innerHTML = '<input type="checkbox"><span>cutscene</span>';
    const cutBox = cut.querySelector('input');
    cutBox.checked = !!s.cutscene;
    cutBox.addEventListener('change', ()=> editScenarios(l=>{ if(cutBox.checked) l[si].cutscene = true; else delete l[si].cutscene; }));
    head.appendChild(cut);
    card.appendChild(head);
    /* The further predicates, each joined to what is above it by AND or
       OR. */
    (s.also || []).forEach((p, pi)=>{
      const row = scnEl('div', 'scn-row scn-also');
      const setP = fn=> editScenarios(l=>{ fn(l[si].also[pi]); });
      const join = scnSelect(SCN_JOINS, ['AND', 'OR'], p.join, v=> setP(q=>{ q.join = v; }));
      join.classList.add('scn-join');
      join.title = 'AND: this as well; OR: this instead. AND is read before OR';
      row.appendChild(join);
      row.appendChild(scnNot(p, setP));
      scnPredicateParts(row, p, setP);
      const x = scnEl('button', 'scn-x', '✕');
      x.type = 'button'; x.title = 'Remove this condition';
      x.addEventListener('click', ()=> editScenarios(l=>{ l[si].also.splice(pi, 1); if(!l[si].also.length) delete l[si].also; }));
      row.appendChild(x);
      card.appendChild(row);
    });
    const cond = scnEl('button', 'scn-add scn-add-cond', '+ Condition');
    cond.type = 'button';
    cond.title = 'Another thing to ask, joined by AND or OR';
    cond.addEventListener('click', ()=> editScenarios(l=>{ (l[si].also = l[si].also || []).push({join: 'and', type: 'shown'}); }));
    card.appendChild(cond);
    s.then.forEach((a, ai)=>{
      const row = scnEl('div', 'scn-row scn-action');
      row.appendChild(scnSelect(SCN_ACTIONS, ['show', 'hide', 'fly to', 'animate', 'set number', 'say', 'show a picture'], a.do,
        v=> editScenarios(l=>{ l[si].then[ai].do = v; })));
      const setA = fn=> editScenarios(l=>{ fn(l[si].then[ai]); });
      if(a.do === 'fly'){
        const to = scnSelect(SCN_FLY_TO, ['an entry', 'past the right edge', 'past the left edge', 'above the top', 'below the bottom', 'back where it began'],
          a.to || 'entry', v=> setA(b=>{ if(v === 'entry') delete b.to; else b.to = v; }));
        to.title = 'Where the view goes: an entry, just past the outermost entries on one side, or back to where the first flight left. A flight past an edge or back takes ' + SCN_FLY_SECS + ' s';
        row.appendChild(to);
      }
      if(a.do === 'say') scnSayParts(row, a, setA);
      if(a.do === 'picture') scnPictureParts(row, a, setA);
      /* Set number is for a number entry and nothing else: any other
         entry picked for it is not taken. */
      if(!(a.do === 'say' || a.do === 'picture' || (a.do === 'fly' && a.to))) row.appendChild(scnChip(a.node, id=>{
        if(a.do === 'set' && !(nodes.get(id) && nodes.get(id).math === 'number')){
          setSaveState('err', 'Set number is for a number entry');
          setTimeout(refreshSaveUI, 2600);
          buildStudio();
          return;
        }
        editScenarios(l=>{ l[si].then[ai].node = id; });
      }, ()=> editScenarios(l=>{ delete l[si].then[ai].node; })));
      if(a.do === 'set'){
        const num = scnEl('input', 'scn-secs scn-value');
        num.type = 'number'; num.step = 'any'; num.inputMode = 'decimal';
        num.value = String(a.value != null ? a.value : 0);
        num.title = 'The number it is to hold';
        num.addEventListener('change', ()=>{
          const v = parseFloat(String(num.value).replace(',', '.'));
          if(Number.isFinite(v)) editScenarios(l=>{ l[si].then[ai].value = v; });
        });
        num.addEventListener('keydown', ev=> ev.stopPropagation());
        row.appendChild(num);
      }
      if(a.do === 'anim') row.appendChild(scnSelect(SCN_ANIMS, ['pulse', 'glow', 'shake'], a.anim,
        v=> editScenarios(l=>{ l[si].then[ai].anim = v; })));
      /* A timer: the seconds this step waits after the one above it. */
      const wait = scnEl('label', 'scn-wait');
      wait.title = ai ? 'Seconds to wait after the step above' : 'Seconds to wait after it happens';
      wait.appendChild(scnEl('span', 'scn-word', 'after'));
      const sec = scnEl('input', 'scn-secs');
      sec.type = 'number'; sec.min = '0'; sec.max = String(SCN_WAIT_MAX); sec.step = '0.1';
      sec.inputMode = 'decimal'; sec.placeholder = '0';
      sec.value = a.wait ? String(a.wait) : '';
      sec.addEventListener('change', ()=> editScenarios(l=>{
        const v = parseFloat(sec.value);
        if(v > 0) l[si].then[ai].wait = v; else delete l[si].then[ai].wait;
      }));
      wait.appendChild(sec);
      wait.appendChild(scnEl('span', 'scn-word', 's'));
      row.appendChild(wait);
      const x = scnEl('button', 'scn-x', '✕');
      x.type = 'button'; x.title = 'Remove this action';
      x.addEventListener('click', ()=> editScenarios(l=>{ l[si].then.splice(ai, 1); }));
      row.appendChild(x);
      card.appendChild(row);
    });
    const add = scnEl('button', 'scn-add', '+ Action');
    add.type = 'button';
    add.addEventListener('click', ()=> editScenarios(l=>{ l[si].then.push({do: 'show'}); }));
    card.appendChild(add);
    body.appendChild(card);
  });
}
(function wireStudio(){
  const b = document.getElementById('studioToggle');
  if(b){
    b.addEventListener('mousedown', ev=> ev.stopPropagation());
    b.addEventListener('click', ev=>{ ev.stopPropagation(); setStudio(!studioOpen()); });
  }
  const p = studioPanelEl();
  if(p) p.addEventListener('mousedown', ev=> ev.stopPropagation());
  const on = (id, fn)=>{ const e = document.getElementById(id); if(e) e.addEventListener('click', fn); };
  on('studioAdd', ()=> editScenarios(l=>{ l.push({when: {type: 'press', node: selectedId || undefined}, then: [{do: 'show'}]}); }));
  on('studioClose', ()=> setStudio(false));
  /* Play is the reader's view, from the beginning; the studio is hidden
     there and comes back with editing. */
  on('studioPlay', ()=>{ scenariosReset(); setReaderPreview(!readerPreview); applyVisibility(); scenariosStart(); });
  on('studioReset', ()=>{ scenariosReset(); applyVisibility(); scenariosStart(); });
})();
