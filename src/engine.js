/* Dawgboard grade engine. Pure functions, no DOM, so it can be tested with node. */
const DawgEngine = (() => {
  const RULE_TYPES = ['replace_lowest', 'average_lowest', 'shift_weight'];
  const STD = [[93, 'A'], [90, 'A-'], [87, 'B+'], [83, 'B'], [80, 'B-'], [77, 'C+'], [73, 'C'], [70, 'C-'], [60, 'D'], [0, 'F']];
  const isNum = (v) => typeof v === 'number' && isFinite(v);
  const sum = (rows, key) => rows.reduce((a, r) => a + r[key], 0);

  /* A Brightspace grade value -> { num, den }, or null when it is not numeric. */
  const scoreOf = (v) => {
    if (!v) return null;
    if (isNum(v.PointsNumerator) && isNum(v.PointsDenominator) && v.PointsDenominator > 0) {
      return { num: v.PointsNumerator, den: v.PointsDenominator };
    }
    const shown = v.DisplayedGrade == null ? '' : String(v.DisplayedGrade);
    return /^\s*\d+(\.\d+)?\s*%?\s*$/.test(shown) ? { num: parseFloat(shown), den: 100 } : null;
  };

  /* Merge the gradebook's item list with the student's own values. */
  const buildItems = (objects, values) => {
    const vals = new Map();
    (values || []).forEach((v) => {
      if ([7, 8, 9].indexOf(v.GradeObjectType) === -1) vals.set(String(v.GradeObjectIdentifier), v);
    });
    const shownOf = (v) => (v && v.DisplayedGrade != null ? String(v.DisplayedGrade).trim() : '');
    const items = (objects || []).map((o) => {
      const id = String(o.Id);
      const v = vals.get(id);
      vals.delete(id);
      return { id, name: o.Name || '', catId: o.CategoryId ? String(o.CategoryId) : '',
        max: isNum(o.MaxPoints) ? o.MaxPoints : null, weight: isNum(o.Weight) ? o.Weight : null,
        bonus: !!o.IsBonus, excluded: !!o.ExcludeFromFinalGradeCalculation, score: scoreOf(v), shown: shownOf(v) };
    });
    vals.forEach((v, id) => items.push({ id, name: v.GradeObjectName || '', catId: '', max: null, weight: null,
      bonus: false, excluded: false, score: scoreOf(v), shown: shownOf(v) }));
    return items;
  };

  /* Which part an item belongs to: a part id, '' (deliberately not counted), or null (nothing claims it).
     Order: explicit assignment, then gradebook category, then name text.
     match is plain text, never a pattern: alternatives separated by |, each found anywhere in the item name. */
  const placeOf = (scheme, item) => {
    const a = scheme.assign && scheme.assign[item.id];
    if (a !== undefined) return { part: scheme.parts.some((p) => p.id === a) ? a : '', why: 'assigned' };
    for (const p of scheme.parts) if (item.catId && p.cats && p.cats.indexOf(item.catId) !== -1) return { part: p.id, why: 'category' };
    const name = item.name.toLowerCase();
    for (const p of scheme.parts) {
      if (p.match && p.match.toLowerCase().split('|').some((t) => t.trim() && name.indexOf(t.trim()) !== -1)) return { part: p.id, why: 'text' };
    }
    /* Last resort for saved weights: an item whose name contains a part's name, such as a new
       "Interview Assignment 1" for the part "Interview Assignments". The longest part name wins.
       This is a guess, so compute() reports it for the student to confirm. */
    if (scheme.source !== 'auto') {
      let best = null, len = 3;
      for (const p of scheme.parts) {
        const key = String(p.name || '').toLowerCase().split('(')[0].trim().replace(/s$/, '');
        if (key.length > len && name.indexOf(key) !== -1) { best = p.id; len = key.length; }
      }
      if (best) return { part: best, why: 'name' };
    }
    if (scheme.unit === 'pts' && /extra\s*credit|bonus/i.test(item.name)) return { part: '__extra', why: 'extra' };
    return { part: null, why: '' };
  };
  const partOf = (scheme, item) => placeOf(scheme, item).part;

  /* Default scheme built from the gradebook itself, for courses with no syllabus weights saved. */
  const autoScheme = (items, cats, system) => {
    const weighted = system === 'Weighted';
    const s = { unit: weighted ? 'pct' : 'pts', scale: STD.map((r) => r.slice()), notes: '', parts: [], assign: {}, source: 'auto' };
    (cats || []).forEach((c) => {
      if (c.ExcludeFromFinalGrade) return;
      const p = { id: 'c' + c.Id, name: c.Name || 'Category', cats: [String(c.Id)], drop: c.NumberOfLowestToDrop || 0, count: 0 };
      if (!weighted && /extra\s*credit|bonus/i.test(p.name)) { p.bonus = true; p.weight = 0; }
      else if (weighted) p.weight = isNum(c.Weight) ? c.Weight : 0; else { p.dyn = true; p.weight = 0; }
      s.parts.push(p);
    });
    const live = new Set();
    s.parts.forEach((p) => p.cats.forEach((id) => live.add(id)));
    let other = null, bonus = null;
    items.forEach((it) => {
      if (it.bonus) {
        if (!bonus) { bonus = { id: 'bonus', name: 'Bonus', bonus: true, weight: 0, drop: 0, count: 0 }; s.parts.push(bonus); }
        s.assign[it.id] = 'bonus';
      } else if (it.excluded || (it.catId && !live.has(it.catId))) {
        s.assign[it.id] = '';
      } else if (!it.catId && weighted) {
        s.parts.push({ id: 'i' + it.id, name: it.name, weight: it.weight || 0, drop: 0, count: 0 });
        s.assign[it.id] = 'i' + it.id;
      } else if (!it.catId) {
        if (!other) { other = { id: 'other', name: 'Other items', dyn: true, weight: 0, drop: 0, count: 0 }; s.parts.push(other); }
        s.assign[it.id] = 'other';
      }
    });
    return s;
  };

  /* Standing on graded work. opts.skip: item ids to ignore. opts.whatIf: { partId: percent } for work still to come. */
  const compute = (scheme, items, opts) => {
    opts = opts || {};
    const skip = new Set(opts.skip || []);
    const pts = scheme.unit === 'pts';
    const groups = new Map();
    const unassigned = [], guessed = [];
    scheme.parts.forEach((p) => groups.set(p.id, []));
    items.forEach((it) => {
      const place = placeOf(scheme, it), pid = place.part;
      if (place.why === 'name' && it.score && !skip.has(it.id)) {
        guessed.push({ id: it.id, name: it.name, part: (scheme.parts.find((p) => p.id === pid) || {}).name || '' });
      }
      if (pid === null) { if (it.score && !skip.has(it.id)) unassigned.push({ id: it.id, name: it.name }); return; }
      if (pid === '') return;
      if (!groups.has(pid)) groups.set(pid, []);
      groups.get(pid).push(it);
    });
    const parts = scheme.parts.slice();
    if (groups.has('__extra')) parts.push({ id: '__extra', name: 'Extra Credit', bonus: true });

    const run = (whatIf) => {
      let total = 0, got = 0, done = 0, bonus = 0;
      const zeros = [], notes = [];
      /* 1. Each part's scores, plus what-if rows for work still to come. */
      const work = parts.map((p) => {
        const graded = groups.get(p.id).filter((it) => it.score && !skip.has(it.id));
        const list = graded.map((it) => ({ num: it.score.num, den: it.score.den }));
        if (p.bonus) return { p, list };
        if (!whatIf) graded.forEach((it) => { if (it.score.num === 0) zeros.push({ id: it.id, name: it.name }); });
        const remaining = p.count ? Math.max(0, p.count - list.length) : (list.length ? 0 : 1);
        const guess = whatIf && whatIf[p.id];
        if (isNum(guess) && remaining) {
          const den = list.length ? sum(list, 'den') / list.length : 100;
          for (let i = 0; i < remaining; i++) list.push({ num: den * guess / 100, den });
        }
        return { p, list, remaining, weight: p.weight || 0 };
      });
      /* 2. Syllabus rules that link one part to another. */
      const byId = {};
      work.forEach((w) => { byId[w.p.id] = w; });
      (scheme.rules || []).forEach((rule) => {
        const from = byId[rule.from], to = byId[rule.to];
        if (!from || !to || from === to || from.p.bonus || to.p.bonus) return;
        if (rule.type === 'shift_weight') {
          if (!from.list.length && to.list.length && from.weight) {
            to.weight += from.weight; from.weight = 0;
            notes.push(from.p.name + ' has no score, so its weight moved to ' + to.p.name + '.');
          }
          return;
        }
        const den = sum(from.list, 'den');
        if (!den || !to.list.length) return;
        const src = sum(from.list, 'num') / den;
        const low = to.list.reduce((x, y) => (y.num / y.den < x.num / x.den ? y : x));
        const lowPct = low.num / low.den;
        if (rule.type === 'replace_lowest') {
          if (src <= lowPct) return;
          low.num = low.den * src;
          notes.push(from.p.name + ' replaced your lowest score in ' + to.p.name + '.');
        } else if (rule.type === 'average_lowest') {
          low.num = low.den * (lowPct + src) / 2;
          notes.push(from.p.name + ' was averaged with your lowest score in ' + to.p.name + '.');
        }
      });
      /* 3. Drops, scores and weights. */
      const rows = work.map((w) => {
        const p = w.p;
        let list = w.list;
        if (p.bonus) {
          const n = sum(list, 'num'), d = sum(list, 'den');
          const add = pts ? n : (d ? (p.weight || 0) * n / d : 0);
          bonus += add;
          return { id: p.id, name: p.name, bonus: true, earned: add };
        }
        list.sort((x, y) => x.num / x.den - y.num / y.den);
        const drop = p.drop || 0;
        if (drop && (p.count ? list.length >= p.count : list.length > drop)) list = list.slice(drop);
        const n = sum(list, 'num'), d = sum(list, 'den');
        const score = d ? n / d : null;
        const need = p.count ? Math.max(1, p.count - drop) : 0;
        const frac = !list.length ? 0 : need ? Math.min(1, list.length / need) : 1;
        const weight = p.dyn ? d : w.weight;
        total += weight;
        if (score != null) { got += weight * frac * score; done += weight * frac; }
        return { id: p.id, name: p.name, weight, score, frac, remaining: w.remaining, dyn: !!p.dyn };
      });
      const pct = done ? (got / done) * 100 + (pts ? (bonus / total) * 100 : bonus) : null;
      return { rows, pct, total, got, done, bonus, zeros, notes };
    };

    const letterOf = (pct) => (scheme.scale.find((r) => pct >= r[0]) || scheme.scale[scheme.scale.length - 1] || [0, ''])[1];
    const base = run(null);
    const out = { unit: pts ? 'pts' : 'pct', parts: base.rows, pct: base.pct, letter: base.pct == null ? '' : letterOf(base.pct),
      zeros: base.zeros, unassigned, guessed, notes: base.notes, share: base.total ? base.done / base.total : 0,
      left: 0, targets: [], projected: null };
    if (base.pct != null) {
      const left = base.total - base.done;
      if (left > 0.001) {
        out.left = left;
        const bonusAbs = pts ? base.bonus : base.bonus * base.total / 100;
        for (const r of scheme.scale) {
          const need = ((r[0] / 100) * base.total - base.got - bonusAbs) / left * 100;
          if (need > 100) continue;
          out.targets.push({ letter: r[1], need: Math.max(0, need) });
          if (need <= 0 || out.targets.length === 2) break;
        }
      }
    }
    const wi = opts.whatIf || {};
    if (Object.keys(wi).some((k) => isNum(wi[k]))) {
      const p = run(wi);
      if (p.pct != null) out.projected = { pct: p.pct, letter: letterOf(p.pct), notes: p.notes };
    }
    return out;
  };

  /* Clean up a scheme from storage, a seed file, a classmate or an AI reply. Throws on junk. */
  const validate = (raw) => {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.parts) || !raw.parts.length) {
      throw new Error('That does not look like Dawgboard weights.');
    }
    const s = { unit: raw.unit === 'pts' ? 'pts' : 'pct', notes: typeof raw.notes === 'string' ? raw.notes.slice(0, 400) : '',
      parts: [], assign: {}, source: raw.source === 'auto' ? 'auto' : 'syllabus' };
    const scale = (Array.isArray(raw.scale) ? raw.scale : [])
      .filter((r) => Array.isArray(r) && isNum(Number(r[0])) && r[1])
      .map((r) => [Number(r[0]), String(r[1]).slice(0, 4)]);
    s.scale = (scale.length ? scale : STD.map((r) => r.slice())).sort((a, b) => b[0] - a[0]);
    const seen = new Set();
    raw.parts.slice(0, 40).forEach((p, i) => {
      if (!p || typeof p !== 'object') return;
      let id = String(p.id || 'p' + (i + 1));
      while (seen.has(id) || id === '__extra') id += 'x';
      seen.add(id);
      const int = (v) => Math.max(0, Math.floor(Number(v) || 0));
      const part = { id, name: String(p.name || 'Part ' + (i + 1)).slice(0, 80), weight: Math.max(0, Number(p.weight) || 0),
        drop: int(p.drop), count: int(p.count) };
      if (p.bonus) part.bonus = true;
      if (p.dyn) part.dyn = true;
      if (Array.isArray(p.cats) && p.cats.length) part.cats = p.cats.map(String);
      if (typeof p.match === 'string' && p.match) part.match = p.match.slice(0, 120);
      if (typeof p.source === 'string' && p.source.trim()) part.source = p.source.trim().slice(0, 240);
      if (Array.isArray(p.items)) p.items.forEach((x) => { s.assign[String(x)] = id; });
      s.parts.push(part);
    });
    if (raw.assign && typeof raw.assign === 'object') {
      Object.keys(raw.assign).forEach((k) => { s.assign[k] = String(raw.assign[k] || ''); });
    }
    if (!s.parts.length) throw new Error('No grade parts found.');
    /* Rules may name a part by id or, as an AI reply does, by its name. */
    const idOf = (ref) => {
      const key = String(ref == null ? '' : ref).trim().toLowerCase();
      const hit = s.parts.find((p) => p.id.toLowerCase() === key) || s.parts.find((p) => p.name.toLowerCase() === key);
      return hit && !hit.bonus ? hit.id : null;
    };
    s.rules = (Array.isArray(raw.rules) ? raw.rules : []).slice(0, 10)
      .map((r) => (r && RULE_TYPES.indexOf(r.type) !== -1 ? { type: r.type, from: idOf(r.from), to: idOf(r.to) } : null))
      .filter((r) => r && r.from && r.to && r.from !== r.to);
    return s;
  };

  /* eLC's own course grade can be a letter ("B+"), a percentage ("87.5 %") or points ("435 / 500"). */
  const readPosted = (text) => {
    const t = String(text == null ? '' : text).trim();
    const pct = t.match(/(\d+(?:\.\d+)?)\s*%/);
    if (pct) return { pct: parseFloat(pct[1]) };
    const frac = t.match(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
    if (frac && parseFloat(frac[2]) > 0) return { pct: parseFloat(frac[1]) / parseFloat(frac[2]) * 100 };
    const letter = t.match(/^[A-F][+-]?(?![A-Za-z])/);
    return letter ? { letter: letter[0] } : null;
  };
  /* Does eLC's posted course grade disagree with our results? Pass more than one result when the standing is a
     range. Null when they agree or cannot be compared (nothing computed, or a grade like S, W or I). */
  const disagree = (posted, results, slack) => {
    const p = readPosted(posted);
    const rs = (results || []).filter((r) => r && r.pct != null);
    if (!p || !rs.length) return null;
    if (p.letter) return rs.some((r) => r.letter === p.letter) ? null : { kind: 'letter', theirs: p.letter };
    const pcts = rs.map((r) => r.pct), by = slack == null ? 1 : slack;
    return p.pct >= Math.min.apply(null, pcts) - by && p.pct <= Math.max.apply(null, pcts) + by ? null : { kind: 'pct', theirs: p.pct };
  };

  const formatScale = (scale) => scale.map((r) => r[0] + ' ' + r[1]).join(', ');
  const parseScale = (text) => String(text).split(',').map((t) => t.trim().match(/^(\d+(?:\.\d+)?)\s+(\S+)$/))
    .filter(Boolean).map((m) => [parseFloat(m[1]), m[2]]);

  return { STD, RULE_TYPES, scoreOf, buildItems, placeOf, partOf, autoScheme, compute, validate, formatScale, parseScale, readPosted, disagree };
})();
if (typeof module !== 'undefined') module.exports = DawgEngine;
