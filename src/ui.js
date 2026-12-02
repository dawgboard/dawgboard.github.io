/* Dawgboard interface. Bundled after engine.js inside one function by build.py.
   Runs in a signed-in Brightspace (eLC) tab. Reads only; nothing leaves the browser. */
const VERSION = '2.6.0';
const CHANNEL = 'stable';
const ROOT_ID = 'dawgboard-root';
const existing = document.getElementById(ROOT_ID);
if (existing) { if (existing.__close) existing.__close(); else existing.remove(); return; }

const E = DawgEngine;
const SEEDS = /*SEEDS*/{};
/* Course colours: slightly muted blue, green, yellow, then purple, orange and teal if there are more courses.
   Never red or white. Red marks the GPA and work that is due; everything else stays red, black and grey. */
const COLORS = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)', 'var(--c6)'];
const DAYS_AHEAD = 45, DAYS_BACK = 21;
/* API versions this was tested against. Used when the site still supports them.
   le must be 1.82 or later: older versions refuse students their own assignment submissions. */
const PIN = { lp: '1.30', le: '1.82' };
const PDFJS = 'https://s.brightspace.com/lib/pdf.js/4.10.38/legacy/build/';
const KEY = 'dawgboard:v1';
const CACHE = 'dawgboard:cache';
/* UGA grade points. UGA has no A+, D+ or D-. */
const GPA = { 'A': 4.0, 'A-': 3.7, 'B+': 3.3, 'B': 3.0, 'B-': 2.7, 'C+': 2.3, 'C': 2.0, 'C-': 1.7, 'D': 1.0, 'F': 0.0 };
const DEFAULT_CREDITS = 3;
const isLetter = (l) => Object.prototype.hasOwnProperty.call(GPA, l);

const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; }
  .wrap {
    --bg: rgba(242,242,247,.88); --card: rgba(255,255,255,.66); --edge: rgba(255,255,255,.75); --text: #111113; --sub: #5a5a60;
    --c1: #2F6FC4; --c2: #3B8F4B; --c3: #A8851A; --c4: #7652B8; --c5: #C06A1F; --c6: #2E8F90; --later: #C9A227;
    --sep: rgba(60,60,67,.12); --fill: rgba(120,120,128,.12); --blue: #BA0C2F; --green: #197A34; --red: #BA0C2F; --alert: #BA0C2F; --solid: #BA0C2F;
    position: fixed; inset: 0; z-index: 2147483000; overflow-y: auto;
    background: var(--bg); -webkit-backdrop-filter: saturate(180%) blur(28px); backdrop-filter: saturate(180%) blur(28px);
    color: var(--text); font: 15px/1.35 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", Arial, sans-serif;
    -webkit-font-smoothing: antialiased; animation: fade .2s ease-out;
  }
  .wrap:focus { outline: none; }
  @media (prefers-color-scheme: dark) {
    .wrap { --bg: rgba(0,0,0,.82); --card: rgba(8,8,10,.84); --edge: rgba(255,255,255,.16); --text: #fff; --sub: #c9c9ce; --sep: rgba(120,120,126,.5);
            --c1: #5B8FDB; --c2: #5FAE6B; --c3: #D9B84A; --c4: #9A7BD1; --c5: #D98B4A; --c6: #4FAFB0; --later: #E3BC3F;
            --fill: rgba(120,120,128,.24); --blue: #F0344F; --green: #30D158; --red: #F0344F; --alert: #FF6B7F; --solid: #E02A45; }
  }
  @keyframes fade { from { opacity: 0 } to { opacity: 1 } }
  @keyframes rise { from { opacity: 0; transform: translateY(10px) } to { opacity: 1; transform: none } }
  @keyframes spin { to { transform: rotate(360deg) } }
  .sheet { max-width: 1040px; margin: 0 auto; padding: 44px 24px 64px; animation: rise .28s ease-out; }
  .top { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; margin-bottom: 28px; }
  .date { color: var(--sub); font-size: 13px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; }
  h1 { font-size: 34px; line-height: 1.1; font-weight: 700; letter-spacing: -.02em; margin: 2px 0 10px; }
  h1::after { content: ""; display: block; width: 44px; height: 4px; border-radius: 2px; background: var(--blue); margin-top: 8px; }
  .summary { color: var(--sub); font-size: 15px; }
  .actions { display: flex; gap: 8px; flex-wrap: wrap; }
  button { font: inherit; cursor: pointer; border: 0; border-radius: 999px; padding: 7px 14px; font-weight: 600;
           background: var(--fill); color: var(--text); }
  button.primary { background: var(--solid); color: #fff; }
  button.danger { color: var(--red); }
  button.mini { padding: 2px 9px; font-size: 12px; margin-left: 8px; }
  button:hover { filter: brightness(.96); }
  button:focus-visible, a:focus-visible, summary:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible {
    outline: 3px solid color-mix(in srgb, var(--blue) 45%, transparent); outline-offset: 2px; }
  .grid { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 32px; align-items: start; }
  @media (max-width: 820px) { .grid { grid-template-columns: minmax(0, 1fr); } h1 { font-size: 30px; } }
  h2 { font-size: 22px; font-weight: 700; letter-spacing: -.01em; margin: 0 0 12px; }
  h3 { font-size: 13px; font-weight: 600; color: var(--sub); text-transform: uppercase; letter-spacing: .04em; margin: 18px 16px 7px; }
  h3.alert { color: var(--alert); }
  section > h3:first-of-type { margin-top: 0; }
  .card { background: var(--card); border-radius: 16px; overflow: hidden; border: 1px solid var(--edge); box-shadow: 0 8px 30px rgba(0,0,0,.12); }
  .card + .card { margin-top: 12px; }
  .row { display: flex; align-items: center; gap: 12px; padding: 11px 16px; color: inherit; text-decoration: none; position: relative; }
  .row + .row::before { content: ""; position: absolute; top: 0; left: 32px; right: 0; border-top: 1px solid var(--sep); }
  a.row:hover { background: var(--fill); }
  .bar { width: 4px; align-self: stretch; border-radius: 2px; flex: none; min-height: 34px; }
  .main { flex: 1; min-width: 0; }
  .main a { color: inherit; text-decoration: none; }
  .title { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .meta { color: var(--sub); font-size: 13px; margin-top: 1px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .when { text-align: right; flex: none; font-variant-numeric: tabular-nums; }
  .when .t { font-weight: 600; }
  .when .r { color: var(--sub); font-size: 13px; margin-top: 1px; }
  .soon .when .r, .late .when .r { color: var(--red); font-weight: 700; }
  .done .title { color: var(--sub); }
  .done .when .r { color: var(--green); font-weight: 600; }
  details > summary { list-style: none; cursor: pointer; display: flex; align-items: center; gap: 12px; padding: 14px 16px; }
  details > summary::-webkit-details-marker { display: none; }
  .dot { width: 10px; height: 10px; border-radius: 50%; flex: none; }
  .pct { font-size: 24px; font-weight: 700; letter-spacing: -.02em; font-variant-numeric: tabular-nums; line-height: 1; text-align: right; }
  .tag { color: var(--sub); font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; text-align: right; margin-top: 3px; }
  .chev { color: var(--sub); font-size: 18px; transition: transform .18s ease; flex: none; }
  details[open] .chev { transform: rotate(90deg); }
  .items { border-top: 1px solid var(--sep); padding: 4px 0 6px; }
  .item { display: flex; justify-content: space-between; align-items: center; gap: 14px; padding: 6px 16px 6px 38px; font-size: 14px; }
  .item .n { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .item .v { flex: none; color: var(--sub); font-variant-numeric: tabular-nums; display: flex; align-items: center; }
  .item .v b { color: var(--text); font-weight: 600; margin-left: 8px; min-width: 50px; text-align: right; }
  .item.off .n, .item.off .v b { color: var(--sub); text-decoration: line-through; }
  .sub { font-size: 12px; font-weight: 600; color: var(--sub); text-transform: uppercase; letter-spacing: .04em; padding: 9px 16px 3px 38px; }
  .hint { font-size: 13px; color: var(--sub); margin: 0; padding: 4px 16px 4px 38px; }
  .hint.warn { color: var(--red); font-weight: 600; }
  .hint.good { color: var(--text); font-weight: 600; }
  .hint a { color: var(--blue); text-decoration: none; font-weight: 600; }
  .tools { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; padding: 8px 16px 8px 38px; }
  .tools a { color: var(--blue); text-decoration: none; font-weight: 600; font-size: 14px; padding: 7px 6px; }
  input::placeholder, textarea::placeholder { color: var(--sub); opacity: .8; }
  input, select, textarea { font: inherit; color: var(--text); background: var(--fill); border: 0; border-radius: 9px; padding: 7px 10px; min-width: 0; }
  input.wi { width: 96px; padding: 3px 8px; font-size: 13px; text-align: right; margin-right: 10px; }
  input.cr { width: 58px; padding: 3px 8px; font-size: 13px; text-align: right; margin-left: 10px; }
  input.nm { width: 130px; padding: 3px 8px; font-size: 14px; }
  select.lt { padding: 3px 6px; font-size: 13px; }
  .gpa .pct { color: var(--blue); }
  textarea { width: 100%; min-height: 150px; resize: vertical; font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; }
  .pad { padding: 16px; }
  .pad p { margin: 0 0 12px; color: var(--sub); font-size: 14px; }
  .field { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
  .field > span { width: 120px; flex: none; color: var(--sub); font-size: 14px; }
  .field > input, .field > select { flex: 1; }
  .prow { display: grid; grid-template-columns: minmax(0, 1fr) 74px 58px 58px 52px 30px; gap: 8px; align-items: center; margin-bottom: 8px; }
  .prow.head { color: var(--sub); font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; }
  .prow input[type=checkbox] { width: 18px; height: 18px; justify-self: center; accent-color: var(--blue); }
  .prow button { padding: 2px 0; width: 28px; }
  .irow { display: grid; grid-template-columns: minmax(0, 1fr) minmax(120px, 190px); gap: 10px; align-items: center; margin-bottom: 8px; font-size: 14px; }
  .irow span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .irow small { color: var(--sub); margin-left: 6px; }
  ol.steps { margin: 0; padding-left: 22px; }
  ol.steps li { margin: 14px 0; }
  ol.steps li > button { margin-top: 8px; }
  .rv { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
  .rv b { font-size: 17px; font-weight: 700; font-variant-numeric: tabular-nums; }
  .rvp { margin-top: 9px; font-size: 14px; }
  .rvp small { display: block; color: var(--sub); font-style: italic; margin-top: 1px; }
  .rrow { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr) minmax(0, 1fr) 30px; gap: 8px; align-items: center; margin-bottom: 8px; }
  .rrow select { font-size: 13px; padding: 6px; }
  .rrow button { padding: 2px 0; width: 28px; }
  .chk { display: flex; align-items: center; gap: 8px; font-size: 14px; color: var(--sub); margin-top: 10px; }
  .chk input { width: 18px; height: 18px; accent-color: var(--blue); }
  .pad .warn { color: var(--red); font-weight: 600; }
  .pad .lead { color: var(--text); font-weight: 600; font-size: 17px; margin-bottom: 4px; }
  .pill { display: inline-block; margin-left: 8px; padding: 1px 7px; border-radius: 999px; background: var(--solid); color: #fff;
          font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .03em; vertical-align: 1px; }
  .msg { font-size: 13px; font-weight: 600; margin: 10px 0 0; color: var(--text); }
  .empty { padding: 22px 16px; color: var(--sub); text-align: center; }
  .note { color: var(--sub); font-size: 12px; margin: 12px 16px 0; }
  .state { display: flex; flex-direction: column; align-items: center; gap: 14px; padding: 90px 20px; color: var(--sub); text-align: center; }
  .spinner { width: 26px; height: 26px; border-radius: 50%; border: 3px solid var(--fill); border-top-color: var(--sub); animation: spin .8s linear infinite; }
  @media (prefers-reduced-motion: reduce) { .wrap, .sheet, .spinner, .chev { animation: none; transition: none; } }
`;

const h = (tag, attrs, ...kids) => {
  const el = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(2)) {
    if (kid == null || kid === false || kid === '') continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
};

/* The only network call in Dawgboard. It can read eLC's API and course files on this site, and nothing else. */
const readOnly = (path, accept, ms) => {
  const u = new URL(path, location.origin);
  if (u.origin !== location.origin || !/^\/(d2l\/api|content)\//.test(u.pathname)) throw new Error('Blocked request.');
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), ms || 12000);
  return fetch(u.href, { method: 'GET', credentials: 'include', headers: accept ? { Accept: accept } : {}, signal: stop.signal })
    .finally(() => clearTimeout(timer));
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let requests = 0;         /* requests made by the latest load, shown in debug info */
/* One retry, and only for a dropped connection, a timeout or a server error. Never a loop. */
const api = async (path) => {
  for (let attempt = 0; ; attempt++) {
    let r;
    requests++;
    try { r = await readOnly(path, 'application/json'); }
    catch (e) {
      if (attempt || e.message === 'Blocked request.') throw (e.message === 'Blocked request.' ? e : new Error('eLC did not respond'));
      await pause(700);
      continue;
    }
    if (r.status >= 500 && !attempt) { await pause(700); continue; }
    if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
    return r.json();
  }
};
const list = (x) => Array.isArray(x) ? x : (x && (x.Objects || x.Items)) || [];
const trim = (n) => String(Math.round(n * 100) / 100);
const one = (n) => Math.round(n * 10) / 10 + '%';

/* Saved on this site, in this browser only. */
const store = (() => {
  let d = {};
  try { d = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { d = {}; }
  d.schemes = d.schemes || {}; d.skip = d.skip || {}; d.hidden = d.hidden || {};
  d.credits = d.credits || {}; d.extra = Array.isArray(d.extra) ? d.extra : [];
  d.banner = d.banner ? 1 : 0;
  d.seen = d.seen || {}; d.names = d.names || {}; d.archive = Array.isArray(d.archive) ? d.archive : []; d.notice = d.notice || '';
  return d;
})();
/* Things about a course that rarely change (how its gradebook is set up, where its syllabus is), plus
   assignments already known to be submitted. Kept for a day so most opens ask eLC for far less. No grades. */
const SLOW = 'dawgboard:slow', SLOW_MS = 24 * 36e5;
const slow = (() => {
  let d = {};
  try { d = JSON.parse(localStorage.getItem(SLOW)) || {}; } catch (_) { d = {}; }
  d.c = d.c || {}; d.done = d.done || {};
  return d;
})();
const saveSlow = () => { try { localStorage.setItem(SLOW, JSON.stringify(slow)); } catch (_) { /* storage blocked */ } };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (_) { /* storage blocked */ } };

let data = null;          /* { courses, events, now } */
let editing = null;       /* { c, draft, box, msg } while the weights editor is open */
let settings = null;      /* { box, msg } while backup and restore is open */
let setup = null;         /* one-paste setup for every course */
let status = '';          /* shown beside the summary while saved results are on screen */
const openCards = new Set();
const whatIf = {};

const courseLabel = (name) => {
  const m = name.match(/(?:^|[^A-Za-z])([A-Z]{2,4})(\d{4}[A-Z]?)(?![A-Za-z0-9])/);
  if (!m) return { code: name, title: '' };
  let rest = name.slice(m.index + m[0].length).replace(/^_\w+/, '').trim();
  rest = rest.replace(/\s+(Fall|Spring|Summer|Maymester)\s+\d{4}.*$/i, '').trim();
  return { code: m[1] + ' ' + m[2], title: rest };
};

const findSyllabus = (toc) => {
  const hits = [];
  const walk = (mods, inSyllabus) => {
    for (const m of mods || []) {
      const here = inSyllabus || /syllab/i.test(m.Title || '');
      for (const t of m.Topics || []) {
        const named = /syllab/i.test(t.Title || '');
        if ((named || here) && t.TopicId && !t.IsHidden) {
          hits.push({ id: t.TopicId, url: t.Url || '', rank: (named ? 2 : 0) + (t.TypeIdentifier === 'File' ? 1 : 0) });
        }
      }
      walk(m.Modules, here);
    }
  };
  walk(toc && toc.Modules, false);
  hits.sort((a, b) => b.rank - a.rank);
  return hits[0] || null;
};

const schemeFor = (c) => {
  try { if (store.schemes[c.id]) return E.validate(store.schemes[c.id]); } catch (_) { delete store.schemes[c.id]; }
  try { if (SEEDS[c.id]) return E.validate(SEEDS[c.id]); } catch (_) { /* bad seed */ }
  return E.autoScheme(c.items, c.cats, c.system);
};

const load = async (known, force) => {
  requests = 0;
  const recent = (x) => !force && x && Date.now() - x.at < SLOW_MS;
  let lp = PIN.lp, le = PIN.le;
  if (recent(slow.v)) { lp = slow.v.lp; le = slow.v.le; } else {
    for (const p of await api('/d2l/api/versions/')) {
      const ok = (p.SupportedVersions || []).indexOf(PIN[p.ProductCode]) !== -1;
      if (p.ProductCode === 'lp' && !ok) lp = p.LatestVersion;
      if (p.ProductCode === 'le' && !ok) le = p.LatestVersion;
    }
    slow.v = { at: Date.now(), lp, le };
  }
  const me = known && lp === PIN.lp ? known : await api(`/d2l/api/lp/${lp}/users/whoami`);

  const enr = [];
  let bookmark = '';
  for (let i = 0; i < 10; i++) {
    const page = await api(`/d2l/api/lp/${lp}/enrollments/myenrollments/?orgUnitTypeId=3&pageSize=100` +
      (bookmark ? '&bookmark=' + encodeURIComponent(bookmark) : ''));
    enr.push(...list(page));
    if (!page.PagingInfo || !page.PagingInfo.HasMoreItems) break;
    bookmark = page.PagingInfo.Bookmark;
  }

  const now = new Date();
  const ok = enr.filter((e) => e.Access && e.Access.IsActive && e.Access.CanAccess);
  /* This term's courses. Between terms, keep showing the term that just ended (so final grades stay visible)
     until a new term's courses start, instead of falling back to every course ever taken. */
  const started = (e) => !e.Access.StartDate || new Date(e.Access.StartDate) <= now;
  const ends = (e) => new Date(e.Access.EndDate).getTime();
  const dated = ok.filter((e) => e.Access.EndDate && started(e));
  let cur = dated.filter((e) => ends(e) > now.getTime());
  if (!cur.length && dated.length) {
    const last = Math.max.apply(null, dated.map(ends));
    cur = dated.filter((e) => last - ends(e) < 45 * 864e5);
  }
  if (!cur.length) cur = ok;

  const courses = cur.map((e, i) => Object.assign(courseLabel(e.OrgUnit.Name || ''), {
    id: String(e.OrgUnit.Id), color: COLORS[i % COLORS.length], items: [], cats: [], system: '', events: [], posted: '', syllabus: null, gradeError: '', calError: false,
  }));

  const from = new Date(now.getTime() - DAYS_BACK * 864e5); from.setHours(0, 0, 0, 0);
  const to = new Date(now.getTime() + DAYS_AHEAD * 864e5);
  const range = `startDateTime=${from.toISOString()}&endDateTime=${to.toISOString()}`;
  const val = (r, fallback) => (r.status === 'fulfilled' ? r.value : fallback);

  await Promise.all(courses.map(async (c) => {
    const base = `/d2l/api/le/${le}/${c.id}`;
    const kept = recent(slow.c[c.id]) ? slow.c[c.id] : null;
    const r = await Promise.allSettled([
      api(base + '/grades/values/myGradeValues/'), api(base + '/grades/'),
      kept ? kept.cats : api(base + '/grades/categories/'), kept ? { GradingSystem: kept.system } : api(base + '/grades/setup/'),
      api(base + '/calendar/events/myEvents/?' + range), api(base + '/grades/final/values/myGradeValue'),
      kept ? null : api(base + '/content/toc'),
    ]);
    c.items = E.buildItems(list(val(r[1], [])), list(val(r[0], [])));
    c.cats = list(val(r[2], []));
    c.system = (val(r[3], {}) || {}).GradingSystem || '';
    c.events = list(val(r[4], []));
    const fin = val(r[5], null);
    c.posted = fin && fin.DisplayedGrade ? String(fin.DisplayedGrade).trim() : '';
    c.syllabus = kept ? kept.syllabus : findSyllabus(val(r[6], null));
    /* A grade item in a category the saved copy has never heard of means the gradebook changed: ask again. */
    if (kept && c.items.some((it) => it.catId && !c.cats.some((k) => String(k.Id) === it.catId))) {
      try { c.cats = list(await api(base + '/grades/categories/')); kept.cats = null; } catch (_) { /* keep the saved copy */ }
    }
    if (!kept ? r[2].status === 'fulfilled' && r[3].status === 'fulfilled' && r[6].status === 'fulfilled' : !kept.cats) {
      const cats = c.cats.map((k) => ({ Id: k.Id, Name: k.Name, Weight: k.Weight == null ? null : k.Weight,
        NumberOfLowestToDrop: k.NumberOfLowestToDrop || 0, ExcludeFromFinalGrade: !!k.ExcludeFromFinalGrade }));
      slow.c[c.id] = { at: kept ? kept.at : Date.now(), system: c.system, cats, syllabus: c.syllabus };
    }
    /* A course that fails says so on its own card and never blanks the page. A 404 only means "nothing here". */
    const failed = (x) => x.status === 'rejected' && !(x.reason && x.reason.status === 404);
    if (failed(r[0])) {
      c.gradeError = r[0].reason && r[0].reason.status === 403 ? 'This course does not share its gradebook with students.'
        : 'Could not load grades for this course. Press Refresh to try again.';
    }
    c.calError = failed(r[4]);
  }));

  /* One row per piece of work: eLC emits separate start, end and due events. */
  const best = new Map();
  for (const c of courses) for (const e of c.events) {
    const type = (e.AssociatedEntity && e.AssociatedEntity.AssociatedEntityType) || '';
    const isContent = type.indexOf('Content') !== -1;
    let rank;
    if (e.EventType === 6) rank = 3;
    else if (e.EventType === 2 || e.EventType === 4 || isContent) continue;
    else rank = e.EventType === 3 ? 2 : 1;
    const when = new Date(e.EndDateTime || e.StartDateTime);
    if (isNaN(when)) continue;
    const kind = type.indexOf('Quiz') !== -1 ? 'Quiz' : type.indexOf('Dropbox') !== -1 ? 'Assignment'
      : type.indexOf('Discussion') !== -1 ? 'Discussion' : 'Event';
    let link = e.AssociatedEntity && e.AssociatedEntity.Link || e.CalendarEventViewUrl || '';
    try { if (new URL(link, location.href).origin !== location.origin) link = ''; } catch (_) { link = ''; }
    const title = String(e.Title || 'Untitled').trim();
    const key = c.id + '|' + title.toLowerCase();
    const prev = best.get(key);
    if (!prev || rank > prev.rank) {
      best.set(key, { key, rank, when, kind, link, title, course: c, done: false,
        folderId: kind === 'Assignment' ? e.AssociatedEntity.AssociatedEntityId : null });
    }
  }
  const events = [...best.values()].sort((a, b) => a.when - b.when);

  await Promise.all(events.filter((e) => e.folderId).map(async (e) => {
    const tag = e.course.id + '|' + e.folderId;
    if (slow.done[tag] && !force) { e.done = true; e.checked = true; return; }
    try {
      e.done = list(await api(`/d2l/api/le/${le}/${e.course.id}/dropbox/folders/${e.folderId}/submissions/mysubmissions/`)).length > 0;
      e.checked = true;
      if (e.done) slow.done[tag] = 1; else delete slow.done[tag];
    } catch (_) { /* unknown: never call it overdue on a failed check */ }
  }));
  const live = {};
  courses.forEach((c) => { live[c.id] = 1; });
  Object.keys(slow.c).forEach((id) => { if (!live[id]) delete slow.c[id]; });
  Object.keys(slow.done).forEach((k) => { if (!live[k.split('|')[0]]) delete slow.done[k]; });
  saveSlow();

  courses.forEach((c) => { delete c.events; });
  return { courses, events, now, user: String(me.Identifier || ''), api: { lp, le }, requests };
};

/* When the course list changes (a new term, or a dropped course), settings for courses that are gone are
   archived instead of carried forward or thrown away. They can be restored from the settings page. */
const rollover = (courses) => {
  const live = {};
  courses.forEach((c) => { live[c.id] = 1; store.names[c.id] = c.code; });
  const ids = {};
  [store.schemes, store.skip, store.credits].forEach((m) => Object.keys(m).forEach((id) => { if (!live[id]) ids[id] = 1; }));
  const gone = Object.keys(ids);
  if (gone.length) {
    const at = Date.now();
    gone.forEach((id) => {
      if (store.schemes[id]) store.archive.push({ id, code: store.names[id] || 'Course ' + id, at, scheme: store.schemes[id], credits: store.credits[id], skip: store.skip[id] });
      delete store.schemes[id]; delete store.skip[id]; delete store.credits[id];
    });
    const lost = gone.filter((id) => store.archive.some((a) => a.id === id && a.at === at)).map((id) => store.names[id] || 'a course');
    if (store.extra.length) { store.archive.push({ id: 'extra', code: 'Courses not on eLC', at, extra: store.extra }); store.extra = []; }
    store.archive = store.archive.slice(-40);
    if (lost.length) {
      store.banner = 0;
      store.notice = 'Your course list changed. Syllabus weights for ' + lost.join(', ') + ' were archived, not deleted. You can restore them under Back up or restore settings.';
    }
  }
  Object.keys(store.names).forEach((id) => { if (!live[id] && !store.archive.some((a) => a.id === id)) delete store.names[id]; });
  Object.keys(store.hidden).forEach((k) => { if (!live[k.split('|')[0]]) delete store.hidden[k]; });
};

/* Remember a fingerprint of each posted grade so a new or changed one can be flagged for a day.
   The first time a course is seen nothing is flagged: everything would be "new". */
const NEW_MS = 24 * 36e5;
const markNew = (courses, now) => {
  const print = (text) => { let n = 2166136261; for (let i = 0; i < text.length; i++) { n ^= text.charCodeAt(i); n = Math.imul(n, 16777619); } return (n >>> 0).toString(36); };
  const t = now.getTime(), next = {};
  courses.forEach((c) => {
    const before = store.seen[c.id], mine = next[c.id] = {};
    c.fresh = {};
    const note = (id, text) => {
      const sig = print(id + '|' + text), was = before && before[id];
      const entry = !was ? [sig, before ? t : 0, 0] : was[0] !== sig ? [sig, t, 1] : was;
      mine[id] = entry;
      if (entry[1] && t - entry[1] < NEW_MS) c.fresh[id] = entry[2] ? 'changed' : 'new';
    };
    c.items.forEach((it) => { if (it.score || it.shown) note(it.id, it.score ? it.score.num + '/' + it.score.den : it.shown); });
    if (c.posted) note('final', c.posted);
  });
  store.seen = next;
};

/* Last results, kept for this tab only and only shown back to the same signed-in user. Gone when the tab closes. */
const putCache = (d) => {
  try {
    sessionStorage.setItem(CACHE, JSON.stringify({ user: d.user, at: d.now.getTime(), api: d.api, courses: d.courses,
      events: d.events.map((e) => Object.assign({}, e, { course: e.course.id, when: e.when.getTime() })) }));
  } catch (_) { /* storage blocked or full */ }
};
const getCache = (user) => {
  try {
    const c = JSON.parse(sessionStorage.getItem(CACHE));
    if (!user || !c || c.user !== user || Date.now() - c.at > 12 * 36e5) return null;
    const byId = {};
    c.courses.forEach((x) => { byId[x.id] = x; });
    return { user, api: c.api, now: new Date(), at: c.at, courses: c.courses,
      events: c.events.filter((e) => byId[e.course]).map((e) => Object.assign(e, { course: byId[e.course], when: new Date(e.when) })) };
  } catch (_) { return null; }
};

/* ---------- syllabus text, for the AI prompt ---------- */

const unzipEntry = async (buf, wanted) => {
  const dv = new DataView(buf.buffer);
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Could not open the file.');
  const n = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  for (let i = 0; i < n; i++) {
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), at = dv.getUint32(p + 42, true);
    if (new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nl)) === wanted) {
      const start = at + 30 + dv.getUint16(at + 26, true) + dv.getUint16(at + 28, true);
      const raw = buf.subarray(start, start + size);
      if (method === 0) return new TextDecoder().decode(raw);
      const out = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
      return new TextDecoder().decode(out);
    }
    p += 46 + nl + el + cl;
  }
  throw new Error('Could not read the file.');
};

const syllabusText = async (c) => {
  const url = c.syllabus && c.syllabus.url;
  if (!url || url.indexOf('/content/') !== 0) throw new Error('No syllabus file found in this course.');
  let safe = url;
  try { safe = encodeURI(decodeURI(url)); } catch (_) { safe = encodeURI(url); }
  const ext = (url.split('?')[0].split('.').pop() || '').toLowerCase();
  const res = await readOnly(safe, null, 30000);
  if (!res.ok) throw new Error('Could not open the syllabus file.');
  let text;
  if (ext === 'pdf') {
    const lib = await import(PDFJS + 'pdf.min.mjs');
    lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
    const doc = await lib.getDocument({ data: new Uint8Array(await res.arrayBuffer()) }).promise;
    text = '';
    for (let n = 1; n <= Math.min(doc.numPages, 40); n++) {
      let lastY = null;
      for (const it of (await (await doc.getPage(n)).getTextContent()).items) {
        const y = it.transform ? it.transform[5] : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) text += '\n';
        text += it.str + ' ';
        lastY = y;
      }
      text += '\n\n';
    }
  } else if (ext === 'docx') {
    const xml = await unzipEntry(new Uint8Array(await res.arrayBuffer()), 'word/document.xml');
    text = xml.replace(/<\/w:p>/g, '\n').replace(/<\/w:tc>/g, ' | ').replace(/<w:tab\/>/g, '\t').replace(/<[^>]+>/g, '');
  } else if (ext === 'html' || ext === 'htm' || ext === 'txt') {
    text = (await res.text()).replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<[^>]+>/g, ' ');
  } else {
    throw new Error('Dawgboard cannot read .' + ext + ' files.');
  }
  text = text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");
  return text.replace(/[ \t]+/g, ' ').replace(/\n\s*\n\s*\n+/g, '\n\n').trim().slice(0, 40000);
};

const buildPrompt = (c, text) => [
  'You are setting up a grade calculator for one college course. Read the syllabus text below and work out exactly how the final grade is calculated.',
  'Reply with ONLY a JSON object, no commentary, in this shape:',
  '{"unit":"pct","scale":[[93,"A"],[90,"A-"]],"notes":"","parts":[{"name":"Exams","weight":45,"source":"Exams: 45%","cats":[],"items":[],"drop":0,"count":3,"bonus":false}],"rules":[]}',
  'Rules:',
  '- unit is "pct" when the syllabus gives percentages (weights should total 100), or "pts" when it gives points (weight is the points for that part).',
  '- One part per graded component. If a component has pieces with their own weights, make each piece its own part.',
  '- cats: category ids from the gradebook list whose items all belong to the part. items: ids of individual items that belong to the part. Copy ids exactly. Leave both empty when nothing in the gradebook matches yet.',
  '- count: how many graded items the part will have by the end of the term, or 0 if unknown. drop: how many of the lowest scores are dropped.',
  '- bonus: true for extra credit that adds to the total.',
  '- scale: the letter grade cutoffs from the syllabus, highest first.',
  '- source: for each part, the exact words from the syllabus that give its weight, copied character for character and kept under 120 characters.',
  '- rules: policies that link two parts, each written as {"type":"...","from":"<part name>","to":"<part name>"}. Use "replace_lowest" when the from part replaces the lowest score in the to part if it is higher, such as a final replacing the lowest exam. Use "average_lowest" when it is averaged with that lowest score. Use "shift_weight" when a missed from part moves its weight to the to part. A part that only feeds a rule and has no weight of its own gets weight 0. Leave rules empty when there are none.',
  '- notes: one short sentence on any rule this format still cannot express, otherwise empty.',
  '',
  'Course: ' + c.code + ' ' + c.title,
  'Gradebook categories (id | name):',
  c.cats.length ? c.cats.map((k) => k.Id + ' | ' + k.Name).join('\n') : '(none)',
  'Gradebook items (id | name | category id | max points):',
  c.items.length ? c.items.map((it) => [it.id, it.name, it.catId || '-', it.max == null ? '-' : it.max].join(' | ')).join('\n') : '(none)',
  '',
  'Syllabus text:',
  text || '(Dawgboard could not read the syllabus file. Paste or attach the syllabus here.)',
].join('\n');

/* Only the parts of a syllabus that talk about grading: a smaller prompt, and less of the syllabus leaves the browser. */
const GRADING = /grading|grade scale|final grade|percent|\d\s?%|points|weight|drop|extra credit|bonus|curve|credit hours?|credits/gi;
const excerpt = (text) => {
  const spans = [];
  let m;
  GRADING.lastIndex = 0;
  while ((m = GRADING.exec(text))) {
    const a = Math.max(0, m.index - 250), b = Math.min(text.length, m.index + 400);
    if (spans.length && a <= spans[spans.length - 1][1]) spans[spans.length - 1][1] = b; else spans.push([a, b]);
  }
  const out = spans.map((x) => text.slice(x[0], x[1]).trim()).join('\n[...]\n');
  return (out.length >= 300 ? out : text).slice(0, 7000);
};

const buildSetupPrompt = (rows) => [
  'You are setting up a grade calculator for a college student. For each course below, read the syllabus excerpt and work out exactly how the final grade is calculated.',
  'Reply with ONLY one JSON object and no commentary. Use each course id exactly as given as a key:',
  '{"<course id>":{"credits":3,"unit":"pct","scale":[[93,"A"],[90,"A-"]],"notes":"","parts":[{"name":"Exams","weight":45,"source":"Exams: 45%","cats":[],"items":[],"drop":0,"count":3,"bonus":false}],"rules":[]}}',
  'Rules:',
  '- credits: the course credit hours if the syllabus states them, otherwise leave it out.',
  '- unit is "pct" when the syllabus gives percentages (weights should total 100), or "pts" when it gives points (weight is the points for that part).',
  '- One part per graded component. If a component has pieces with their own weights, make each piece its own part.',
  '- cats: category ids from that course\'s gradebook list whose items all belong to the part. items: ids of individual items that belong to the part. Copy ids exactly. Leave both empty when nothing in the gradebook matches yet.',
  '- count: how many graded items the part will have by the end of the term, or 0 if unknown. drop: how many of the lowest scores are dropped.',
  '- bonus: true for extra credit that adds to the total.',
  '- scale: the letter grade cutoffs from the syllabus, highest first.',
  '- source: for each part, the exact words from the syllabus that give its weight, copied character for character and kept under 120 characters.',
  '- rules: policies that link two parts, each written as {"type":"...","from":"<part name>","to":"<part name>"}. Use "replace_lowest" when the from part replaces the lowest score in the to part if it is higher, such as a final replacing the lowest exam. Use "average_lowest" when it is averaged with that lowest score. Use "shift_weight" when a missed from part moves its weight to the to part. A part that only feeds a rule and has no weight of its own gets weight 0. Leave rules empty when there are none.',
  '- notes: one short sentence on any rule this format still cannot express, otherwise empty.',
  '- If a course has no syllabus text and nothing attached for it, leave that course out.',
  '',
].concat(rows.map((r) => [
  '=== COURSE ' + r.c.id + ': ' + r.c.code + ' ' + r.c.title + ' ===',
  'Gradebook categories (id | name):',
  r.c.cats.length ? r.c.cats.map((k) => k.Id + ' | ' + k.Name).join('\n') : '(none)',
  'Gradebook items (id | name | category id | max points):',
  r.c.items.length ? r.c.items.map((it) => [it.id, it.name, it.catId || '-', it.max == null ? '-' : it.max].join(' | ')).join('\n') : '(none)',
  'Syllabus excerpt:',
  r.text || '(No syllabus text could be read for this course. If you have the syllabus, paste or attach it here.)',
  '',
].join('\n'))).join('\n');

const ruleText = (scheme, r) => {
  const name = (id) => (scheme.parts.find((p) => p.id === id) || {}).name || 'a removed part';
  return r.type === 'replace_lowest' ? name(r.from) + ' replaces your lowest score in ' + name(r.to) + ' if it is higher.'
    : r.type === 'average_lowest' ? name(r.from) + ' is averaged with your lowest score in ' + name(r.to) + '.'
    : 'If ' + name(r.from) + ' has no score, its weight moves to ' + name(r.to) + '.';
};

/* One line per rule, with "if missed" rules that share a target folded into a single sentence. */
const ruleLines = (scheme) => {
  const name = (id) => (scheme.parts.find((p) => p.id === id) || {}).name || 'a removed part';
  const lines = [], shifts = {};
  (scheme.rules || []).forEach((r) => {
    if (r.type !== 'shift_weight') lines.push(ruleText(scheme, r));
    else (shifts[r.to] = shifts[r.to] || []).push(name(r.from));
  });
  Object.keys(shifts).forEach((to) => {
    const from = shifts[to];
    const list = from.length > 1 ? from.slice(0, -1).join(', ') + ' or ' + from[from.length - 1] : from[0];
    lines.push('If ' + list + ' has no score, its weight moves to ' + name(to) + '.');
  });
  return lines;
};

/* ---------- main view ---------- */

const dayStart = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const dayGap = (when, now) => Math.round((dayStart(when) - dayStart(now)) / 864e5);
const groupOf = (when, now) => {
  const days = dayGap(when, now);
  return days <= 0 ? 'Today' : days === 1 ? 'Tomorrow' : days < 7 ? 'This Week' : 'Later';
};
const relative = (when, now) => {
  const ms = when - now;
  if (ms < 0) { const d = -dayGap(when, now); return d <= 0 ? 'Past due' : d + (d === 1 ? ' day late' : ' days late'); }
  const min = Math.round(ms / 6e4);
  if (min < 60) return 'in ' + min + ' min';
  const hr = Math.round(min / 60);
  if (hr < 24) return 'in ' + hr + ' hr';
  const d = dayGap(when, now);
  return 'in ' + d + (d === 1 ? ' day' : ' days');
};
const timeText = (when, group) => {
  const t = when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (group === 'Today' || group === 'Tomorrow') return t;
  return when.toLocaleDateString([], group === 'This Week' ? { weekday: 'short' } : { month: 'short', day: 'numeric' }) + ', ' + t;
};

const eventRow = (e, group, now) => {
  const past = e.when < now;
  const late = group === 'Overdue';
  const soon = !e.done && !past && e.when - now < 24 * 36e5;
  const cls = 'row' + (e.done ? ' done' : late ? ' late' : soon ? ' soon' : '');
  const title = h('div', { class: 'title', title: e.title }, e.title);
  return h('div', { class: cls },
    h('span', { class: 'bar', style: 'background:var(' + (group === 'Later' ? '--later' : '--red') + ')' }),
    h('div', { class: 'main' }, e.link ? h('a', { href: e.link }, title) : title,
      h('div', { class: 'meta' }, e.course.code + ' · ' + e.kind)),
    h('div', { class: 'when' }, h('div', { class: 't' }, timeText(e.when, group)),
      h('div', { class: 'r' }, e.done ? '✓ Submitted' : relative(e.when, now))),
    late && h('button', { type: 'button', class: 'mini', title: 'Hide this from Overdue',
      onclick: () => { store.hidden[e.key] = 1; save(); render(); } }, 'Hide'));
};

const courseCard = (c) => {
  const scheme = schemeFor(c);
  const skip = store.skip[c.id] || [];
  const r = E.compute(scheme, c.items, { skip, whatIf: whatIf[c.id] });
  c.letter = isLetter(c.posted) ? c.posted : r.pct == null ? '' : (r.projected ? r.projected.letter : r.letter);
  /* A posted zero might be a real zero or a placeholder. Show both outcomes instead of picking one. */
  const zeroIds = r.zeros.map((z) => z.id);
  const alt = zeroIds.length ? E.compute(scheme, c.items, { skip: skip.concat(zeroIds), whatIf: whatIf[c.id] }) : null;
  const ranged = !!alt && alt.pct != null && r.pct != null && Math.abs(alt.pct - r.pct) >= 0.05;
  c.letterAlt = isLetter(c.posted) || !ranged ? c.letter : (alt.projected ? alt.projected.letter : alt.letter);
  const unit = r.unit === 'pts' ? ' pts' : '%';
  const auto = scheme.source === 'auto';
  /* eLC's own course grade, when the instructor has released one, checked against ours. What-if scores are left out. */
  const gap = c.posted ? E.disagree(c.posted, ranged ? [r, alt] : [r], 1) : null;
  const toggleSkip = (id) => {
    const set = new Set(store.skip[c.id] || []);
    if (set.has(id)) set.delete(id); else set.add(id);
    store.skip[c.id] = [...set]; save(); render();
  };

  const partRows = r.parts.filter((p) => !(auto && p.score == null && !p.bonus)).map((p) => {
    if (p.bonus) return h('div', { class: 'item' }, h('span', { class: 'n' }, p.name), h('span', { class: 'v' }, h('b', null, '+' + trim(p.earned) + (r.unit === 'pts' ? ' pts' : '%'))));
    const guess = (whatIf[c.id] || {})[p.id];
    const input = !auto && p.remaining > 0 && h('input', { class: 'wi', type: 'number', min: '0', max: '150', step: 'any', placeholder: 'What if %',
      value: guess == null ? null : String(guess), 'aria-label': 'What-if score for ' + p.name,
      onchange: (ev) => {
        const v = parseFloat(ev.target.value);
        whatIf[c.id] = whatIf[c.id] || {};
        if (isFinite(v)) whatIf[c.id][p.id] = v; else delete whatIf[c.id][p.id];
        render();
      } });
    const partial = p.score != null && p.frac < 0.999 ? ' (' + Math.round(p.frac * 100) + '% graded)' : '';
    return h('div', { class: 'item' }, h('span', { class: 'n', title: p.name }, p.name + partial),
      h('span', { class: 'v' }, input, p.weight ? trim(p.weight) + (p.dyn ? ' pts' : unit) : 'rule only', h('b', null, p.score == null ? '–' : one(p.score * 100))));
  });

  const newCount = Object.keys(c.fresh || {}).length;
  const lines = [];
  if ((c.fresh || {}).final) lines.push(h('p', { class: 'hint good' }, 'Your final grade was just posted.'));
  if (c.gradeError) lines.push(h('p', { class: 'hint warn' }, c.gradeError));
  if (r.left) {
    const t = r.targets.map((x) => x.need <= 0 ? x.letter + ' is locked in' : x.letter + ' needs ' + Math.ceil(x.need) + '%');
    lines.push(h('p', { class: 'hint' }, 'Still to come: ' + trim(r.left) + unit + (t.length ? '. ' + t.join(', ') + ' on it.' : '.')));
  }
  if (r.projected) {
    lines.push(h('p', { class: 'hint good' }, 'With your what-if scores: ' + one(r.projected.pct) + ' (' + r.projected.letter + ')'));
    r.projected.notes.filter((n) => r.notes.indexOf(n) === -1).forEach((n) => lines.push(h('p', { class: 'hint' }, 'In that case: ' + n)));
  }
  r.notes.forEach((n) => lines.push(h('p', { class: 'hint good' }, n)));
  ruleLines(scheme).forEach((x) => lines.push(h('p', { class: 'hint' }, 'Rule: ' + x)));
  if (!auto && r.pct != null && r.share < 0.3) {
    lines.push(h('p', { class: 'hint' }, 'Based on only ' + Math.max(1, Math.round(r.share * 100)) + '% of the course so far, so expect this to move.'));
  }
  r.guessed.forEach((g) => lines.push(h('p', { class: 'hint' }, '\u201c' + g.name + '\u201d was placed in ' + g.part + ' by its name. Use Edit weights if that is wrong.')));
  r.zeros.forEach((z) => lines.push(h('p', { class: 'hint warn' }, 'Includes a 0 on ' + z.name + (ranged ? '. If that is a placeholder: ' + one(alt.pct) + ' (' + alt.letter + ').' : ''),
    h('button', { type: 'button', class: 'mini', onclick: () => toggleSkip(z.id) }, 'Exclude'))));
  if (scheme.notes) lines.push(h('p', { class: 'hint' }, scheme.notes));
  if (r.unassigned.length) lines.push(h('p', { class: 'hint' }, 'Not counted: ' + r.unassigned.map((u) => u.name).join(', ')));
  if (gap) {
    lines.unshift(h('p', { class: 'hint warn' }, 'eLC shows ' + c.posted + ' as your course grade, but ' + (auto ? 'this estimate gives ' : 'your syllabus weights give ') + one(r.pct) + ' (' + r.letter + '). '
      + (auto ? 'Set up syllabus weights to see which is right.' : 'Check Edit weights against the syllabus, or ask your instructor which is right.')));
  } else if (c.posted) lines.push(h('p', { class: 'hint good' }, 'Posted by your instructor: ' + c.posted + (r.pct == null ? '' : '. That matches.')));

  const shown = c.items.filter((it) => it.score || it.shown);
  const posted = shown.length ? shown.map((it) => {
    const off = skip.indexOf(it.id) !== -1;
    const cells = it.score ? [trim(it.score.num) + ' / ' + trim(it.score.den), h('b', null, one(it.score.num / it.score.den * 100))] : [h('b', null, it.shown)];
    const flag = (c.fresh || {})[it.id];
    return h('div', { class: 'item' + (off ? ' off' : '') }, h('span', { class: 'n', title: it.name }, it.name, flag && h('span', { class: 'pill' }, flag === 'changed' ? 'Updated' : 'New')),
      h('span', { class: 'v' }, cells, it.score && h('button', { type: 'button', class: 'mini', onclick: () => toggleSkip(it.id) }, off ? 'Include' : 'Exclude')));
  }) : h('div', { class: 'empty' }, 'No grades posted yet.');

  const details = h('details', { open: openCards.has(c.id) },
    h('summary', null,
      h('span', { class: 'dot', style: 'background:' + c.color }),
      h('div', { class: 'main' }, h('div', { class: 'title' }, c.code, newCount > 0 && h('span', { class: 'pill' }, newCount + ' new'), gap && h('span', { class: 'pill' }, 'Check')), c.title && h('div', { class: 'meta' }, c.title)),
      h('div', null, h('div', { class: 'pct', style: 'color:' + c.color }, r.pct == null ? '–' : ranged ? Math.round(Math.min(r.pct, alt.pct) * 10) / 10 + '–' + one(Math.max(r.pct, alt.pct)) : one(r.pct)),
        h('div', { class: 'tag' }, r.pct == null ? shown.length + ' items' : (ranged && alt.letter !== r.letter ? r.letter + ' to ' + alt.letter : r.letter) + ' · ' + (auto ? 'Estimate' : 'Syllabus'))),
      h('span', { class: 'chev', 'aria-hidden': 'true' }, '›')),
    h('div', { class: 'items' },
      h('div', { class: 'sub' }, auto ? 'Gradebook totals' : 'Syllabus weights'), partRows, lines,
      h('div', { class: 'tools' },
        h('button', { type: 'button', onclick: () => openEditor(c) }, auto ? 'Set up syllabus weights' : 'Edit weights'),
        c.syllabus && h('a', { href: '/d2l/le/content/' + c.id + '/viewContent/' + c.syllabus.id + '/View' }, 'Open syllabus'))),
    h('div', { class: 'items' }, h('div', { class: 'sub' }, 'Posted grades'), posted));
  details.addEventListener('toggle', () => { if (details.open) openCards.add(c.id); else openCards.delete(c.id); });
  return h('div', { class: 'card' }, details);
};

/* Projected semester GPA on UGA's 4.0 scale, from each course's current (or what-if) letter. */
const gpaCard = (courses) => {
  const again = () => { save(); render(); };
  const credits = (v) => { const n = parseFloat(v); return isFinite(n) && n >= 0 ? n : DEFAULT_CREDITS; };
  let points = 0, pointsAlt = 0, hours = 0, counted = 0;
  const add = (letter, cr, other) => {
    if (!isLetter(letter) || !(cr > 0)) return;
    points += GPA[letter] * cr; hours += cr; counted++;
    pointsAlt += GPA[isLetter(other) ? other : letter] * cr;
  };
  const rows = courses.map((c) => {
    const cr = store.credits[c.id] == null ? DEFAULT_CREDITS : store.credits[c.id];
    add(c.letter, cr, c.letterAlt);
    return h('div', { class: 'item' }, h('span', { class: 'n' }, c.code),
      h('span', { class: 'v' }, isLetter(c.letter) ? [c.letter, h('b', null, GPA[c.letter].toFixed(1))] : 'No grade yet',
        h('input', { class: 'cr', type: 'number', min: '0', max: '12', step: '0.5', value: String(cr), title: 'Credit hours',
          'aria-label': 'Credit hours for ' + c.code, onchange: (e) => { store.credits[c.id] = credits(e.target.value); again(); } })));
  });
  store.extra.forEach((x, i) => {
    add(x.letter, x.credits);
    const sel = h('select', { class: 'lt', 'aria-label': 'Expected grade', onchange: (e) => { x.letter = e.target.value; again(); } },
      Object.keys(GPA).map((k) => h('option', { value: k }, k)));
    sel.value = x.letter;
    rows.push(h('div', { class: 'item' },
      h('input', { class: 'nm', type: 'text', value: x.name, 'aria-label': 'Course name', onchange: (e) => { x.name = e.target.value.slice(0, 40); again(); } }),
      h('span', { class: 'v' }, sel, h('b', null, GPA[x.letter].toFixed(1)),
        h('input', { class: 'cr', type: 'number', min: '0', max: '12', step: '0.5', value: String(x.credits), title: 'Credit hours',
          'aria-label': 'Credit hours for ' + x.name, onchange: (e) => { x.credits = credits(e.target.value); again(); } }),
        h('button', { type: 'button', class: 'mini danger', 'aria-label': 'Remove ' + x.name, onclick: () => { store.extra.splice(i, 1); again(); } }, '×'))));
  });
  const details = h('details', { open: openCards.has('gpa') },
    h('summary', null,
      h('div', { class: 'main' }, h('div', { class: 'title' }, 'Semester GPA'),
        h('div', { class: 'meta' }, counted ? counted + (counted === 1 ? ' course, ' : ' courses, ') + trim(hours) + ' credit hours' : 'No graded courses yet')),
      h('div', null, h('div', { class: 'pct' }, !hours ? '–' : Math.abs(pointsAlt - points) < 0.001 ? (points / hours).toFixed(2)
        : (Math.min(points, pointsAlt) / hours).toFixed(2) + '–' + (Math.max(points, pointsAlt) / hours).toFixed(2)), h('div', { class: 'tag' }, 'Projected')),
      h('span', { class: 'chev', 'aria-hidden': 'true' }, '›')),
    h('div', { class: 'items' },
      h('div', { class: 'sub' }, 'Grade, points, credit hours'), rows,
      h('div', { class: 'tools' }, h('button', { type: 'button', onclick: () => {
        store.extra.push({ name: 'Other course', letter: 'A', credits: DEFAULT_CREDITS }); openCards.add('gpa'); again(); } }, 'Add a course not on eLC')),
      h('p', { class: 'hint' }, 'Uses each course’s current letter, or its what-if result, on UGA’s 4.0 scale. Credit hours default to 3; change any that differ.')));
  details.addEventListener('toggle', () => { if (details.open) openCards.add('gpa'); else openCards.delete('gpa'); });
  return h('div', { class: 'card gpa' }, details);
};

const render = () => {
  if (setup) return renderSetup();
  if (settings) return renderSettings();
  if (editing) return renderEditor();
  const { courses, events, now } = data;
  const overdue = events.filter((e) => e.checked && !e.done && e.when < now && !store.hidden[e.key]);
  const today0 = dayStart(now);
  const current = events.filter((e) => e.when >= today0 && overdue.indexOf(e) === -1);
  const open = current.filter((e) => !e.done && e.when >= now);
  const nToday = open.filter((e) => groupOf(e.when, now) === 'Today').length;
  const nWeek = open.filter((e) => dayGap(e.when, now) < 7).length;
  const bits = [];
  if (overdue.length) bits.push(overdue.length + ' overdue');
  if (nToday) bits.push(nToday + ' due today');
  if (nWeek) bits.push(nWeek + ' due this week');
  const nNew = courses.reduce((n, c) => n + Object.keys(c.fresh || {}).length, 0);
  if (nNew) bits.push(nNew + (nNew === 1 ? ' new grade' : ' new grades'));
  summary.textContent = (bits.length ? bits.join(', ') : 'Nothing due. Enjoy it.') + (status ? ' \u00b7 ' + status : '');

  const upcoming = h('section', null, h('h2', null, 'Upcoming'));
  if (overdue.length) {
    upcoming.append(h('h3', { class: 'alert' }, 'Overdue'), h('div', { class: 'card' }, overdue.map((e) => eventRow(e, 'Overdue', now))));
  }
  if (!current.length && !overdue.length) {
    upcoming.append(h('div', { class: 'card' }, h('div', { class: 'empty' }, 'Nothing on the calendar for the next ' + DAYS_AHEAD + ' days.')));
  }
  for (const name of ['Today', 'Tomorrow', 'This Week', 'Later']) {
    const rows = current.filter((e) => groupOf(e.when, now) === name);
    if (rows.length) upcoming.append(h('h3', null, name), h('div', { class: 'card' }, rows.map((e) => eventRow(e, name, now))));
  }

  const noDates = courses.filter((c) => c.calError).map((c) => c.code);
  if (noDates.length) upcoming.append(h('p', { class: 'note' }, 'Could not load due dates for ' + noDates.join(', ') + '. Press Refresh to try again.'));

  const grades = h('section', null, h('h2', null, 'Grades'));
  if (store.notice) {
    grades.append(h('div', { class: 'card pad' }, h('p', { style: 'color:var(--text)' }, store.notice),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'primary', onclick: () => { store.notice = ''; save(); render(); } }, 'OK'))));
  }
  const estimates = courses.filter((c) => c.items.length && schemeFor(c).source === 'auto').length;
  if (estimates && !store.banner) {
    grades.append(h('div', { class: 'card pad' },
      h('p', { class: 'lead' }, 'Get your real grades'),
      h('p', null, estimates + (estimates === 1 ? ' course is an estimate.' : ' courses are estimates.') + ' Set up syllabus weights for all of them with one copy and paste.'),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'primary', onclick: openSetup }, 'Set up my courses'),
        h('button', { type: 'button', onclick: () => { store.banner = 1; save(); render(); } }, 'Not now'))));
  }
  if (!courses.length) grades.append(h('div', { class: 'card' }, h('div', { class: 'empty' }, 'No current courses found.')));
  const cards = courses.map(courseCard);
  grades.append(gpaCard(courses), ...cards);
  grades.append(
    h('p', { class: 'note' }, 'Standing counts graded work only. "Syllabus" uses weights you saved; "Estimate" adds up the gradebook and can differ from your official grade.'),
    h('p', { class: 'note' }, 'Dawgboard ' + VERSION + (CHANNEL === 'beta' ? ' beta' : '') + '. Not affiliated with UGA or D2L. Your data stays in this browser.'),
    h('div', { class: 'tools', style: 'padding-left:16px' },
      h('button', { type: 'button', onclick: openSetup }, 'Set up courses from syllabi'),
      h('button', { type: 'button', onclick: () => { settings = { box: '', msg: '' }; render(); } }, 'Back up or restore settings')));

  body.replaceChildren(h('div', { class: 'grid' }, upcoming, grades));
};

/* ---------- weights editor ---------- */

const openEditor = (c) => {
  const draft = JSON.parse(JSON.stringify(schemeFor(c)));
  if (draft.source === 'auto') {
    /* Freeze the gradebook guess into editable weights. */
    const r = E.compute(draft, c.items, {});
    draft.parts.forEach((p) => { const row = r.parts.find((x) => x.id === p.id); if (p.dyn && row) p.weight = Math.round(row.weight * 100) / 100; delete p.dyn; });
    draft.source = 'syllabus';
  }
  editing = { c, draft, box: '', msg: '' };
  render();
};

const renderEditor = () => {
  const ed = editing, c = ed.c, d = ed.draft;
  summary.textContent = 'Editing weights for ' + c.code;
  const redraw = (msg) => { ed.msg = msg || ''; renderEditor(); };
  const close = () => { editing = null; render(); };
  const num = (v) => Math.max(0, parseFloat(v) || 0);

  const box = h('textarea', { 'aria-label': 'Transfer box', placeholder: 'Paste weights here, or use the buttons above to fill this box.',
    oninput: (e) => { ed.box = e.target.value; } });
  box.value = ed.box;

  const makePrompt = async () => {
    redraw('Reading the syllabus…');
    let text = '', note = 'Prompt ready. Copy it into any AI chat, then paste the reply back here and press Apply.';
    try { text = await syllabusText(c); } catch (e) { note = e.message + ' The prompt asks you to attach the syllabus yourself.'; }
    if (editing !== ed) return;
    ed.box = buildPrompt(c, text);
    redraw(note);
  };
  const applyBox = () => {
    try {
      const a = ed.box.indexOf('{'), b = ed.box.lastIndexOf('}');
      if (a < 0 || b <= a) throw new Error('No weights found in the box.');
      const obj = JSON.parse(ed.box.slice(a, b + 1));
      ed.draft = E.validate(obj.scheme || obj);
      redraw('Applied. Check the parts below, then press Save.');
    } catch (e) { redraw(e instanceof SyntaxError ? 'That text is not valid weights. Paste the whole reply.' : e.message); }
  };
  const copyBox = async () => {
    try { await navigator.clipboard.writeText(ed.box); redraw('Copied.'); }
    catch (_) { box.focus(); box.select(); redraw('Press Cmd+C to copy.'); }
  };

  const partRow = (p, i) => {
    const bind = (key, parse) => (e) => { p[key] = parse(e.target.value); };
    return h('div', { class: 'prow' },
      h('input', { type: 'text', value: p.name, 'aria-label': 'Part name', oninput: bind('name', String) }),
      h('input', { type: 'number', min: '0', step: 'any', value: String(p.weight || 0), 'aria-label': 'Weight', oninput: bind('weight', num) }),
      h('input', { type: 'number', min: '0', step: '1', value: String(p.drop || 0), 'aria-label': 'Lowest dropped', oninput: bind('drop', num) }),
      h('input', { type: 'number', min: '0', step: '1', value: String(p.count || 0), 'aria-label': 'Number of items', oninput: bind('count', num) }),
      h('input', { type: 'checkbox', checked: !!p.bonus, 'aria-label': 'Extra credit', onchange: (e) => { p.bonus = e.target.checked; } }),
      h('button', { type: 'button', class: 'danger', title: 'Remove part', 'aria-label': 'Remove ' + p.name,
        onclick: () => { d.parts.splice(i, 1); Object.keys(d.assign).forEach((k) => { if (d.assign[k] === p.id) delete d.assign[k]; });
          d.rules = (d.rules || []).filter((x) => x.from !== p.id && x.to !== p.id); redraw(); } }, '×'));
  };

  const itemRow = (it) => {
    const sel = h('select', { 'aria-label': 'Part for ' + it.name,
      onchange: (e) => { d.assign[it.id] = e.target.value; } },
      h('option', { value: '' }, 'Not counted'), d.parts.map((p) => h('option', { value: p.id }, p.name)));
    const cur = E.partOf(d, it);
    sel.value = cur && cur !== '__extra' ? cur : '';
    return h('div', { class: 'irow' },
      h('span', { title: it.name }, it.name, it.score && h('small', null, trim(it.score.num) + ' / ' + trim(it.score.den))), sel);
  };

  d.rules = d.rules || [];
  const normal = d.parts.filter((p) => !p.bonus);
  const pick = (value, options, set, label) => {
    const el = h('select', { 'aria-label': label, onchange: (e) => { set(e.target.value); redraw(); } }, options.map((o) => h('option', { value: o[0] }, o[1])));
    el.value = value;
    return el;
  };
  const ruleRow = (rule, i) => h('div', { class: 'rrow' },
    pick(rule.from, normal.map((p) => [p.id, p.name]), (v) => { rule.from = v; }, 'Part the rule reads'),
    pick(rule.type, [['replace_lowest', 'replaces lowest in'], ['average_lowest', 'averages with lowest in'], ['shift_weight', 'if no score, weight goes to']], (v) => { rule.type = v; }, 'What the rule does'),
    pick(rule.to, normal.map((p) => [p.id, p.name]), (v) => { rule.to = v; }, 'Part the rule changes'),
    h('button', { type: 'button', class: 'danger', title: 'Remove rule', 'aria-label': 'Remove rule', onclick: () => { d.rules.splice(i, 1); redraw(); } }, '\u00d7'));
  const total = d.parts.filter((p) => !p.bonus).reduce((a, p) => a + (p.weight || 0), 0);
  const unitSel = h('select', { onchange: (e) => { d.unit = e.target.value; redraw(); } },
    h('option', { value: 'pct' }, 'Percentages'), h('option', { value: 'pts' }, 'Points'));
  unitSel.value = d.unit;

  body.replaceChildren(h('div', null,
    h('div', { class: 'top', style: 'margin-bottom:16px' },
      h('h2', { style: 'margin:0' }, c.code + ' weights'),
      h('div', { class: 'actions' },
        h('button', { type: 'button', onclick: close }, 'Cancel'),
        h('button', { type: 'button', class: 'primary', onclick: () => {
          try { store.schemes[c.id] = E.validate(d); save(); delete whatIf[c.id]; openCards.add(c.id); close(); }
          catch (e) { redraw(e.message); }
        } }, 'Save'))),
    h('div', { class: 'grid' },
      h('section', null,
        h('h3', null, 'Read from syllabus or share'),
        h('div', { class: 'card pad' },
          h('p', null, 'Build a prompt from your syllabus for any AI chat, or swap weights with a classmate in the same section.'),
          h('div', { class: 'actions' },
            h('button', { type: 'button', onclick: makePrompt }, 'Build AI prompt'),
            h('button', { type: 'button', onclick: () => { ed.box = JSON.stringify({ dawgboard: 1, course: c.code, courseId: c.id, scheme: d }, null, 1); redraw('Send this text to a classmate. They paste it here and press Apply.'); } }, 'Export weights'),
            h('button', { type: 'button', onclick: copyBox }, 'Copy box'),
            h('button', { type: 'button', class: 'primary', onclick: applyBox }, 'Apply'),
            h('button', { type: 'button', class: 'danger', onclick: () => { delete store.schemes[c.id]; delete store.skip[c.id]; save(); close(); } }, 'Reset')),
          h('div', { style: 'margin-top:12px' }, box),
          ed.msg && h('p', { class: 'msg', role: 'status' }, ed.msg)),
        h('h3', null, 'Grading'),
        h('div', { class: 'card pad' },
          h('label', { class: 'field' }, h('span', null, 'Weights are in'), unitSel),
          h('label', { class: 'field' }, h('span', null, 'Letter cutoffs'),
            h('input', { type: 'text', value: E.formatScale(d.scale), onchange: (e) => { const s = E.parseScale(e.target.value); if (s.length) d.scale = s.sort((a, b) => b[0] - a[0]); } })),
          h('label', { class: 'field', style: 'margin-bottom:0' }, h('span', null, 'Note'),
            h('input', { type: 'text', value: d.notes || '', oninput: (e) => { d.notes = e.target.value; } })))),
      h('section', null,
        h('h3', null, 'Parts (' + trim(total) + (d.unit === 'pts' ? ' pts' : '%') + ' total)'),
        h('div', { class: 'card pad' },
          h('div', { class: 'prow head' }, h('span', null, 'Name'), h('span', null, 'Weight'), h('span', null, 'Drop'), h('span', null, 'Count'), h('span', null, 'Extra'), h('span')),
          d.parts.map(partRow),
          h('button', { type: 'button', onclick: () => { d.parts.push({ id: 'p' + Date.now().toString(36), name: 'New part', weight: 0, drop: 0, count: 0 }); redraw(); } }, 'Add part')),
        h('h3', null, 'Rules between parts'),
        h('div', { class: 'card pad' },
          d.rules.length ? d.rules.map(ruleRow) : h('p', null, 'Add a rule when one part changes another, such as a final that replaces your lowest exam. A part that only feeds a rule can have a weight of 0.'),
          h('button', { type: 'button', disabled: normal.length < 2, onclick: () => { d.rules.push({ type: 'replace_lowest', from: normal[normal.length - 1].id, to: normal[0].id }); redraw(); } }, 'Add rule')),
        h('h3', null, 'Gradebook items'),
        h('div', { class: 'card pad' },
          c.items.length ? c.items.map(itemRow) : h('p', { style: 'margin:0' }, 'This course has no gradebook items yet.'))))));
};

/* ---------- one-paste setup ---------- */

const openSetup = async () => {
  const want = data.courses.filter((c) => schemeFor(c).source === 'auto');
  const st = setup = { stage: 'prompt', prompt: '', reply: '', msg: 'Reading your syllabi…', busy: true, showPrompt: false, results: [],
    rows: (want.length ? want : data.courses).map((c) => ({ c, text: '' })) };
  render();
  await Promise.all(st.rows.map(async (r) => { try { r.text = excerpt(await syllabusText(r.c)); } catch (_) { r.text = ''; } }));
  if (setup !== st) return;
  st.prompt = buildSetupPrompt(st.rows);
  st.busy = false;
  const missing = st.rows.filter((r) => !r.text).map((r) => r.c.code);
  st.msg = missing.length ? 'No syllabus could be read for ' + missing.join(', ') + '. Attach those syllabi to your AI message.' : '';
  render();
};

/* Turn the AI's reply into staged weights, one result per course. Nothing is saved here. */
const readReply = (st) => {
  const a = st.reply.indexOf('{'), b = st.reply.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('No weights found. Paste the AI’s whole reply.');
  let obj = JSON.parse(st.reply.slice(a, b + 1));
  if (obj && Array.isArray(obj.parts) && st.rows.length === 1) obj = { [st.rows[0].c.id]: obj };
  const results = st.rows.map((row) => {
    const c = row.c, raw = obj && obj[c.id];
    const res = { c, scheme: null, credits: null, issues: [], use: false, result: null, found: {} };
    if (!raw || typeof raw !== 'object') { res.issues.push('The AI left this course out.'); return res; }
    try { res.scheme = E.validate(raw); } catch (e) { res.issues.push(e.message); return res; }
    const cr = Number(raw.credits);
    if (isFinite(cr) && cr > 0 && cr <= 12) res.credits = cr;
    const total = res.scheme.parts.filter((p) => !p.bonus).reduce((n, p) => n + (p.weight || 0), 0);
    if (res.scheme.unit === 'pct' && Math.abs(total - 100) > 0.5) res.issues.push('Weights total ' + trim(total) + '%, not 100%.');
    res.result = E.compute(res.scheme, c.items, { skip: store.skip[c.id] });
    /* Check each quoted source against the syllabus text that was sent. Spacing and punctuation are ignored. */
    const squash = (t) => String(t).toLowerCase().replace(/[^a-z0-9%]+/g, '');
    const hay = squash(row.text);
    res.scheme.parts.forEach((p) => { if (p.source) res.found[p.id] = hay ? hay.indexOf(squash(p.source)) !== -1 : null; });
    res.result.guessed.forEach((g) => res.issues.push('\u201c' + g.name + '\u201d was placed in ' + g.part + ' by its name. Check that is right.'));
    if (res.result.unassigned.length) res.issues.push('Not counted: ' + res.result.unassigned.map((u) => u.name).join(', ') + '.');
    if (res.result.pct == null && c.items.some((it) => it.score)) res.issues.push('None of your posted grades matched a part.');
    res.use = true;
    return res;
  });
  if (!results.some((r) => r.scheme)) throw new Error('None of your courses were in that reply.');
  st.results = results;
};

const renderSetup = () => {
  const st = setup;
  const redraw = (msg) => { st.msg = msg || ''; renderSetup(); };
  const done = () => { setup = null; render(); };
  const top = (title, right) => h('div', { class: 'top', style: 'margin-bottom:16px' }, h('h2', { style: 'margin:0' }, title), h('div', { class: 'actions' }, right));

  if (st.stage === 'review') {
    summary.textContent = 'Check the weights, then save';
    const n = st.results.filter((r) => r.use && r.scheme).length;
    const saveAll = () => {
      st.results.forEach((r) => {
        if (!r.use || !r.scheme) return;
        store.schemes[r.c.id] = r.scheme;
        if (r.credits != null) store.credits[r.c.id] = r.credits;
        delete whatIf[r.c.id];
      });
      store.banner = 1; save(); done();
    };
    body.replaceChildren(h('div', null,
      top('Review', [
        h('button', { type: 'button', onclick: () => { st.stage = 'prompt'; redraw(); } }, 'Back'),
        h('button', { type: 'button', class: 'primary', disabled: !n, onclick: saveAll }, 'Save ' + n + (n === 1 ? ' course' : ' courses'))]),
      st.results.map((r) => {
        const unit = r.scheme && r.scheme.unit === 'pts' ? ' pts' : '%';
        return h('div', { class: 'card pad' },
          h('div', { class: 'rv' }, h('div', { class: 'title' }, r.c.code + (r.c.title ? ' · ' + r.c.title : '')),
            h('b', { style: 'color:' + r.c.color }, r.result && r.result.pct != null ? one(r.result.pct) + ' ' + r.result.letter : '–')),
          r.scheme && r.scheme.parts.map((p) => h('div', { class: 'rvp' },
            p.name + ': ' + (p.bonus ? 'extra credit' : p.weight ? trim(p.weight) + unit : 'rule only') + (p.drop ? ', lowest ' + p.drop + ' dropped' : '') + (p.count ? ', ' + p.count + ' expected' : ''),
            p.source && h('small', null, '\u201c' + p.source + '\u201d' + (r.found[p.id] === true ? '' : r.found[p.id] === false
              ? ' (not found word for word in your syllabus, so check it)' : ' (not checked: Dawgboard could not read this syllabus)')))),
          r.scheme && ruleLines(r.scheme).map((x) => h('div', { class: 'rvp' }, 'Rule: ' + x)),
          r.scheme && r.credits != null && h('div', { class: 'rvp' }, trim(r.credits) + ' credit hours'),
          r.issues.map((x) => h('p', { class: 'warn', style: 'margin:6px 0 0' }, x)),
          r.scheme && h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: r.use, onchange: (e) => { r.use = e.target.checked; redraw(); } }), 'Use these weights'));
      }),
      h('p', { class: 'note' }, 'Compare each line with your syllabus. Anything wrong can be fixed after saving with Edit weights on the course card.')));
    return;
  }

  summary.textContent = 'Set up your courses';
  const reply = h('textarea', { 'aria-label': 'AI reply', placeholder: 'Paste the AI’s whole reply here.', oninput: (e) => { st.reply = e.target.value; } });
  reply.value = st.reply;
  const promptBox = st.showPrompt && h('textarea', { 'aria-label': 'Prompt', readonly: true, style: 'margin-top:10px' });
  if (promptBox) promptBox.value = st.prompt;
  const copy = async () => {
    try { await navigator.clipboard.writeText(st.prompt); redraw('Copied. Now paste it into your AI chat.'); }
    catch (_) { st.showPrompt = true; redraw('Select the text below and press Cmd+C to copy it.'); }
  };
  const review = () => {
    try { readReply(st); st.stage = 'review'; redraw(); }
    catch (e) { redraw(e instanceof SyntaxError ? 'That reply is not valid weights. Ask the AI: "Reply with only the JSON object, nothing else."' : e.message); }
  };
  body.replaceChildren(h('div', null,
    top('Set up my courses', h('button', { type: 'button', onclick: done }, 'Cancel')),
    h('div', { class: 'card pad' },
      h('p', null, st.busy ? 'Reading your syllabi and gradebooks…' : 'A prompt is ready for ' + st.rows.map((r) => r.c.code).join(', ') + '. It has the grading sections of your syllabi and your gradebook item names, never your scores.'),
      h('ol', { class: 'steps' },
        h('li', null, 'Copy the prompt.', h('div', null, h('button', { type: 'button', class: 'primary', disabled: st.busy, onclick: copy }, 'Copy prompt')), promptBox),
        h('li', null, 'Paste it into any AI chat (Claude, ChatGPT, Gemini) and send it.'),
        h('li', null, 'Paste the AI’s reply below.', h('div', { style: 'margin-top:8px' }, reply),
          h('div', null, h('button', { type: 'button', class: 'primary', disabled: st.busy, onclick: review }, 'Review')))),
      st.msg && h('p', { class: 'msg', role: 'status' }, st.msg))));
};

/* A description of how each gradebook is built, with no names, ids or scores, for reporting a problem. */
const debugInfo = () => JSON.stringify({
  dawgboard: VERSION, channel: CHANNEL, api: data.api, requests: data.requests, browser: navigator.userAgent,
  saved: { schemes: Object.keys(store.schemes).length, excluded: Object.keys(store.skip).length, extraCourses: store.extra.length },
  events: data.events.reduce((n, e) => { n[e.kind] = (n[e.kind] || 0) + 1; return n; }, {}),
  courses: data.courses.map((c, i) => {
    const s = schemeFor(c), r = E.compute(s, c.items, { skip: store.skip[c.id] });
    return { course: i + 1, gradingSystem: c.system, weights: s.source, unit: s.unit, standing: r.pct == null ? 'none' : 'ok',
      notCounted: r.unassigned.length, zeros: r.zeros.length, gradeError: !!c.gradeError, dueDateError: !!c.calError, postedFinal: !!c.posted,
      syllabus: c.syllabus ? (c.syllabus.url.split('?')[0].split('.').pop() || 'unknown').toLowerCase().slice(0, 8) : 'none',
      categories: c.cats.map((k) => ({ drop: k.NumberOfLowestToDrop || 0, hasWeight: k.Weight != null, excluded: !!k.ExcludeFromFinalGrade })),
      items: c.items.map((it) => ({ category: it.catId ? c.cats.findIndex((k) => String(k.Id) === it.catId) + 1 : 0, max: it.max,
        bonus: it.bonus, excluded: it.excluded, grade: it.score ? 'number' : it.shown ? 'text' : 'none' })),
      rules: (s.rules || []).map((x) => x.type),
      parts: s.parts.map((p) => ({ weight: p.weight, drop: p.drop || 0, count: p.count || 0, bonus: !!p.bonus, auto: !!p.dyn, categories: (p.cats || []).length, text: !!p.match })) };
  }),
}, null, 1);

/* ---------- backup and restore ---------- */

/* Accepts a full backup, one exported course, or a plain { courseId: weights } bundle.
   Everything is validated first, so a bad paste changes nothing. */
const applyBackup = (obj) => {
  const isId = (k) => /^\d+$/.test(k);
  let schemes, rest = null;
  if (obj && obj.backup && typeof obj.backup === 'object') { rest = obj.backup; schemes = rest.schemes || {}; }
  else if (obj && obj.scheme && isId(String(obj.courseId))) schemes = { [obj.courseId]: obj.scheme };
  else if (obj && typeof obj === 'object' && Object.keys(obj).length && Object.keys(obj).every(isId)) schemes = obj;
  else throw new Error('That text is not a Dawgboard backup.');
  const clean = {};
  Object.keys(schemes).filter(isId).slice(0, 60).forEach((id) => { clean[id] = E.validate(schemes[id]); });
  Object.assign(store.schemes, clean);
  if (rest) {
    Object.keys(rest.skip || {}).filter(isId).forEach((id) => { if (Array.isArray(rest.skip[id])) store.skip[id] = rest.skip[id].slice(0, 200).map(String); });
    Object.keys(rest.hidden || {}).slice(0, 500).forEach((k) => { store.hidden[String(k).slice(0, 200)] = 1; });
    Object.keys(rest.credits || {}).filter(isId).forEach((id) => { const v = Number(rest.credits[id]); if (isFinite(v) && v >= 0 && v <= 12) store.credits[id] = v; });
    if (Array.isArray(rest.extra)) {
      store.extra = rest.extra.slice(0, 12).filter((x) => x && isLetter(x.letter)).map((x) => ({
        name: String(x.name || 'Other course').slice(0, 40), letter: x.letter, credits: Math.min(12, Math.max(0, Number(x.credits) || 0)) }));
    }
  }
  return Object.keys(clean).length;
};

const renderSettings = () => {
  const st = settings;
  summary.textContent = 'Back up or restore your settings';
  const redraw = (msg) => { st.msg = msg || ''; renderSettings(); };
  const box = h('textarea', { 'aria-label': 'Backup text', placeholder: 'Paste a backup, or weights from a classmate, here.',
    oninput: (e) => { st.box = e.target.value; } });
  box.value = st.box;
  const restore = () => {
    try {
      const a = st.box.indexOf('{'), b = st.box.lastIndexOf('}');
      if (a < 0 || b <= a) throw new Error('Nothing to restore in the box.');
      const n = applyBackup(JSON.parse(st.box.slice(a, b + 1)));
      save();
      redraw('Restored. Weights loaded for ' + n + (n === 1 ? ' course.' : ' courses.'));
    } catch (e) { redraw(e instanceof SyntaxError ? 'That text is not a Dawgboard backup.' : e.message); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(st.box); redraw('Copied.'); }
    catch (_) { box.focus(); box.select(); redraw('Press Cmd+C to copy.'); }
  };
  body.replaceChildren(h('div', null,
    h('div', { class: 'top', style: 'margin-bottom:16px' },
      h('h2', { style: 'margin:0' }, 'Settings backup'),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'primary', onclick: () => { settings = null; render(); } }, 'Done'))),
    h('div', { class: 'card pad' },
      h('p', null, 'Your syllabus weights, excluded grades, hidden items and credit hours live in this browser only. A backup lets you move them to another computer or keep a copy. It holds settings, not your grades.'),
      h('div', { class: 'actions' },
        h('button', { type: 'button', onclick: () => { st.box = JSON.stringify({ dawgboard: 1, backup: Object.assign({}, store, { seen: undefined, notice: undefined }) }, null, 1); redraw('Backup ready. Copy it somewhere safe.'); } }, 'Create backup'),
        h('button', { type: 'button', onclick: copy }, 'Copy box'),
        h('button', { type: 'button', class: 'primary', onclick: restore }, 'Restore from box'),
        h('button', { type: 'button', onclick: () => { st.box = debugInfo(); redraw('Debug info ready. It describes how your gradebooks are built, with no names or scores. Send it to whoever is helping you.'); } }, 'Create debug info')),
      h('div', { style: 'margin-top:12px' }, box),
      st.msg && h('p', { class: 'msg', role: 'status' }, st.msg)),
    store.archive.length ? h('div', { class: 'card pad' },
      h('p', { class: 'lead' }, 'Archived courses'),
      h('p', null, 'Weights from courses that left your course list. Restore works while that course is on your list again.'),
      store.archive.map((a, i) => {
        const current = !!data && (a.id === 'extra' || data.courses.some((c) => c.id === a.id));
        return h('div', { class: 'rv', style: 'margin-top:10px' },
          h('span', null, a.code + ' · archived ' + new Date(a.at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })),
          h('span', null,
            h('button', { type: 'button', class: 'mini', disabled: !current, onclick: () => {
              if (a.id === 'extra') store.extra = a.extra || [];
              else { try { store.schemes[a.id] = E.validate(a.scheme); } catch (_) { return redraw('Those weights could not be restored.'); }
                if (a.credits != null) store.credits[a.id] = a.credits;
                if (a.skip) store.skip[a.id] = a.skip; }
              store.archive.splice(i, 1); save(); redraw('Restored ' + a.code + '.');
            } }, 'Restore'),
            h('button', { type: 'button', class: 'mini danger', onclick: () => { store.archive.splice(i, 1); save(); redraw('Removed ' + a.code + ' from the archive.'); } }, 'Delete')));
      })) : null));
};

/* ---------- shell ---------- */

const refresh = async (force) => {
  editing = null; settings = null; setup = null; status = '';
  summary.textContent = '';
  body.replaceChildren(h('div', { class: 'state' }, h('div', { class: 'spinner' }), 'Fetching your courses'));
  const idle = () => !editing && !settings && !setup;
  let shown = false, me = null;
  try {
    /* Show the last results at once, but only to the same signed-in person, then refresh behind them. */
    me = await api(`/d2l/api/lp/${PIN.lp}/users/whoami`);
    const cached = getCache(String(me.Identifier || ''));
    if (cached) { data = cached; status = 'Updating…'; shown = true; render(); }
  } catch (_) { /* the full load below reports the real problem */ }
  try {
    const fresh = await load(me, force === true);
    rollover(fresh.courses);
    markNew(fresh.courses, fresh.now);
    save();
    putCache(fresh);
    data = fresh; status = '';
    if (idle()) render();
  } catch (e) {
    const msg = e.status === 401 || e.status === 403 ? 'Sign in to eLC, then open Dawgboard again.'
      : e.status === 404 ? 'Open Dawgboard from an eLC page.'
      : 'Could not load your data (' + e.message + ').';
    if (shown && e.status !== 401 && e.status !== 403) { status = 'Could not refresh. Showing saved results.'; if (idle()) render(); }
    else { data = null; body.replaceChildren(h('div', { class: 'state' }, msg)); }
  }
};

const host = document.createElement('div');
host.id = ROOT_ID;
const root = host.attachShadow({ mode: 'open' });
try {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS);
  root.adoptedStyleSheets = [sheet];
} catch (_) {
  root.append(h('style', null, CSS));
}

const prevOverflow = document.documentElement.style.overflow;
/* While Dawgboard is open the keyboard stays inside it: Tab cycles through its own controls, the eLC page
   behind is switched off for keyboards and screen readers, and closing puts focus back where it was. */
const prevFocus = document.activeElement;
const hushed = [];
const CAN_FOCUS = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary';
const onKey = (e) => {
  if (e.key === 'Tab') {
    const els = [...wrap.querySelectorAll(CAN_FOCUS)].filter((el) => el.getClientRects().length);
    const at = els.indexOf(root.activeElement);
    if (!els.length) { e.preventDefault(); wrap.focus(); }
    else if (at === -1 || (e.shiftKey ? at === 0 : at === els.length - 1)) { e.preventDefault(); els[e.shiftKey ? els.length - 1 : 0].focus(); }
    return;
  }
  if (e.key !== 'Escape') return;
  if (editing || settings || setup) { editing = null; settings = null; setup = null; if (data) render(); } else close();
};
const close = () => {
  document.removeEventListener('keydown', onKey, true);
  document.documentElement.style.overflow = prevOverflow;
  hushed.forEach((el) => { el.inert = false; });
  host.remove();
  try { if (prevFocus && prevFocus.focus) prevFocus.focus(); } catch (_) { /* it has gone */ }
};
host.__close = close;

const summary = h('div', { class: 'summary' });
const body = h('div');
const wrap = h('div', { class: 'wrap', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Dawgboard', tabindex: '-1' },
  h('div', { class: 'sheet' },
    h('div', { class: 'top' },
      h('div', null,
        h('div', { class: 'date' }, new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })),
        h('h1', null, 'Dawgboard'), summary),
      h('div', { class: 'actions' },
        h('button', { type: 'button', title: 'Ask eLC for everything again', onclick: () => refresh(true) }, 'Refresh'),
        h('button', { type: 'button', onclick: close }, 'Done'))),
    body));
root.append(wrap);
document.documentElement.style.overflow = 'hidden';
document.addEventListener('keydown', onKey, true);
document.body.append(host);
for (const el of document.body.children) if (el !== host && !el.inert) { el.inert = true; hushed.push(el); }
wrap.focus({ preventScroll: true });
refresh();
