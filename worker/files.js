import {session} from './auth.js';
import {chartText, isRecord, readChart} from './chart.js';
import {MEDIA_REF, MEDIA_REF_IN_TEXT} from './config.js';
import {commitData, currentData, gh, readBlob} from './github.js';
import {httpError} from './http.js';
import {askToPublish, dataOf, livePlace, sameRepo} from './place.js';
import {unb64} from './seal.js';

/* POST /files/take: a file put in the chart's folder by hand, not named by its
   bytes in media/ as a Save names it, is moved there under that name and named
   in the chart, in one commit, so My files shows it and it is taken in once. */

const KIND_OF_EXT = {png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', avif: 'image', bmp: 'image', ico: 'image',
                     webm: 'video', mp4: 'video', ogv: 'video', mov: 'video',
                     ttf: 'font', otf: 'font', woff: 'font', woff2: 'font'};
// A file a request reads whole; the rest wait for the next (a Worker has
// fifty subrequests and 128 MB).
export const TAKE_AT_ONCE = 20;
export const TAKE_LARGEST = 25 * 1024 * 1024;

const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
function uniqueKey(base, taken){
  const k = slug(base) || 'file';
  let out = k, i = 2;
  while(taken.has(out)) out = k + '-' + i++;
  taken.add(out);
  return out;
}

/* The files of the chart's folder put there by hand: of a kind it carries,
   not named by their bytes in media/, and not in the folder of another
   chart (a chart of the list keeps its own beside the main one). */
export function filesByHand(entries, d){
  const blobs = entries.filter(e => e.type === 'blob' && e.path.startsWith(d.dir));
  const charts = blobs.filter(e => e.path !== d.path && /(^|\/)chart\.json$/.test(e.path))
    .map(e => e.path.slice(0, e.path.length - 'chart.json'.length));
  return blobs.filter(e => {
    const rest = e.path.slice(d.dir.length);
    if(rest.split('/').some(b => b.startsWith('.'))) return false;
    const ext = (/\.([A-Za-z0-9]+)$/.exec(rest) || [])[1];
    if(!ext || !KIND_OF_EXT[ext.toLowerCase()]) return false;
    if(e.path.startsWith(d.media + '/') && MEDIA_REF.test(e.path.slice(d.dir.length))) return false;
    return !charts.some(c => c.length > d.dir.length && e.path.startsWith(c));
  });
}

export async function takeFiles(env, request, ctx){
  const s = await session(env, request, ctx, 'owner');
  const site = env;
  env = await livePlace(env, s.gh, false);
  const d = dataOf(env);
  const now = await currentData(env, s.gh);
  const all = await gh(s.gh, `/repos/${d.repo}/git/trees/${now.tree}?recursive=1`);
  const found = filesByHand(all.tree || [], d);
  if(!found.length) return {taken: []};
  const file = await readBlob(env, s.gh, now.sha);
  let c;
  try{ c = readChart(file); }catch(e){ throw httpError(409, `the chart in the repository does not read (${e.message}); files put beside it wait until it does.`); }
  const settings = isRecord(c.settings) ? c.settings : {};
  const fonts = Array.isArray(settings.fonts) ? settings.fonts.slice() : [];
  const media = Array.isArray(c.media) ? c.media.slice() : [];
  const named = new Set(file.match(MEDIA_REF_IN_TEXT) || []);
  const fontKeys = new Set(fonts.map(f => f && f.key)), mediaKeys = new Set(media.map(m => m && m.key));
  const moves = [], taken = [], later = [];
  for(const e of found){
    if(taken.length >= TAKE_AT_ONCE || (+e.size || 0) > TAKE_LARGEST){ later.push(e.path); continue; }
    const blob = await gh(s.gh, `/repos/${d.repo}/git/blobs/${e.sha}`);
    const bytes = unb64(String(blob.content).replace(/\s+/g, ''));
    const hex = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
    const base = e.path.slice(e.path.lastIndexOf('/') + 1);
    let ext = base.slice(base.lastIndexOf('.') + 1).toLowerCase();
    if(ext === 'jpeg') ext = 'jpg';
    const kind = KIND_OF_EXT[ext], ref = `media/${hex}.${ext}`;
    const name = base.slice(0, base.lastIndexOf('.')).trim().slice(0, 60) || ext;
    // The same bytes twice, or already in media/, are one file.
    if(!now.media.has(ref) && !moves.some(m => m.ref === ref)) moves.push({ref, sha: e.sha});
    moves.push({drop: e.path});
    let key = null;
    if(!named.has(ref)){
      named.add(ref);
      key = kind === 'font' ? uniqueKey('own-' + name, fontKeys) : uniqueKey(name, mediaKeys);
      (kind === 'font' ? fonts : media).push(kind === 'font' ? {key, name, src: ref} : {key, name, kind, src: ref});
    }
    // The key, so a page with unsaved edits names it as the chart now does.
    taken.push({from: e.path.slice(d.dir.length), ref, kind, name, key});
  }
  if(fonts.length) c.settings = Object.assign({}, settings, {fonts});
  if(media.length) c.media = media;
  const next = chartText(c);
  const title = `Took in ${taken.length === 1 ? '"' + taken[0].from + '"' : taken.length + ' files'}, put beside the chart by hand\n\n` +
    taken.map(t => `${t.from} -> ${t.ref}`).join('\n');
  const done = await commitData(env, s.gh, now, next === file ? null : next, s.login, moves, file, title);
  if(!sameRepo(d.repo, site.REPO)) done.published = await askToPublish(site, s.gh);
  return Object.assign(done, {taken, later, chart: next});
}
