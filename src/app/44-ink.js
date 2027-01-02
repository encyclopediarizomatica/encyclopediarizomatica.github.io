/* ---- Notes in the margin: a pencil and an eraser
   Drawn by hand over the field. A stroke is the chart's, kept in SETTINGS.ink
   and saved with it; while a tool is held, the chart takes no other gesture. */
const INK_WIDTH = 2;
const INK_ERASE_PX = 9;           // how near, on screen, the eraser takes a stroke
var inkLayer = null;
var inkTool = null;               // 'pen' | 'eraser' | null
var inkHand = null;               // the stroke or the erasing under way
/* The pencil's colour from the eyedropper; null is the page's ink. Kept with
   each stroke as `c`. */
var inkColour = null;
/* How thick the pencil writes, in the chart's units; kept with a stroke as `w`. */
var inkWidth = INK_WIDTH;
/* What it writes like: the pencil's own line, a pen's slanted nib, a
   see-through marker or a spray of dots; kept with a stroke as `s`. */
function inkStyles(){ return ['pencil', 'pen', 'marker', 'spray']; }
var inkStyle = 'pencil';

function cleanInk(v){
  if(!Array.isArray(v)) return [];
  return v.filter(s=> s && Array.isArray(s.pts) && s.pts.length >= 4 && s.pts.length % 2 === 0 &&
                      s.pts.every(Number.isFinite))
          .map(s=>{
            const w = Number.isFinite(s.w) && s.w > 0 && s.w <= 40 ? s.w : INK_WIDTH;
            const out = w === INK_WIDTH ? {pts: s.pts.slice()} : {pts: s.pts.slice(), w};
            if(typeof s.c === 'string' && HEX_RE.test(s.c)) out.c = s.c.toLowerCase();
            if(inkStyles().includes(s.s) && s.s !== 'pencil') out.s = s.s;
            return out;
          });
}
function inkStrokes(){ return cleanInk(SETTINGS.ink); }
/* A smooth line through the points: straight to the first midpoint, a
   curve about each point to the next midpoint, straight to the last. */
function inkPathOf(pts){
  const f = v=> (Math.round(v * 10) / 10).toString();
  if(pts.length === 2 || pts.length === 4 && pts[0] === pts[2] && pts[1] === pts[3]){
    // A dot: a stroke the hand did not move is still a mark.
    return `M${f(pts[0])},${f(pts[1])} l0.01,0`;
  }
  let d = `M${f(pts[0])},${f(pts[1])}`;
  if(pts.length === 4) return d + ` L${f(pts[2])},${f(pts[3])}`;
  for(let i = 2; i < pts.length - 2; i += 2){
    const mx = (pts[i] + pts[i + 2]) / 2, my = (pts[i + 1] + pts[i + 3]) / 2;
    d += ` Q${f(pts[i])},${f(pts[i + 1])} ${f(mx)},${f(my)}`;
  }
  return d + ` L${f(pts[pts.length - 2])},${f(pts[pts.length - 1])}`;
}
/* A pen's nib is held at a slant: the line is a band between the points
   moved half its width each way along the nib. */
function nibPathOf(pts, w){
  const h = w * 0.9, left = [], right = [], nib = [Math.SQRT1_2, -Math.SQRT1_2];
  for(let i = 0; i < pts.length; i += 2){
    left.push(pts[i] + nib[0] * h, pts[i + 1] + nib[1] * h);
    right.unshift(pts[i + 1] - nib[1] * h);
    right.unshift(pts[i] - nib[0] * h);
  }
  return inkPathOf(left) + ' ' + inkPathOf(right).replace(/^M/, 'L') + ' Z';
}
/* A spray: dots strewn about the line, the same dots every time it is drawn. */
function sprayPathOf(pts, w){
  const f = v=> (Math.round(v * 10) / 10).toString();
  const reach = w * 2.4, step = Math.max(0.6, w * 0.7);
  let d = '', seed = 7, left = 0;
  const rnd = ()=>{ seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const spot = (x, y)=>{
    for(let k = 0; k < 5; k++){
      const r = reach * Math.sqrt(rnd()), a = rnd() * Math.PI * 2;
      d += `M${f(x + r * Math.cos(a))},${f(y + r * Math.sin(a))}l0.01,0`;
    }
  };
  spot(pts[0], pts[1]);
  for(let i = 2; i < pts.length; i += 2){
    const ax = pts[i - 2], ay = pts[i - 1], L = Math.hypot(pts[i] - ax, pts[i + 1] - ay);
    for(left += L; left >= step; left -= step){
      const t = L ? 1 - (left - step) / L : 1;
      spot(ax + (pts[i] - ax) * Math.min(1, t), ay + (pts[i + 1] - ay) * Math.min(1, t));
    }
  }
  return d;
}
/* A stroke as drawn, in its own style: the path's shape, its class and how wide it is stroked. */
function inkDrawing(s){
  const w = s.w || INK_WIDTH;
  if(s.s === 'pen') return {d: nibPathOf(s.pts, w), cls: 'ink-stroke ink-pen-nib', w: 0.4};
  if(s.s === 'marker') return {d: inkPathOf(s.pts), cls: 'ink-stroke ink-marker', w: w * 2.5};
  if(s.s === 'spray') return {d: sprayPathOf(s.pts, w), cls: 'ink-stroke ink-spray', w: Math.max(0.5, w * 0.4)};
  return {d: inkPathOf(s.pts), cls: 'ink-stroke', w};
}
function inkPaint(path, c){
  if(!c) return;
  path.style.stroke = c;
  if(path.classList.contains('ink-pen-nib')) path.style.fill = c;
}
function drawInk(list){
  if(!inkLayer) return;
  const strokes = list || inkStrokes();
  inkLayer.textContent = '';
  strokes.forEach((s, i)=>{
    const look = inkDrawing(s);
    inkPaint(el('path', {class: look.cls, d: look.d, 'stroke-width': look.w, 'data-ink': String(i)}, inkLayer), s.c);
  });
  if(!list) showInkPicked();
}
/* Strokes a frame took with the entries it picked, carried with them: only
   while the selection is the one the frame made and the strokes are the ones
   it saw. */
var inkPick = null;               // {strokes, key, idx: Set of stroke indices}
function pickedKey(){
  return [...(multiSelection.size ? multiSelection : selectedId ? [selectedId] : [])].sort().join('\u0001');
}
function inkPicked(){
  const p = inkPick;
  return p && p.idx.size && p.key && p.strokes === SETTINGS.ink && p.key === pickedKey() ? p.idx : null;
}
/* Whether a point is inside an outline, by the crossings of a ray from it. */
function insidePoly(poly, x, y){
  let inside = false;
  for(let i = 0, j = poly.length - 1; i < poly.length; j = i++){
    const a = poly[i], b = poly[j];
    if((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
/* A frame takes a stroke lying wholly inside it, an outline's too; `mode` as the frame's own
   (set, add, cut), `base` what was picked before it. */
function pickInk(box, mode, base){
  const x0 = box.x, y0 = box.y, x1 = box.x + (box.w ?? box.width), y1 = box.y + (box.h ?? box.height);
  const idx = new Set(mode === 'set' ? [] : base || []);
  inkStrokes().forEach((s, i)=>{
    const p = s.pts;
    for(let k = 0; k < p.length; k += 2) if(p[k] < x0 || p[k] > x1 || p[k + 1] < y0 || p[k + 1] > y1) return;
    if(box.poly) for(let k = 0; k < p.length; k += 2) if(!insidePoly(box.poly, p[k], p[k + 1])) return;
    if(mode === 'cut') idx.delete(i); else idx.add(i);
  });
  inkPick = {strokes: SETTINGS.ink, key: pickedKey(), idx};
  showInkPicked();
}
function showInkPicked(){
  if(!inkLayer) return;
  const idx = inkPicked();
  inkLayer.querySelectorAll('.ink-stroke[data-ink]').forEach(p=>
    p.classList.toggle('ink-picked', !!idx && idx.has(+p.dataset.ink)));
}
/* What a carry of `id` takes of the strokes, and how they ride along. */
function inkCarried(id){
  const idx = inkPicked();
  if(!idx || !inkLayer || !(id === selectedId || multiSelection.has(id))) return null;
  return {idx, els: [...inkLayer.querySelectorAll('.ink-stroke[data-ink]')].filter(p=> idx.has(+p.dataset.ink))};
}
/* How far a world point is from a stroke. */
function inkDistance(s, x, y){
  const p = s.pts;
  let best = Math.hypot(x - p[0], y - p[1]);
  for(let i = 0; i + 3 < p.length; i += 2){
    const ax = p[i], ay = p[i + 1], dx = p[i + 2] - ax, dy = p[i + 3] - ay;
    const L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0;
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}
function inkErase(hand, w){
  const reach = INK_ERASE_PX / vs;
  const before = hand.list.length;
  hand.list = hand.list.filter(s=> inkDistance(s, w.x, w.y) > reach + (s.w || INK_WIDTH) / 2);
  if(hand.list.length !== before){ hand.changed = true; drawInk(hand.list); }
}
/* A second finger while a tool is held means moving the map: the stroke under
   way is dropped and nothing is written until every finger lifts. */
var inkFingers = new Set(), inkPinched = false;
/* The eraser lent to the pencil's right button shows as the pointer while it is held. */
function inkLend(on){
  document.body.classList.toggle('ink-pen', !on && inkTool === 'pen');
  document.body.classList.toggle('ink-eraser', on || inkTool === 'eraser');
}
function inkAbandon(){
  const hand = inkHand;
  inkHand = null;
  if(!hand) return;
  if(hand.lent) inkLend(false);
  try{ svg.releasePointerCapture(hand.id); }catch(e){}
  if(hand.path) hand.path.remove();
  drawInk();
}
function inkFingerGone(ev){
  if(ev.pointerType !== 'touch') return;
  inkFingers.delete(ev.pointerId);
  if(!inkFingers.size) inkPinched = false;
}
function inkDown(ev){
  if(!inkTool || readOnlyView) return;
  // The right button rubs out while the pencil is in the hand; the middle one carries the view.
  const tool = ev.button === 2 && inkTool === 'pen' ? 'eraser' : !ev.button ? inkTool : null;
  if(!tool) return;
  // A press with a hand still held means its release never came: it ends first.
  if(inkHand && ev.pointerType === 'mouse' && inkHand.id === ev.pointerId) inkUp(ev);
  if(ev.pointerType === 'touch'){
    inkFingers.add(ev.pointerId);
    if(inkFingers.size > 1 || inkPinched){ inkPinched = true; inkAbandon(); return; }
  }
  /* The chart does not see this press at all: not the entry under it,
     not the pan, not the marquee. */
  ev.preventDefault();
  ev.stopPropagation();
  const w = clientToWorld(ev.clientX, ev.clientY);
  if(tool === 'pen'){
    const path = el('path', {class: inkDrawing({pts: [0, 0], s: inkStyle}).cls + ' ink-wet'}, inkLayer);
    inkPaint(path, inkColour);
    inkHand = {tool:'pen', id: ev.pointerId, pts:[w.x, w.y], last:{x: ev.clientX, y: ev.clientY}, path, held: 1};
    wetInk(inkHand);
  } else {
    inkHand = {tool:'eraser', id: ev.pointerId, list: inkStrokes(), changed:false, lent: tool !== inkTool,
               held: ev.button === 2 ? 2 : 1};
    if(inkHand.lent) inkLend(true);
    inkErase(inkHand, w);
  }
  try{ svg.setPointerCapture(ev.pointerId); }catch(e){}
}
function inkMove(ev){
  if(!inkHand || ev.pointerId !== inkHand.id) return;
  /* A browser's own mouse gesture can keep the release from the page: a
     mouse moving with the button up has let go. */
  if(ev.pointerType === 'mouse' && inkHand.held && !(ev.buttons & inkHand.held)){ inkUp(ev); return; }
  ev.preventDefault();
  const w = clientToWorld(ev.clientX, ev.clientY);
  if(inkHand.tool === 'pen'){
    if(Math.hypot(ev.clientX - inkHand.last.x, ev.clientY - inkHand.last.y) < 1.5) return;
    inkHand.last = {x: ev.clientX, y: ev.clientY};
    inkHand.pts.push(Math.round(w.x * 10) / 10, Math.round(w.y * 10) / 10);
    wetInk(inkHand);
  } else inkErase(inkHand, w);
}
/* The stroke under the hand, drawn as it will be kept. */
function wetInk(hand){
  const look = inkDrawing({pts: hand.pts.length === 2 ? hand.pts.concat(hand.pts) : hand.pts, w: inkWidth, s: inkStyle});
  hand.path.setAttribute('d', look.d);
  hand.path.setAttribute('stroke-width', look.w);
}
function inkUp(ev){
  inkFingerGone(ev);
  if(!inkHand || ev.pointerId !== inkHand.id) return;
  ev.preventDefault();
  const hand = inkHand;
  inkHand = null;
  try{ svg.releasePointerCapture(ev.pointerId); }catch(e){}
  if(hand.lent) inkLend(false);
  if(hand.tool === 'pen'){
    hand.path.remove();
    const p = hand.pts.map(v=> Math.round(v * 10) / 10);
    if(p.length === 2) p.push(p[0], p[1]);
    applyEdit(()=>{
      const stroke = {pts: p};
      if(inkWidth !== INK_WIDTH) stroke.w = inkWidth;
      if(inkColour) stroke.c = inkColour;
      if(inkStyle !== 'pencil') stroke.s = inkStyle;
      SETTINGS.ink = inkStrokes().concat([stroke]);
    });
  } else if(hand.changed){
    applyEdit(()=>{ if(hand.list.length) SETTINGS.ink = hand.list; else delete SETTINGS.ink; });
  }
  drawInk();
  syncField();
}

inkLayer = el('g', {class:'ink-layer', id:'inkLayer'}, viewport);
drawInk();
syncField();
svg.addEventListener('pointerdown', inkDown, true);
svg.addEventListener('pointermove', inkMove, true);
svg.addEventListener('pointerup', inkUp, true);
svg.addEventListener('pointercancel', inkUp, true);
// The release may land outside the chart, or not reach the page at all.
window.addEventListener('pointerup', inkUp);
svg.addEventListener('lostpointercapture', ev=>{ if(inkHand && ev.pointerType === 'mouse') inkUp(ev); });
window.addEventListener('blur', ()=>{ if(inkHand && inkHand.held) inkUp({pointerId: inkHand.id, preventDefault(){}}); });
/* A tool in the hand keeps every other gesture off the chart: the mouse
   and touch events a press would have sent go nowhere. */
['mousedown', 'touchstart', 'click', 'auxclick', 'dblclick', 'contextmenu'].forEach(type=>
  svg.addEventListener(type, ev=>{
    if(!inkTool) return;
    ev.stopPropagation();
    if(type !== 'touchstart') ev.preventDefault();
    // …but for the middle button, which carries the view as an empty spot would.
    if(type === 'mousedown' && ev.button === 1 && !readOnlyView){
      dragging = true; dragStart = {x: ev.clientX, y: ev.clientY, vx, vy};
      svg.classList.add('grabbing');
    }
  }, true));
document.addEventListener('keydown', ev=>{ if(ev.key === 'Escape' && inkTool) setInkTool(null); });
['inkPen', 'inkEraser'].forEach((id, i)=>{
  const b = document.getElementById(id);
  if(b) b.addEventListener('click', ev=>{
    ev.stopPropagation();
    setInkTool(i ? 'eraser' : 'pen');
  });
});
