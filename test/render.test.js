/* Draws the whole page from sample data in a tiny stand-in for the browser.
   Catches "the maths is right but nothing shows up" bugs, and checks every request is a read of eLC. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
const ui = src('ui.js');
const bundle = '(() => {\n' + src('engine.js') + '\n' + ui + '\n})();';

class El {
  constructor(tag) { this.nodeType = 1; this.tagName = tag; this.children = []; this.attrs = {}; this.listeners = {}; this.style = {}; this.className = ''; this.parent = null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k]; }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  removeEventListener() {}
  /* Like the real DOM: anything that is not a node is turned into text. */
  append(...kids) { kids.forEach((k) => { const n = k && k.nodeType ? k : { nodeType: 3, text: String(k) }; n.parent = this; this.children.push(n); }); }
  replaceChildren(...kids) { this.children = []; this.append(...kids); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); }
  attachShadow() { this.shadowRoot = new El('#shadow'); return this.shadowRoot; }
  get textContent() { return this.children.map((c) => (c.nodeType === 3 ? c.text : c.textContent)).join(''); }
  set textContent(v) { this.children = [{ nodeType: 3, text: String(v) }]; }
  focus() {}
  select() {}
  click() { (this.listeners.click || []).forEach((fn) => fn({ target: this })); }
}
const all = (node, pred, out = []) => {
  (node.children || []).forEach((c) => { if (c.nodeType === 1) { if (pred(c)) out.push(c); all(c, pred, out); } });
  return out;
};
const hasClass = (el, c) => (' ' + el.className + ' ').indexOf(' ' + c + ' ') !== -1;

const ORIGIN = 'https://elc.example.edu';
const day = 864e5;
const iso = (offset) => new Date(Date.now() + offset).toISOString();
const enrol = (id, name) => ({ OrgUnit: { Id: id, Name: name }, Access: { IsActive: true, CanAccess: true, StartDate: iso(-60 * day), EndDate: iso(30 * day) } });

const routes = [
  [/\/d2l\/api\/versions\/$/, [{ ProductCode: 'lp', LatestVersion: '1.64', SupportedVersions: ['1.30', '1.64'] }, { ProductCode: 'le', LatestVersion: '1.100', SupportedVersions: ['1.82', '1.100'] }]],
  [/\/users\/whoami$/, { Identifier: 555 }],
  [/\/enrollments\/myenrollments\//, { Items: [enrol(101, 'BIOL1107 Principles of Biology Fall 2026 11111'), enrol(102, 'XLS HIST2111 American History Fall 2026')], PagingInfo: { HasMoreItems: false } }],
  [/\/101\/grades\/values\/myGradeValues\/$/, [{ GradeObjectIdentifier: '1', GradeObjectType: 1, GradeObjectName: 'Exam 1', PointsNumerator: 90, PointsDenominator: 100, DisplayedGrade: '90 %' }]],
  [/\/101\/grades\/categories\/$/, [{ Id: 5, Name: 'Exams', NumberOfLowestToDrop: 0 }]],
  [/\/101\/grades\/setup\/$/, { GradingSystem: 'Points' }],
  [/\/101\/grades\/$/, [{ Id: 1, Name: 'Exam 1', CategoryId: 5, MaxPoints: 100 }, { Id: 2, Name: 'Exam 2', CategoryId: 5, MaxPoints: 100 }]],
  [/\/101\/calendar\/events\/myEvents\//, { Objects: [{ EventType: 6, Title: 'Lab Report 3', EndDateTime: iso(day),
    AssociatedEntity: { AssociatedEntityType: 'D2L.LE.Dropbox.Dropbox', AssociatedEntityId: 77, Link: ORIGIN + '/d2l/lms/dropbox/x' } }] }],
  [/\/dropbox\/folders\/77\/submissions\/mysubmissions\/$/, []],
  [/\/content\/toc$/, { Modules: [] }],
  [/\/grades\/(values\/myGradeValues\/|categories\/|setup\/)?$/, []],
  [/\/calendar\/events\/myEvents\//, { Objects: [] }],
];

const until = async (root, text) => { for (let i = 0; i < 300 && root.textContent.indexOf(text) === -1; i++) await new Promise((r) => setImmediate(r)); };

const boot = async (config = {}) => {
  const calls = [];
  const session = config.session || {};
  const body = new El('body');
  const saved = {};
  const context = {
    console, URL, TextDecoder, setTimeout,
    location: new URL(ORIGIN + '/d2l/home'),
    navigator: { clipboard: { writeText: async () => {} } },
    localStorage: { getItem: (k) => (k in saved ? saved[k] : null), setItem: (k, v) => { saved[k] = String(v); }, removeItem: (k) => { delete saved[k]; } },
    sessionStorage: { getItem: (k) => (k in session ? session[k] : null), setItem: (k, v) => { session[k] = String(v); } },
    CSSStyleSheet: class { replaceSync() {} },
    document: {
      documentElement: new El('html'), body,
      createElement: (tag) => new El(tag), createTextNode: (t) => ({ nodeType: 3, text: String(t) }),
      getElementById: (id) => body.children.find((c) => c.id === id) || null,
      addEventListener() {}, removeEventListener() {},
    },
    fetch: async (url, opts) => {
      calls.push({ url: String(url), method: opts && opts.method });
      const u = new URL(url, ORIGIN);
      if (config.offline && /myenrollments/.test(u.pathname)) return { ok: false, status: 500, json: async () => ({}) };
      const hit = routes.find((r) => r[0].test(u.pathname));
      let bodyOut = hit ? JSON.parse(JSON.stringify(hit[1])) : null;
      if (config.zero && /\/101\/grades\/values\/myGradeValues\/$/.test(u.pathname)) {
        bodyOut.push({ GradeObjectIdentifier: '2', GradeObjectType: 1, GradeObjectName: 'Exam 2', PointsNumerator: 0, PointsDenominator: 100, DisplayedGrade: '0 %' });
      }
      return hit ? { ok: true, status: 200, json: async () => bodyOut } : { ok: false, status: 404, json: async () => ({}) };
    },
  };
  vm.runInNewContext(bundle, context);
  const root = body.children[0].shadowRoot;
  for (let i = 0; i < 200 && root.textContent.indexOf('Semester GPA') === -1; i++) await new Promise((r) => setImmediate(r));
  return { root, calls, saved, session };
};

test('page renders the GPA card, every course card and upcoming work', async () => {
  const { root } = await boot();
  const text = root.textContent;
  assert.ok(text.indexOf('[object') === -1, 'something was appended that is not a node');
  const titles = all(root, (e) => e.tagName === 'details').map((d) => all(d, (e) => hasClass(e, 'title'))[0].textContent);
  assert.deepStrictEqual(titles, ['Semester GPA', 'BIOL 1107', 'HIST 2111']);
  assert.strictEqual(all(root, (e) => hasClass(e, 'card') && hasClass(e, 'gpa')).length, 1);
  assert.ok(text.indexOf('90%') !== -1, 'BIOL standing missing');
  assert.ok(text.indexOf('3.70') !== -1, 'GPA missing');
  assert.ok(text.indexOf('Lab Report 3') !== -1, 'upcoming assignment missing');
  assert.ok(text.indexOf('Principles of Biology') !== -1 && text.indexOf('American History') !== -1);
});

test('every request is a GET to this site\'s eLC API', async () => {
  const { calls } = await boot();
  assert.ok(calls.length > 10);
  calls.forEach((c) => {
    assert.strictEqual(c.method, 'GET', c.url);
    const u = new URL(c.url);
    assert.strictEqual(u.origin, ORIGIN, c.url);
    assert.ok(/^\/d2l\/api\//.test(u.pathname), c.url);
  });
});

test('settings backup round-trips and a bad paste changes nothing', async () => {
  const { root, saved } = await boot();
  /* The page header also has a Done button (it closes Dawgboard), so take the last match. */
  const button = (label) => all(root, (e) => e.tagName === 'button' && e.textContent === label).pop();
  const type = (value) => { const box = all(root, (e) => e.tagName === 'textarea')[0]; box.value = value; box.listeners.input.forEach((fn) => fn({ target: box })); };
  button('Back up or restore settings').click();
  assert.ok(root.textContent.indexOf('Settings backup') !== -1);

  type('{"101": {"unit": "pct", "parts": [{"name": "Exams", "weight": 100, "items": ["1", "2"], "count": 2}]}, "102": {"parts": []}}');
  button('Restore from box').click();
  assert.strictEqual(saved['dawgboard:v1'], undefined, 'a bundle with one bad course must not be saved');

  type('{"101": {"unit": "pct", "parts": [{"name": "Exams", "weight": 100, "items": ["1", "2"], "count": 2}]}}');
  button('Restore from box').click();
  assert.ok(root.textContent.indexOf('Weights loaded for 1 course.') !== -1);
  assert.deepStrictEqual(Object.keys(JSON.parse(saved['dawgboard:v1']).schemes), ['101']);

  button('Create backup').click();
  const backup = all(root, (e) => e.tagName === 'textarea')[0].value;
  assert.ok(JSON.parse(backup).backup.schemes['101'].parts[0].name === 'Exams');

  button('Done').click();
  assert.ok(root.textContent.indexOf('Syllabus') !== -1, 'restored weights should mark the course as Syllabus');
  assert.ok(root.textContent.indexOf('(50% graded)') !== -1, 'count of 2 with one exam graded');
});

test('source has one network call and no way to write', () => {
  assert.strictEqual(ui.split('fetch(').length - 1, 1, 'all requests must go through readOnly()');
  ['POST', 'PUT', 'PATCH', 'DELETE', 'XMLHttpRequest', 'sendBeacon', 'WebSocket', '.submit(', 'eval(', 'new Function', 'document.cookie', 'innerHTML'].forEach((bad) => {
    assert.strictEqual(ui.indexOf(bad), -1, bad + ' must not appear in ui.js');
  });
  assert.ok(/method: 'GET'/.test(ui));
});

test('one-paste setup: prompt has no scores, review flags gaps, save stores weights and credit hours', async () => {
  const { root, saved } = await boot();
  const button = (label) => all(root, (e) => e.tagName === 'button' && e.textContent === label).pop();
  assert.ok(root.textContent.indexOf('Get your real grades') !== -1, 'first-run banner missing');
  button('Set up my courses').click();
  await until(root, 'A prompt is ready for BIOL 1107, HIST 2111');
  assert.ok(root.textContent.indexOf('No syllabus could be read for BIOL 1107, HIST 2111') !== -1);

  const reply = all(root, (e) => e.tagName === 'textarea')[0];
  const paste = (v) => { reply.value = v; reply.listeners.input.forEach((fn) => fn({ target: reply })); };
  paste('Sure! Here you go: not json at all');
  button('Review').click();
  assert.ok(root.textContent.indexOf('No weights found') !== -1);

  paste('```json\n{"101": {"credits": 4, "unit": "pct", "scale": [[90, "A"], [80, "B"], [0, "F"]], "parts": [{"name": "Exams", "weight": 60, "cats": ["5"], "count": 2}, {"name": "Labs", "weight": 30}]}}\n```');
  all(root, (e) => e.tagName === 'button' && e.textContent === 'Review').pop().click();
  const text = root.textContent;
  assert.ok(text.indexOf('Weights total 90%, not 100%.') !== -1);
  assert.ok(text.indexOf('The AI left this course out.') !== -1);
  assert.ok(text.indexOf('4 credit hours') !== -1);
  assert.strictEqual(saved['dawgboard:v1'], undefined, 'nothing is saved before the review is accepted');

  button('Save 1 course').click();
  const stored = JSON.parse(saved['dawgboard:v1']);
  assert.deepStrictEqual(Object.keys(stored.schemes), ['101']);
  assert.strictEqual(stored.credits['101'], 4);
  assert.strictEqual(stored.banner, 1);
  assert.ok(root.textContent.indexOf('Get your real grades') === -1, 'banner should be gone after setup');
});

test('setup prompt and debug info never contain scores, and debug info has no names', async () => {
  const { root } = await boot();
  const button = (label) => all(root, (e) => e.tagName === 'button' && e.textContent === label).pop();
  const ctx = vm.createContext({});
  const fn = (name) => vm.runInContext('(' + ui.slice(ui.indexOf('const ' + name + ' = ') + ('const ' + name + ' = ').length, ui.indexOf('\n\n', ui.indexOf('const ' + name + ' = '))).replace(/;\s*$/, '') + ')', ctx);
  const prompt = fn('buildSetupPrompt')([{ text: 'Exams are 60%.', c: { id: '101', code: 'BIOL 1107', title: 'Biology', cats: [{ Id: 5, Name: 'Exams' }],
    items: [{ id: '1', name: 'Exam 1', catId: '5', max: 100, score: { num: 87.5, den: 100 }, shown: '87.5 %' }] } }]);
  assert.ok(prompt.indexOf('1 | Exam 1 | 5 | 100') !== -1);
  assert.strictEqual(prompt.indexOf('87.5'), -1, 'a score leaked into the prompt');

  button('Back up or restore settings').click();
  button('Create debug info').click();
  const info = all(root, (e) => e.tagName === 'textarea')[0].value;
  assert.ok(JSON.parse(info).courses.length === 2);
  ['BIOL', 'HIST', 'Biology', 'Exam 1', 'Lab Report', '"101"', '555', '90'].forEach((bad) => assert.strictEqual(info.indexOf(bad), -1, bad + ' leaked into debug info'));
});

test('reopening shows saved results at once, only to the same user, and survives a failed refresh', async () => {
  const first = await boot();
  const cache = JSON.parse(first.session['dawgboard:cache']);
  assert.strictEqual(cache.user, '555');
  assert.strictEqual(cache.courses[0].events, undefined, 'raw calendar data should not be kept');

  const again = await boot({ session: first.session, offline: true });
  await until(again.root, 'Could not refresh. Showing saved results.');
  const text = again.root.textContent;
  assert.ok(text.indexOf('BIOL 1107') !== -1 && text.indexOf('Lab Report 3') !== -1 && text.indexOf('Could not refresh. Showing saved results.') !== -1);

  const other = Object.assign({}, first.session, { 'dawgboard:cache': JSON.stringify(Object.assign(cache, { user: '999' })) });
  const stranger = await boot({ session: other, offline: true }).catch((e) => e);
  assert.ok(stranger instanceof Error || stranger.root.textContent.indexOf('BIOL 1107') === -1, 'another user must not see saved results');
});

test('a posted zero shows a range for the course and the GPA instead of one confident number', async () => {
  const { root } = await boot({ zero: true });
  const text = root.textContent;
  assert.ok(text.indexOf('45–90%') !== -1, 'course range missing');
  assert.ok(text.indexOf('F to A- · Estimate') !== -1, 'letter range missing');
  assert.ok(text.indexOf('0.00–3.70') !== -1, 'GPA range missing');
  assert.ok(text.indexOf('Includes a 0 on Exam 2. If that is a placeholder: 90% (A-).') !== -1);
});

test('review shows each quoted source and rule, and saved rules appear on the course card', async () => {
  const { root, saved } = await boot();
  const button = (label) => all(root, (e) => e.tagName === 'button' && e.textContent === label).pop();
  button('Set up my courses').click();
  await until(root, 'A prompt is ready for');
  const reply = all(root, (e) => e.tagName === 'textarea')[0];
  reply.value = JSON.stringify({ 101: { unit: 'pct', parts: [
    { name: 'Exams', weight: 60, source: 'Exams are worth 60%', cats: ['5'], count: 2 }, { name: 'Final', weight: 40, source: 'Final: 40%' }],
    rules: [{ type: 'replace_lowest', from: 'Final', to: 'Exams' }, { type: 'nonsense', from: 'Final', to: 'Exams' }] } });
  reply.listeners.input.forEach((fn) => fn({ target: reply }));
  button('Review').click();
  let text = root.textContent;
  assert.ok(text.indexOf('Exams: 60%, 2 expected') !== -1);
  assert.ok(text.indexOf('“Exams are worth 60%” (not checked: Dawgboard could not read this syllabus)') !== -1);
  assert.ok(text.indexOf('Rule: Final replaces your lowest score in Exams if it is higher.') !== -1);
  button('Save 1 course').click();
  assert.strictEqual(JSON.parse(saved['dawgboard:v1']).schemes['101'].rules.length, 1);
  text = root.textContent;
  assert.ok(text.indexOf('Rule: Final replaces your lowest score in Exams if it is higher.') !== -1, 'rule missing from the course card');
  assert.ok(text.indexOf('Based on only 30% of the course so far') === -1 && text.indexOf('(50% graded)') !== -1);
});
