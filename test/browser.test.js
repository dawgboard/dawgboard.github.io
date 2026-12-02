/* Runs Dawgboard in a real Chrome against a stand-in eLC that answers with made-up course data shaped like
   the real API. The other tests use a pretend browser; this one catches what only a real one shows:
   styles that do not apply, focus that escapes, and requests that go somewhere they should not.
   Needs no packages: it starts Chrome itself and talks to it over Chrome's own debugging channel.
   Without Chrome it is skipped on a laptop and fails on GitHub, where Chrome is always present. */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');

const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
const ui = src('ui.js');
const VERSION = ui.match(/const VERSION = '([^']+)'/)[1];
const bundle = '(() => {\n' + src('engine.js') + '\n' + ui + '\n})();';

const findChrome = () => {
  const named = [process.env.CHROME_BIN, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium'].filter(Boolean).find((p) => fs.existsSync(p));
  if (named) return named;
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    const r = spawnSync('which', [name], { encoding: 'utf8' });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  }
  return null;
};
const chromePath = findChrome();
const skip = !chromePath && !process.env.CI ? 'Chrome is not installed' : false;

/* ---------- a stand-in eLC ---------- */
const day = 864e5;
const iso = (offset) => new Date(Date.now() + offset).toISOString();
const enrol = (id, name) => ({ OrgUnit: { Id: id, Name: name }, Access: { IsActive: true, CanAccess: true, StartDate: iso(-60 * day), EndDate: iso(30 * day) } });
const routes = [
  [/\/d2l\/api\/versions\/$/, () => [{ ProductCode: 'lp', LatestVersion: '1.64', SupportedVersions: ['1.30', '1.64'] }, { ProductCode: 'le', LatestVersion: '1.100', SupportedVersions: ['1.82', '1.100'] }]],
  [/\/users\/whoami$/, () => ({ Identifier: 555 })],
  [/\/enrollments\/myenrollments\//, () => ({ Items: [enrol(101, 'BIOL1107 Principles of Biology Fall 2026 11111'), enrol(102, 'XLS HIST2111 American History Fall 2026')], PagingInfo: { HasMoreItems: false } })],
  [/\/101\/grades\/values\/myGradeValues\/$/, () => [{ GradeObjectIdentifier: '1', GradeObjectType: 1, GradeObjectName: 'Exam 1', PointsNumerator: 90, PointsDenominator: 100, DisplayedGrade: '90 %' }]],
  /* eLC's own course grade for BIOL is far from the 90% the gradebook adds up to, so the card must say so. */
  [/\/101\/grades\/final\/values\/myGradeValue$/, () => ({ DisplayedGrade: '72 %' })],
  [/\/101\/grades\/categories\/$/, () => [{ Id: 5, Name: 'Exams', NumberOfLowestToDrop: 0 }]],
  [/\/101\/grades\/setup\/$/, () => ({ GradingSystem: 'Points' })],
  [/\/101\/grades\/$/, () => [{ Id: 1, Name: 'Exam 1', CategoryId: 5, MaxPoints: 100 }, { Id: 2, Name: 'Exam 2', CategoryId: 5, MaxPoints: 100 }]],
  [/\/101\/calendar\/events\/myEvents\//, (origin) => ({ Objects: [{ EventType: 6, Title: 'Lab Report 3', EndDateTime: iso(day),
    AssociatedEntity: { AssociatedEntityType: 'D2L.LE.Dropbox.Dropbox', AssociatedEntityId: 77, Link: origin + '/d2l/lms/dropbox/x' } }] })],
  [/\/dropbox\/folders\/77\/submissions\/mysubmissions\/$/, () => []],
  [/\/content\/toc$/, () => ({ Modules: [] })],
  [/\/grades\/(values\/myGradeValues\/|categories\/|setup\/)?$/, () => []],
  [/\/calendar\/events\/myEvents\//, () => ({ Objects: [] })],
];
const PAGE = '<!doctype html><html><head><meta charset="utf-8"><title>Stand-in eLC</title></head>'
  + '<body><main><h1>My Home</h1><button id="behind">A button on the eLC page</button> <a id="link" href="/d2l/home">A link</a></main></body></html>';

const seen = [];            /* every request the stand-in eLC received */
let server, origin, chrome, profile, ws, session;

/* ---------- Chrome's debugging channel ---------- */
let nextId = 0;
const waiting = new Map();
const requested = [];       /* every URL the page asked for, wherever it was going */
const send = (method, params, sid) => new Promise((resolve, reject) => {
  const id = ++nextId;
  waiting.set(id, { resolve, reject, method });
  ws.send(JSON.stringify(Object.assign({ id, method, params: params || {} }, sid ? { sessionId: sid } : {})));
});
const page = (method, params) => send(method, params, session);
const ev = async (expression) => {
  const r = await page('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('In the page: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
  return r.result.value;
};
const press = async (key, code, modifiers) => {
  const base = { key, code: key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code, modifiers: modifiers || 0 };
  await page('Input.dispatchKeyEvent', Object.assign({ type: 'keyDown' }, base));
  await page('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, base));
};
const ROOT = "document.getElementById('dawgboard-root')";
const open = () => ev("new Promise((done, fail) => { const s = document.createElement('script'); s.src = '/dawgboard.js'; s.onload = () => done(true); s.onerror = () => fail(new Error('script did not load')); document.body.append(s); })");
const untilText = async (text) => {
  const ok = await ev(`new Promise((done) => { const t = Date.now(); const look = () => { const r = ${ROOT}; const has = r && r.shadowRoot.textContent.indexOf(${JSON.stringify(text)}) !== -1;
    if (has || Date.now() - t > 8000) done(!!has); else setTimeout(look, 20); }; look(); })`);
  assert.ok(ok, 'never showed: ' + text);
};

before(async () => {
  if (skip) return;
  assert.ok(chromePath, 'Chrome was not found. Set CHROME_BIN to its path.');
  server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    seen.push({ method: req.method, path: u.pathname });
    const reply = (code, type, body) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };
    if (u.pathname === '/d2l/home') return reply(200, 'text/html', PAGE);
    if (u.pathname === '/dawgboard.js') return reply(200, 'text/javascript', bundle);
    const hit = req.method === 'GET' && routes.find((r) => r[0].test(u.pathname));
    return hit ? reply(200, 'application/json', JSON.stringify(hit[1](origin))) : reply(404, 'application/json', '{}');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  origin = 'http://127.0.0.1:' + server.address().port;

  /* Chrome now and then fails to come up on a shared machine, so give it three tries with a clean profile each time. */
  let endpoint, lastError;
  for (let attempt = 0; attempt < 3 && !endpoint; attempt++) {
    profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dawgboard-chrome-'));
    const args = ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check',
      '--disable-gpu', '--disable-extensions', '--disable-background-networking', '--window-size=1200,900', 'about:blank'];
    /* GitHub's machines do not allow Chrome's sandbox and have little shared memory. */
    if (process.env.CI) args.unshift('--no-sandbox', '--disable-dev-shm-usage');
    const proc = spawn(chromePath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    try {
      endpoint = await new Promise((resolve, reject) => {
        let text = '';
        const timer = setTimeout(() => reject(new Error('Chrome did not start: ' + text.slice(-400))), 20000);
        proc.stderr.on('data', (d) => {
          text += d;
          const m = text.match(/DevTools listening on (ws:\/\/\S+)/);
          if (m) { clearTimeout(timer); resolve(m[1]); }
        });
        proc.on('exit', (code) => { clearTimeout(timer); reject(new Error('Chrome exited with ' + code + ': ' + text.slice(-400))); });
      });
      chrome = proc;
    } catch (e) {
      lastError = e;
      proc.removeAllListeners('exit');
      proc.kill('SIGKILL');
      try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch (_) { /* still letting go */ }
    }
  }
  if (!endpoint) throw lastError;
  ws = new WebSocket(endpoint);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('could not reach Chrome')); });
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && waiting.has(msg.id)) {
      const w = waiting.get(msg.id);
      waiting.delete(msg.id);
      if (msg.error) w.reject(new Error(w.method + ': ' + msg.error.message)); else w.resolve(msg.result);
    } else if (msg.method === 'Network.requestWillBeSent') requested.push(msg.params.request.url);
  };
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  session = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
  await page('Page.enable');
  await page('Runtime.enable');
  await page('Network.enable');
  await page('Page.navigate', { url: origin + '/d2l/home' });
  await ev("new Promise((done) => { if (document.readyState === 'complete') done(); else addEventListener('load', () => done()); })");
  await ev("document.getElementById('behind').focus()");
  await open();
  await untilText('Dawgboard ' + VERSION);
});

after(async () => {
  try { if (ws) ws.close(); } catch (_) { /* already closed */ }
  if (chrome) { chrome.removeAllListeners('exit'); chrome.kill(); await new Promise((r) => { chrome.on('exit', r); setTimeout(r, 3000); }); }
  if (server) server.close();
  if (profile) { try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch (_) { /* Chrome still letting go */ } }
});

const opts = { skip, timeout: 60000 };

test('real Chrome: the page draws, styled, with every card', opts, async () => {
  const r = await ev(`(() => { const root = ${ROOT}.shadowRoot; const wrap = root.querySelector('.wrap'); const card = root.querySelector('.card');
    const box = wrap.getBoundingClientRect();
    return { titles: [...root.querySelectorAll('details')].map((d) => d.querySelector('.title').firstChild.textContent), text: root.textContent,
      covers: box.width >= innerWidth - 1 && box.height >= innerHeight - 1, position: getComputedStyle(wrap).position,
      radius: getComputedStyle(card).borderTopLeftRadius, cardBg: getComputedStyle(card).backgroundColor,
      smallest: Math.min(...[...root.querySelectorAll('*')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((e) => parseFloat(getComputedStyle(e).fontSize))) }; })()`);
  assert.deepStrictEqual(r.titles, ['Semester GPA', 'BIOL 1107', 'HIST 2111']);
  assert.ok(r.text.indexOf('[object') === -1);
  assert.ok(r.text.indexOf('90%') !== -1 && r.text.indexOf('Lab Report 3') !== -1 && r.text.indexOf('American History') !== -1);
  assert.ok(r.covers && r.position === 'fixed', 'the overlay should cover the window');
  assert.strictEqual(r.radius, '16px', 'the stylesheet did not apply');
  assert.notStrictEqual(r.cardBg, 'rgba(0, 0, 0, 0)');
  assert.ok(r.smallest >= 12, 'text as small as ' + r.smallest + 'px');
});

test('real Chrome: a course grade on eLC that disagrees with ours is flagged', opts, async () => {
  const r = await ev(`(() => { const cards = [...${ROOT}.shadowRoot.querySelectorAll('.card:not(.gpa) details')];
    return cards.map((d) => ({ pills: [...d.querySelectorAll('summary .pill')].map((p) => p.textContent), warn: [...d.querySelectorAll('.hint.warn')].map((p) => p.textContent).join(' ') })); })()`);
  assert.deepStrictEqual(r[0].pills, ['Check']);
  assert.ok(/eLC shows 72 % as your course grade, but this estimate gives 90% \(A-\)/.test(r[0].warn), r[0].warn);
  assert.deepStrictEqual(r[1].pills, [], 'a course with no posted grade must not be flagged');
});

test('real Chrome: nothing but reads of this site', opts, async () => {
  const api = seen.filter((s) => s.path !== '/d2l/home' && s.path !== '/dawgboard.js' && s.path !== '/favicon.ico');
  assert.ok(api.length > 10, 'expected the usual API reads, saw ' + api.length);
  api.forEach((s) => { assert.strictEqual(s.method, 'GET', s.path); assert.ok(/^\/d2l\/api\//.test(s.path), s.path); });
  const elsewhere = requested.filter((u) => /^https?:/.test(u) && new URL(u).origin !== origin);
  assert.deepStrictEqual(elsewhere, [], 'requests left the site');
});

test('real Chrome: the keyboard stays inside Dawgboard, and Escape hands focus back', opts, async () => {
  const where = () => ev(`(() => { const host = ${ROOT}; const a = host && host.shadowRoot.activeElement;
    return { inside: document.activeElement === host, tag: a ? a.tagName + ':' + (a.textContent || '').trim().slice(0, 30) : '' }; })()`);
  assert.strictEqual(await ev("document.querySelector('main').inert"), true, 'the page behind should be switched off');
  assert.ok((await where()).inside, 'focus should start inside Dawgboard');

  const stops = [];
  for (let i = 0; i < 30; i++) {
    await press('Tab', 9);
    const w = await where();
    assert.ok(w.inside && w.tag, 'Tab number ' + (i + 1) + ' left Dawgboard');
    stops.push(w.tag);
  }
  assert.ok(/^BUTTON:Refresh/.test(stops[0]), 'first stop was ' + stops[0]);
  const lap = stops.indexOf(stops[0], 1);
  assert.ok(lap > 3, 'Tab should go round every control and come back to the first');
  await ev(`${ROOT}.shadowRoot.querySelector('button').focus()`);
  await press('Tab', 9, 8);   /* Shift+Tab from the first control */
  assert.strictEqual((await where()).tag, stops[lap - 1], 'Shift+Tab from the first control should land on the last');

  await press('Escape', 27);
  const end = await ev(`({ gone: !${ROOT}, focus: document.activeElement.id, inert: document.querySelector('main').inert, overflow: document.documentElement.style.overflow })`);
  assert.deepStrictEqual(end, { gone: true, focus: 'behind', inert: false, overflow: '' });
});
