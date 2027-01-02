/* The selection's frame, kept and edited by hand (like Paint.NET's): with this
   tool, the frame stays after letting go and can be moved, resized, added to or
   taken from. */
var areaToolOn = false;
var selArea = null;        // {x, y, w, h, base: Set, mode: 'set'|'add'|'cut'}
var areaHand = null;       // the gesture under way
var areaLayer = null;
var areaDrawnAt = 0;       // the zoom the grips were sized for
var areaMode = 'set';      // what a new frame does with no key held
var areaShape = 'rect';    // 'rect' | 'poly': a box, or an outline clicked out corner by corner
const AREA_CLOSE_PX = 8;   // a click this near the first corner closes the outline
const AREA_GRIP_PX = 5;
const AREA_GRIPS = [['nw', 0, 0], ['n', 0.5, 0], ['ne', 1, 0], ['e', 1, 0.5], ['se', 1, 1], ['s', 0.5, 1], ['sw', 0, 1], ['w', 0, 0.5]];

/* What the frame catches: anything it touches, as a lasso does. */
function areaHits(a){
  const out = [];
  if(a.poly){
    if(a.drawing || a.poly.length < 3) return out;
    nodes.forEach(n=>{ if(polyTouchesBox(a.poly, n)) out.push(n.id); });
    return out;
  }
  nodes.forEach(n=>{
    if(n.x < a.x + a.w && n.x + n.w > a.x && n.y < a.y + a.h && n.y + n.h > a.y) out.push(n.id);
  });
  return out;
}
function segsCross(p, q, r, s){
  const d = (a, b, c)=> (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  return d(p, q, r) * d(p, q, s) < 0 && d(r, s, p) * d(r, s, q) < 0;
}
/* An outline touches a box when either holds a corner of the other or their
   sides cross. */
function polyTouchesBox(poly, n){
  const c = [{x: n.x, y: n.y}, {x: n.x + n.w, y: n.y}, {x: n.x + n.w, y: n.y + n.h}, {x: n.x, y: n.y + n.h}];
  if(c.some(q=> insidePoly(poly, q.x, q.y))) return true;
  if(poly.some(q=> q.x >= n.x && q.x <= n.x + n.w && q.y >= n.y && q.y <= n.y + n.h)) return true;
  return poly.some((q, i)=>{ const r = poly[(i + 1) % poly.length];
    return c.some((u, k)=> segsCross(q, r, u, c[(k + 1) % 4])); });
}
/* The box round an outline, which the rest of the tool reads as the frame's. */
function fitPolyBox(a){
  const xs = a.poly.map(q=> q.x), ys = a.poly.map(q=> q.y);
  a.x = Math.min(...xs); a.y = Math.min(...ys);
  a.w = Math.max(...xs) - a.x; a.h = Math.max(...ys) - a.y;
}
function areaSelect(){
  const a = selArea;
  if(!a) return;
  const hits = areaHits(a);
  const ids = new Set(a.mode === 'set' ? [] : a.base);
  hits.forEach(id=>{ if(a.mode === 'cut') ids.delete(id); else ids.add(id); });
  const key = [...ids].sort().join('\u0001');
  if(key !== a.picked){
    a.picked = key;
    if(!ids.size) deselect();
    else setSelection([...ids], selectedId && ids.has(selectedId) ? selectedId : (hits.find(id=> ids.has(id)) || [...ids][0]));
    markLodStale();
  }
  pickInk(a, a.mode, a.inkBase);
}
function drawArea(){
  if(!areaLayer) areaLayer = el('g', {class:'sel-area', id:'selArea'}, viewport);
  if(areaLayer.parentNode === viewport && areaLayer !== viewport.lastChild) viewport.appendChild(areaLayer);
  while(areaLayer.firstChild) areaLayer.removeChild(areaLayer.firstChild);
  const a = selArea;
  if(!a || !areaToolOn) return;
  areaDrawnAt = vs;
  areaLayer.dataset.mode = a.mode;
  if(a.poly){ drawAreaPoly(a); return; }
  el('rect', {class:'sel-area-frame', x: a.x, y: a.y, width: Math.max(0, a.w), height: Math.max(0, a.h),
              'stroke-width': 1.2 / vs, 'data-area': 'move'}, areaLayer);
  const r = AREA_GRIP_PX / vs;
  AREA_GRIPS.forEach(([k, fx, fy])=> el('rect', {class:'sel-area-grip', 'data-area': k, x: a.x + a.w * fx - r, y: a.y + a.h * fy - r,
                                         width: r * 2, height: r * 2, 'stroke-width': 1 / vs}, areaLayer));
}
/* An outline: its corners to carry, and between each two a smaller one that
   makes a new corner where it is pulled. Being clicked out, it runs on to the
   pointer. */
function drawAreaPoly(a){
  const pts = a.drawing && a.cursor ? a.poly.concat([a.cursor]) : a.poly;
  const d = pts.map((q, i)=> (i ? 'L' : 'M') + q.x.toFixed(2) + ',' + q.y.toFixed(2)).join(' ') + (a.drawing ? '' : ' Z');
  el('path', {class: 'sel-area-frame' + (a.drawing ? ' drawing' : ''), d, 'stroke-width': 1.2 / vs, 'data-area': 'move'}, areaLayer);
  const r = AREA_GRIP_PX / vs;
  if(!a.drawing) a.poly.forEach((q, i)=>{
    const z = a.poly[(i + 1) % a.poly.length];
    el('circle', {class:'sel-area-grip sel-area-mid', 'data-area': 'm' + i, cx: (q.x + z.x) / 2, cy: (q.y + z.y) / 2,
                  r: r * 0.7, 'stroke-width': 1 / vs}, areaLayer);
  });
  a.poly.forEach((q, i)=> el('circle', {class:'sel-area-grip sel-area-corner' + (a.drawing && !i ? ' closes' : ''),
                                        'data-area': 'v' + i, cx: q.x, cy: q.y, r, 'stroke-width': 1 / vs}, areaLayer));
}
function setAreaTool(on){
  if(readOnlyView) on = false;
  areaToolOn = on === undefined ? !areaToolOn : !!on;
  areaHand = null;
  if(areaToolOn){
    if(typeof inkTool !== 'undefined' && inkTool) setInkTool(null);
    if(typeof handTool !== 'undefined' && handTool) setHandTool(null);
    /* Picked up with entries already picked, the frame starts round them. */
    const ids = [...multiSelection].concat(selectedId && !multiSelection.size ? [selectedId] : [])
      .map(id=> nodes.get(id)).filter(Boolean);
    if(ids.length){
      const x0 = Math.min(...ids.map(n=> n.x)), y0 = Math.min(...ids.map(n=> n.y));
      const x1 = Math.max(...ids.map(n=> n.x + n.w)), y1 = Math.max(...ids.map(n=> n.y + n.h));
      selArea = {x: x0 - 8, y: y0 - 8, w: x1 - x0 + 16, h: y1 - y0 + 16, base: new Set(), mode: 'set'};
    } else selArea = null;
  } else selArea = null;
  document.body.classList.toggle('area-tool', areaToolOn);
  markLodStale();
  if(!areaToolOn){ areaMode = 'set'; areaShape = 'rect'; }
  syncInkBar();
  const b = document.getElementById('areaTool');
  if(b){ b.classList.toggle('active', areaToolOn); b.setAttribute('aria-pressed', areaToolOn ? 'true' : 'false'); }
  drawArea();
}
/* A press the tool takes: anything on the chart, entries and lines too, so
   nothing is focused and no menu opens while it is in the hand — but for an
   entry already picked, which carries what the frame holds, unless a grip or
   a side of the frame lies over it. */
function areaTakes(ev){
  if(!areaToolOn || readOnlyView) return false;
  const t = ev.target;
  if(ev.type === 'dblclick' || ev.type === 'contextmenu') return true;
  if(!(t && t.closest && t.closest('.node.selected'))) return true;
  const pt = ev.touches && ev.touches[0] ? ev.touches[0] : ev;
  if(!selArea || !pt || pt.clientX == null) return false;
  const touch = ev.pointerType ? ev.pointerType !== 'mouse' : !!ev.touches;
  const part = areaPartAt(clientToWorld(pt.clientX, pt.clientY), touch ? 'touch' : 'mouse');
  return !!part && part !== 'move';
}
/* Which part of the frame a press is on, from its position, since a finger is
   wider than a grip. */
function areaPartAt(w, pointerType){
  const a = selArea;
  if(!a) return null;
  const reach = (pointerType === 'touch' || pointerType === 'pen' ? 16 : AREA_GRIP_PX + 3) / (vs || 1);
  if(a.poly){
    if(a.drawing) return null;
    const near = (pts, tag)=>{ let k = -1, bd = Infinity;
      pts.forEach((q, i)=>{ const d = Math.hypot(w.x - q.x, w.y - q.y); if(d <= reach && d < bd){ bd = d; k = i; } });
      return k >= 0 ? tag + k : null; };
    return near(a.poly, 'v') || near(a.poly.map((q, i)=>{ const z = a.poly[(i + 1) % a.poly.length];
      return {x: (q.x + z.x) / 2, y: (q.y + z.y) / 2}; }), 'm') || (insidePoly(a.poly, w.x, w.y) ? 'move' : null);
  }
  let best = null, bestD = Infinity;
  AREA_GRIPS.forEach(([k, fx, fy])=>{
    const d = Math.hypot(w.x - (a.x + a.w * fx), w.y - (a.y + a.h * fy));
    if(d <= reach && d < bestD){ best = k; bestD = d; }
  });
  if(best) return best;
  /* …and a side anywhere along it, not only at its middle. */
  const inX = w.x >= a.x - reach && w.x <= a.x + a.w + reach, inY = w.y >= a.y - reach && w.y <= a.y + a.h + reach;
  if(inY && Math.abs(w.x - a.x) <= reach) return 'w';
  if(inY && Math.abs(w.x - (a.x + a.w)) <= reach) return 'e';
  if(inX && Math.abs(w.y - a.y) <= reach) return 'n';
  if(inX && Math.abs(w.y - (a.y + a.h)) <= reach) return 's';
  if(w.x > a.x && w.x < a.x + a.w && w.y > a.y && w.y < a.y + a.h) return 'move';
  return null;
}
/* Two fingers move the map: a second finger drops what the first was doing and
   the frame goes back. */
var areaTouches = new Set();
var areaPinch = null;
function areaLetGo(){
  const h = areaHand;
  areaHand = null;
  if(!h) return;
  try{ svg.releasePointerCapture(h.id); }catch(e){}
  if(h.part === 'new'){
    const base = selArea ? selArea.base : null;
    selArea = null;
    if(base && base.size) setSelection([...base], selectedId && base.has(selectedId) ? selectedId : [...base][0]);
    else deselect();
  } else if(h.was){
    selArea = Object.assign(selArea || {}, h.was);
    if(h.was.poly) selArea.poly = h.was.poly.map(q=> ({x: q.x, y: q.y}));
    delete selArea.picked;
    areaSelect();
  }
  drawArea();
}
function areaDown(ev){
  if(areaToolOn && !readOnlyView && ev.pointerType === 'touch'){
    areaTouches.add(ev.pointerId);
    if(areaTouches.size > 1 || areaPinch){
      areaLetGo();
      ev.preventDefault();
      ev.stopPropagation();
      return;
    }
  }
  if(!areaTakes(ev)) return;
  if(ev.button !== undefined && ev.button !== 0) return;
  ev.preventDefault();
  ev.stopPropagation();
  const w = clientToWorld(ev.clientX, ev.clientY);
  if(selArea && selArea.drawing){ polyClick(w, ev); return; }
  const part = areaPartAt(w, ev.pointerType);
  if(part && dropPolyCorner(part)) return;
  if(part){
    areaHand = {id: ev.pointerId, part, from: w, was: Object.assign({}, selArea,
      selArea.poly ? {poly: selArea.poly.map(q=> ({x: q.x, y: q.y}))} : {})};
  } else if(areaShape === 'poly'){
    const mode = ev.shiftKey ? 'add' : ev.altKey ? 'cut' : areaMode;
    const base = new Set(multiSelection.size ? multiSelection : (selectedId ? [selectedId] : []));
    selArea = {poly: [w], drawing: true, cursor: w, x: w.x, y: w.y, w: 0, h: 0, base, mode, inkBase: inkPicked(), clickedAt: performance.now()};
    drawArea();
    return;
  } else {
    const mode = ev.shiftKey ? 'add' : ev.altKey ? 'cut' : areaMode;
    const base = new Set(multiSelection.size ? multiSelection : (selectedId ? [selectedId] : []));
    selArea = {x: w.x, y: w.y, w: 0, h: 0, base, mode, inkBase: inkPicked()};
    areaHand = {id: ev.pointerId, part: 'new', from: w};
  }
  try{ svg.setPointerCapture(ev.pointerId); }catch(e){}
  markAreaMoving(areaHand);
  drawArea();
}
/* While a finger pulls the frame the glow is out (markViewMoving,
   markCarryMoving); so it is for the box a held press draws. */
function markAreaMoving(h, going = ()=> areaHand === h){
  const b = document.body;
  if(!h || !b.classList.contains('touch-input')) return;
  b.classList.add('area-moving');
  carryMeterStart(h, 'frame', going);
  const watch = ()=>{
    if(going()){ requestAnimationFrame(watch); return; }
    if(!areaHand && !marqueeState) b.classList.remove('area-moving');
  };
  requestAnimationFrame(watch);
}
/* A corner clicked onto an outline being drawn; on its first corner, or a
   second click in the same place, it closes. */
function polyClick(w, ev){
  const a = selArea, now = performance.now();
  const first = a.poly[0], last = a.poly[a.poly.length - 1];
  const reach = (ev.pointerType === 'touch' || ev.pointerType === 'pen' ? 16 : AREA_CLOSE_PX) / (vs || 1);
  const again = now - (a.clickedAt || 0) < 350 && Math.hypot(w.x - last.x, w.y - last.y) <= reach;
  a.clickedAt = now;
  if((a.poly.length >= 3 && Math.hypot(w.x - first.x, w.y - first.y) <= reach) || again) return closePoly();
  a.poly.push(w);
  a.cursor = w;
  drawArea();
}
/* A corner of an outline pressed twice running is taken out while three
   remain. Counted by hand: the grip is drawn anew under each press, so the
   browser never sees a double click on it. */
function dropPolyCorner(part){
  const a = selArea, now = performance.now(), last = dropPolyCorner.last;
  dropPolyCorner.last = {part, at: now};
  if(!a || !a.poly || part[0] !== 'v' || !last || last.part !== part || now - last.at > 350) return false;
  if(now - (a.closedAt || 0) < 500 || a.poly.length <= 3) return false;
  dropPolyCorner.last = null;
  a.poly.splice(+part.slice(1), 1);
  fitPolyBox(a);
  areaSelect();
  drawArea();
  return true;
}
function closePoly(){
  const a = selArea;
  if(!a || !a.drawing) return;
  if(a.poly.length < 3){
    if(a.mode === 'set') deselect();
    selArea = null;
    drawArea();
    return;
  }
  a.drawing = false;
  a.closedAt = performance.now();
  delete a.cursor;
  fitPolyBox(a);
  areaSelect();
  drawArea();
}
function areaMove(ev){
  const a0 = selArea;
  if(a0 && a0.drawing && !areaHand){
    a0.cursor = clientToWorld(ev.clientX, ev.clientY);
    drawArea();
    return;
  }
  const h = areaHand;
  if(!h || ev.pointerId !== h.id || !selArea) return;
  ev.preventDefault();
  const w = clientToWorld(ev.clientX, ev.clientY);
  const a = selArea, dx = w.x - h.from.x, dy = w.y - h.from.y;
  if(a.poly){
    if(h.part[0] === 'm'){
      // Pulled, a side's middle becomes a corner of its own.
      const i = +h.part.slice(1);
      a.poly.splice(i + 1, 0, {x: w.x, y: w.y});
      h.was.poly.splice(i + 1, 0, {x: w.x - dx, y: w.y - dy});
      h.part = 'v' + (i + 1);
    }
    if(h.part === 'move') a.poly = h.was.poly.map(q=> ({x: q.x + dx, y: q.y + dy}));
    else { const i = +h.part.slice(1); a.poly[i] = {x: h.was.poly[i].x + dx, y: h.was.poly[i].y + dy}; }
    fitPolyBox(a);
    drawArea();
    areaSelect();
    return;
  }
  if(h.part === 'new'){
    a.x = Math.min(h.from.x, w.x); a.y = Math.min(h.from.y, w.y);
    a.w = Math.abs(dx); a.h = Math.abs(dy);
  } else if(h.part === 'move'){
    a.x = h.was.x + dx; a.y = h.was.y + dy;
  } else {
    /* A side or a corner: the sides it names follow the hand, and a frame
       pulled through itself turns inside out rather than vanishing. */
    let x0 = h.was.x, y0 = h.was.y, x1 = h.was.x + h.was.w, y1 = h.was.y + h.was.h;
    if(h.part.includes('w')) x0 += dx;
    if(h.part.includes('e')) x1 += dx;
    if(h.part.includes('n')) y0 += dy;
    if(h.part.includes('s')) y1 += dy;
    a.x = Math.min(x0, x1); a.y = Math.min(y0, y1); a.w = Math.abs(x1 - x0); a.h = Math.abs(y1 - y0);
  }
  drawArea();
  areaSelect();
}
function areaUp(ev){
  areaTouches.delete(ev.pointerId);
  const h = areaHand;
  if(!h || ev.pointerId !== h.id) return;
  ev.preventDefault();
  areaHand = null;
  try{ svg.releasePointerCapture(ev.pointerId); }catch(e){}
  /* A press that drew nothing lets go of the frame, and of what it picked
     when it was a plain one. */
  if(h.part === 'new' && selArea && selArea.w < 3 && selArea.h < 3){
    if(selArea.mode === 'set') deselect();
    selArea = null;
  } else areaSelect();
  drawArea();
}
/* The two fingers' own pan, on the touch events the tool keeps from the
   rest of the chart; pinchBasis and pinchMove are the chart's own. */
svg.addEventListener('touchstart', ev=>{
  if(!areaToolOn || readOnlyView || ev.touches.length < 2) return;
  ev.stopPropagation();
  ev.preventDefault();
  areaLetGo();
  areaPinch = areaPinch || {};
  pinchBasis(areaPinch, ev.touches);
}, {capture: true, passive: false});
svg.addEventListener('touchmove', ev=>{
  if(!areaPinch) return;
  ev.stopPropagation();
  ev.preventDefault();
  if(ev.touches.length >= 2) pinchMove(areaPinch, ev.touches);
}, {capture: true, passive: false});
const areaPinchEnd = ev=>{
  if(!areaPinch) return;
  ev.stopPropagation();
  if(ev.touches.length >= 2) pinchBasis(areaPinch, ev.touches);
  else if(!ev.touches.length){ areaPinch = null; areaTouches.clear(); if(selArea) drawArea(); }
};
svg.addEventListener('touchend', areaPinchEnd, {capture: true});
svg.addEventListener('touchcancel', areaPinchEnd, {capture: true});
svg.addEventListener('pointerdown', areaDown, true);
svg.addEventListener('pointermove', areaMove, true);
svg.addEventListener('pointerup', areaUp, true);
svg.addEventListener('pointercancel', areaUp, true);
/* The mouse and touch events the press would have sent go nowhere: no
   pan, no lasso, no click on the paper letting go of what was picked. */
['mousedown', 'touchstart', 'click', 'dblclick', 'contextmenu'].forEach(type=>
  svg.addEventListener(type, ev=>{
    if(!areaTakes(ev)) return;
    ev.stopPropagation();
    if(type !== 'touchstart') ev.preventDefault();
  }, true));
/* The grips stay the same size on screen whatever the zoom. */
svg.addEventListener('wheel', ()=>{ if(selArea && areaToolOn) requestAnimationFrame(()=>{ if(areaDrawnAt !== vs) drawArea(); }); }, {passive: true});
document.addEventListener('keydown', ev=>{
  if(!areaToolOn) return;
  if(selArea && selArea.drawing && (ev.key === 'Enter' || ev.key === 'Escape')){
    ev.preventDefault();
    if(ev.key === 'Enter') closePoly();
    else { selArea = null; drawArea(); }
    return;
  }
  if(ev.key === 'Escape') setAreaTool(false);
});
/* One tool in the hand: picking up the pencil, the eraser, the eyedropper
   or the brush puts this one down. */
['inkPen', 'inkEraser', 'pipetteTool', 'stylePaintTool'].forEach(id=>{
  const b = document.getElementById(id);
  if(b) b.addEventListener('click', ()=>{ if(areaToolOn) setAreaTool(false); }, true);
});
{
  const b = document.getElementById('areaTool');
  if(b) b.addEventListener('click', ev=>{ ev.stopPropagation(); setAreaTool(); });
}
/* Shift and Alt without a keyboard: the tool's own bar (buildAreaBar) says
   whether the next frame picks, adds or subtracts, and whether it is a box or
   an outline. A held key still wins. */
function setAreaMode(mode){
  areaMode = mode;
  if(areaToolOn) buildAreaBar();
}
function setAreaShape(shape){
  areaShape = shape === 'poly' ? 'poly' : 'rect';
  if(selArea && selArea.drawing){ selArea = null; drawArea(); }
  if(areaToolOn) buildAreaBar();
}
var AREA_MODE_PICKS = [['set', 'Pick', 'Pick what the frame catches'],
  ['add', 'Add', 'Add what the frame catches to what is picked (Shift)'],
  ['cut', 'Subtract', 'Take what the frame catches away from what is picked (Alt)']];
var AREA_SHAPE_PICKS = [['rect', 'A box', '<rect x="2.5" y="3.5" width="11" height="9" stroke-dasharray="2 1.6"/>'],
  ['poly', 'An outline, clicked out corner by corner', '<path d="M2.5 11.5 L5 3 L10 5.5 L13.5 2.5 L12.5 12.5 Z" stroke-dasharray="2 1.6"/>']];
function buildAreaBar(){
  const bar = document.getElementById('inkBar');
  if(!bar) return;
  bar.textContent = '';
  bar.dataset.tool = 'area';
  bar.setAttribute('aria-label', 'The selection frame');
  const button = (cls, title, html, on, act, mode)=>{
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'inkbar-btn ' + cls;
    b.title = title;
    b.innerHTML = html;
    if(mode) b.dataset.mode = mode;
    b.classList.toggle('on', !!on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.addEventListener('mousedown', ev=> ev.stopPropagation());
    b.addEventListener('click', ev=>{ ev.stopPropagation(); act(); });
    bar.appendChild(b);
    return b;
  };
  AREA_MODE_PICKS.forEach(([mode, label, title])=>
    button('inkbar-word area-mode', title, escapeHtml(label), areaMode === mode, ()=> setAreaMode(mode), mode));
  bar.appendChild(Object.assign(document.createElement('span'), {className: 'inkbar-sep'}));
  AREA_SHAPE_PICKS.forEach(([shape, title, g])=>
    button('area-shape', title, `<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round">${g}</svg>`,
           areaShape === shape, ()=> setAreaShape(shape)).dataset.shape = shape);
}
