/* Run with: node --test test/ */
const test = require('node:test');
const assert = require('node:assert');
const E = require('../src/engine.js');

const item = (id, name, num, den, extra) => Object.assign(
  { id: String(id), name, catId: '', max: den || null, weight: null, bonus: false, excluded: false,
    score: num == null ? null : { num, den }, shown: '' }, extra || {});
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.05, a + ' is not close to ' + b);

test('percent scheme weights graded parts only', () => {
  const s = E.validate({ unit: 'pct', parts: [
    { id: 'ex', name: 'Exams', weight: 60, items: ['1', '2'] },
    { id: 'hw', name: 'Homework', weight: 10, items: ['3'] },
    { id: 'fin', name: 'Final', weight: 30, match: 'final' }] });
  const r = E.compute(s, [item(1, 'E1', 70, 100), item(2, 'E2', 90, 100), item(3, 'HW', 100, 100)]);
  near(r.pct, (60 * 0.8 + 10 * 1) / 70 * 100);
  assert.strictEqual(r.letter, 'B-');
  near(r.left, 30);
  assert.deepStrictEqual(r.targets.map((t) => t.letter), ['B+', 'B']);
});

test('drop lowest waits until every item is in, and a what-if can replace the lowest', () => {
  const s = E.validate({ unit: 'pts', parts: [{ id: 'ex', name: 'Exams', weight: 300, cats: ['9'], count: 4, drop: 1 }] });
  const items = [item(1, 'Exam 1', 93, 100, { catId: '9' }), item(2, 'Exam 2', 91, 100, { catId: '9' }),
    item(3, 'Exam 3', 83, 100, { catId: '9' })];
  const r = E.compute(s, items);
  near(r.pct, 89);
  assert.strictEqual(r.parts[0].remaining, 1);
  near(E.compute(s, items, { whatIf: { ex: 95 } }).projected.pct, 93);
  near(E.compute(s, items, { whatIf: { ex: 50 } }).projected.pct, 89);
});

test('drop lowest with unknown count drops once there is more than one score', () => {
  const s = E.validate({ unit: 'pct', parts: [{ id: 'q', name: 'Quizzes', weight: 100, match: 'quiz', drop: 1 }] });
  near(E.compute(s, [item(1, 'Quiz 1', 2, 5), item(2, 'Quiz 2', 5, 5), item(3, 'Quiz 3', 4, 5)]).pct, 90);
  near(E.compute(s, [item(1, 'Quiz 1', 2, 5)]).pct, 40);
});

test('points scheme adds bonus and unlisted extra credit to points earned', () => {
  const s = E.validate({ unit: 'pts', parts: [
    { id: 'ex', name: 'Exams', weight: 180, cats: ['1'], count: 3 },
    { id: 'fin', name: 'Final', weight: 100, items: ['9'] },
    { id: 'al', name: 'Applied', bonus: true, cats: ['2'] }] });
  const items = [item(1, 'E1', 54, 60, { catId: '1' }), item(2, 'E2', 57, 60, { catId: '1' }), item(3, 'E3', 60, 60, { catId: '1' }),
    item(4, 'AL quiz', 3, 3, { catId: '2' }), item(5, 'Extra Credit', 2, 1), item(9, 'Final Exam', null, 100)];
  const r = E.compute(s, items);
  near(r.pct, (171 / 180 + 5 / 280) * 100);
  assert.strictEqual(r.unassigned.length, 0);
  assert.ok(r.parts.some((p) => p.id === '__extra' && p.earned === 2));
});

test('skipped items are ignored and zeros are reported', () => {
  const s = E.validate({ unit: 'pct', parts: [{ id: 'a', name: 'A', weight: 50, items: ['1'] }, { id: 'b', name: 'B', weight: 50, items: ['2'] }] });
  const items = [item(1, 'Paper', 90, 100), item(2, 'Project', 0, 20)];
  const r = E.compute(s, items);
  near(r.pct, 45);
  assert.deepStrictEqual(r.zeros.map((z) => z.id), ['2']);
  near(E.compute(s, items, { skip: ['2'] }).pct, 90);
});

test('explicit assignment beats category, category beats name pattern', () => {
  const s = E.validate({ unit: 'pct', parts: [
    { id: 'a', name: 'A', weight: 50, cats: ['7'] }, { id: 'b', name: 'B', weight: 50, match: 'quiz' }],
    assign: { 3: 'b', 4: '' } });
  assert.strictEqual(E.partOf(s, item(1, 'Quiz 1', 1, 1, { catId: '7' })), 'a');
  assert.strictEqual(E.partOf(s, item(2, 'Quiz 2', 1, 1)), 'b');
  assert.strictEqual(E.partOf(s, item(3, 'Essay', 1, 1, { catId: '7' })), 'b');
  assert.strictEqual(E.partOf(s, item(4, 'Quiz 4', 1, 1)), '');
  assert.strictEqual(E.partOf(s, item(5, 'Essay 2', 1, 1)), null);
});

test('auto scheme for a points gradebook matches earned over possible', () => {
  const objects = [
    { Id: 1, Name: 'HW 1', CategoryId: 10, MaxPoints: 10 }, { Id: 2, Name: 'HW 2', CategoryId: 10, MaxPoints: 10 },
    { Id: 3, Name: 'Midterm', CategoryId: 0, MaxPoints: 100 }, { Id: 4, Name: 'Bonus quiz', CategoryId: 0, MaxPoints: 5, IsBonus: true },
    { Id: 5, Name: 'Final', CategoryId: 0, MaxPoints: 100 }];
  const values = [
    { GradeObjectIdentifier: '1', GradeObjectType: 1, PointsNumerator: 8, PointsDenominator: 10 },
    { GradeObjectIdentifier: '3', GradeObjectType: 1, PointsNumerator: 85, PointsDenominator: 100 },
    { GradeObjectIdentifier: '4', GradeObjectType: 1, PointsNumerator: 5, PointsDenominator: 5 },
    { GradeObjectIdentifier: '10', GradeObjectType: 9, PointsNumerator: 8, PointsDenominator: 10 }];
  const items = E.buildItems(objects, values);
  assert.strictEqual(items.length, 5);
  const s = E.autoScheme(items, [{ Id: 10, Name: 'Homework', NumberOfLowestToDrop: 0 }], 'Points');
  near(E.compute(s, items).pct, (8 + 85 + 5) / 110 * 100);
});

test('text grades shown as numbers count out of 100, letters do not', () => {
  assert.deepStrictEqual(E.scoreOf({ DisplayedGrade: '66.27' }), { num: 66.27, den: 100 });
  assert.strictEqual(E.scoreOf({ DisplayedGrade: 'A-' }), null);
  assert.strictEqual(E.scoreOf({ PointsNumerator: 0, PointsDenominator: 0, DisplayedGrade: 'F' }), null);
});

test('validate rejects junk and normalises imports', () => {
  assert.throws(() => E.validate({ parts: [] }));
  assert.throws(() => E.validate('nope'));
  const s = E.validate({ unit: 'weird', scale: [[80, 'B'], [90, 'A'], ['x', 'Q']], parts: [{ name: 'Only', weight: '40', items: [5] }] });
  assert.strictEqual(s.unit, 'pct');
  assert.deepStrictEqual(s.scale, [[90, 'A'], [80, 'B']]);
  assert.strictEqual(s.assign['5'], s.parts[0].id);
  assert.deepStrictEqual(E.parseScale(E.formatScale(s.scale)), s.scale);
});

test('auto scheme treats an extra credit category as bonus points', () => {
  const objects = [{ Id: 1, Name: 'Exam 1', CategoryId: 10, MaxPoints: 100 }, { Id: 2, Name: 'EC', CategoryId: 11, MaxPoints: 1 }];
  const values = [
    { GradeObjectIdentifier: '1', GradeObjectType: 1, PointsNumerator: 90, PointsDenominator: 100 },
    { GradeObjectIdentifier: '2', GradeObjectType: 1, PointsNumerator: 2, PointsDenominator: 1 }];
  const items = E.buildItems(objects, values);
  const s = E.autoScheme(items, [{ Id: 10, Name: 'Exams' }, { Id: 11, Name: 'Extra Credit' }], 'Points');
  near(E.compute(s, items).pct, 92);
});

test('match is plain text with | alternatives, never a pattern', () => {
  const s = E.validate({ unit: 'pct', parts: [{ id: 'a', name: 'A', weight: 50, match: 'final|T4Score' }, { id: 'b', name: 'B', weight: 50, match: 'a.c|(x+)+$' }] });
  assert.strictEqual(E.partOf(s, item(1, 'FINAL EXAM', 1, 1)), 'a');
  assert.strictEqual(E.partOf(s, item(2, 't4scoreWithCurve', 1, 1)), 'a');
  assert.strictEqual(E.partOf(s, item(3, 'abc', 1, 1)), null);
  assert.strictEqual(E.partOf(s, item(4, 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx!', 1, 1)), null);
  assert.strictEqual(E.partOf(s, item(5, 'see a.c here', 1, 1)), 'b');
});

test('a new gradebook item falls back to the part whose name it contains, longest name first', () => {
  const s = E.validate({ unit: 'pts', parts: [
    { id: 'ex', name: 'Exams (best 3 of 4)', weight: 300, cats: ['9'] }, { id: 'fin', name: 'Final Exam', weight: 100 },
    { id: 'int', name: 'Interview Assignments', weight: 80 }, { id: 'hw', name: 'HW', weight: 20 }] });
  assert.strictEqual(E.partOf(s, item(1, 'Interview Assignment 1: The Business Founder', 1, 1)), 'int');
  assert.strictEqual(E.partOf(s, item(2, 'FINAL EXAM', 1, 1)), 'fin');
  assert.strictEqual(E.partOf(s, item(3, 'Exam 4', 1, 1)), 'ex');
  assert.strictEqual(E.partOf(s, item(4, 'HW 3', 1, 1)), null, 'names of three letters or fewer are too short to trust');
  assert.strictEqual(E.partOf(s, item(5, 'Resume', 1, 1)), null);
  const auto = E.autoScheme([item(6, 'Final Exam', 1, 1, { catId: '77' })], [{ Id: 9, Name: 'Final Exam' }], 'Points');
  assert.strictEqual(E.partOf(auto, item(7, 'Final Exam makeup', 1, 1)), null, 'gradebook estimates never guess by name');
});

test('rule: a final replaces the lowest exam only when it is higher', () => {
  const s = E.validate({ unit: 'pct', parts: [{ name: 'Exams', weight: 60, items: ['1', '2'], count: 2 }, { name: 'Final', weight: 40, items: ['3'] }],
    rules: [{ type: 'replace_lowest', from: 'Final', to: 'Exams' }] });
  assert.strictEqual(s.rules.length, 1);
  const exams = [item(1, 'E1', 60, 100), item(2, 'E2', 90, 100)];
  const hi = E.compute(s, exams.concat(item(3, 'F', 80, 100)));
  near(hi.pct, 0.6 * 85 + 0.4 * 80);
  assert.ok(/replaced your lowest score in Exams/.test(hi.notes[0]));
  const lo = E.compute(s, exams.concat(item(3, 'F', 50, 100)));
  near(lo.pct, 0.6 * 75 + 0.4 * 50);
  assert.strictEqual(lo.notes.length, 0);
  near(E.compute(s, exams, { whatIf: { [s.parts[1].id]: 100 } }).projected.pct, 0.6 * 95 + 0.4 * 100);
});

test('rule: an optional final with no weight is averaged with the lowest test', () => {
  const s = E.validate({ unit: 'pct', parts: [{ name: 'Tests', weight: 45, items: ['1', '2', '3'], count: 3 }, { name: 'Quizzes', weight: 55, items: ['4'] },
    { name: 'Optional Final', weight: 0, items: ['9'] }], rules: [{ type: 'average_lowest', from: 'Optional Final', to: 'Tests' }] });
  const items = [item(1, 'T1', 27, 30), item(2, 'T2', 24, 30), item(3, 'T3', 30, 30), item(4, 'Q', 5, 5)];
  near(E.compute(s, items).pct, 0.45 * 90 + 55);
  const opt = s.parts[2].id;
  near(E.compute(s, items, { whatIf: { [opt]: 100 } }).projected.pct, 0.45 * (27 + 27 + 30) / 90 * 100 + 55);
  near(E.compute(s, items, { whatIf: { [opt]: 60 } }).projected.pct, 0.45 * (27 + 21 + 30) / 90 * 100 + 55);
  near(E.compute(s, items.concat(item(9, 'Final', 60, 60))).pct, 0.45 * (27 + 27 + 30) / 90 * 100 + 55);
});

test('rule: a missed exam moves its weight to the final once the final has a score', () => {
  const s = E.validate({ unit: 'pct', parts: [{ name: 'Exam 1', weight: 20, items: ['1'] }, { name: 'Exam 2', weight: 20, items: ['2'] },
    { name: 'Final', weight: 60, items: ['3'] }], rules: [{ type: 'shift_weight', from: 'Exam 2', to: 'Final' }] });
  near(E.compute(s, [item(1, 'E1', 80, 100)]).pct, 80);
  const r = E.compute(s, [item(1, 'E1', 80, 100), item(3, 'F', 70, 100)]);
  near(r.pct, 0.2 * 80 + 0.8 * 70);
  assert.ok(/its weight moved to Final/.test(r.notes[0]));
  near(E.compute(s, [item(1, 'E1', 80, 100), item(2, 'E2', 90, 100), item(3, 'F', 70, 100)]).pct, 16 + 18 + 42);
});

test('rules are validated: unknown types, unknown parts, bonus parts and self-links are dropped', () => {
  const s = E.validate({ parts: [{ name: 'A', weight: 50 }, { name: 'B', weight: 50 }, { name: 'EC', bonus: true }], rules: [
    { type: 'delete_everything', from: 'A', to: 'B' }, { type: 'replace_lowest', from: 'A', to: 'Nope' },
    { type: 'replace_lowest', from: 'EC', to: 'A' }, { type: 'replace_lowest', from: 'A', to: 'a' }, 'junk', { type: 'average_lowest', from: 'b', to: 'A' }] });
  assert.deepStrictEqual(s.rules, [{ type: 'average_lowest', from: s.parts[1].id, to: s.parts[0].id }]);
  assert.deepStrictEqual(E.validate({ parts: [{ name: 'A', weight: 1 }] }).rules, []);
});

test('name guesses are reported, and source quotes are kept', () => {
  const s = E.validate({ unit: 'pts', parts: [{ name: 'Interview Assignments', weight: 80, source: '  Interview Assignments 80 points total  ' }, { name: 'Exams', weight: 300, cats: ['9'] }] });
  assert.strictEqual(s.parts[0].source, 'Interview Assignments 80 points total');
  const r = E.compute(s, [item(1, 'Interview Assignment 1', 38, 40), item(2, 'Exam 1', 90, 100, { catId: '9' })]);
  assert.deepStrictEqual(r.guessed, [{ id: '1', name: 'Interview Assignment 1', part: 'Interview Assignments' }]);
  assert.strictEqual(E.placeOf(s, item(2, 'Exam 1', 90, 100, { catId: '9' })).why, 'category');
  near(r.share, 1);
});

test('eLC\'s posted course grade is compared with ours, and only real disagreements are flagged', () => {
  const r = (pct, letter) => ({ pct, letter });
  assert.deepStrictEqual(E.readPosted('87.5 %'), { pct: 87.5 });
  near(E.readPosted('435 / 500').pct, 87);
  assert.deepStrictEqual(E.readPosted('B+'), { letter: 'B+' });
  assert.strictEqual(E.readPosted('W'), null);
  assert.strictEqual(E.readPosted(''), null);
  assert.strictEqual(E.disagree('88.4 %', [r(88, 'B')], 1), null, 'inside rounding slack');
  assert.strictEqual(E.disagree('84 %', [r(88, 'B')], 1).kind, 'pct');
  assert.strictEqual(E.disagree('91 %', [r(88, 'B'), r(93.8, 'A')], 1), null, 'inside the range');
  assert.strictEqual(E.disagree('B', [r(88, 'B')], 1), null);
  assert.strictEqual(E.disagree('A', [r(88, 'B'), r(93.8, 'A')], 1), null, 'either end of a range counts');
  assert.deepStrictEqual(E.disagree('C+', [r(88, 'B')], 1), { kind: 'letter', theirs: 'C+' });
  assert.strictEqual(E.disagree('S', [r(88, 'B')], 1), null, 'not a letter we can compare');
  assert.strictEqual(E.disagree('84 %', [{ pct: null, letter: '' }], 1), null, 'nothing computed yet');
});
