import test from 'node:test'; import assert from 'node:assert/strict'; import * as L from './logic.js';
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const H = o => ({ id: 'h_1', name: 'x', measure: 'count', target: 2, start: '2026-12-01', days: [0,1,2,3,4,5,6], parts: [], ...o });
const LG = (h, o) => new Map(Object.entries(o).map(([d, v]) => [L.logId(d, h.id), { h: h.id, d, v, t: L.target(h) }]));

test('الفترات: السبت أول الأسبوع، وآخر السنة', () => {
  assert.deepEqual(L.period('week', '2026-12-29', 6), { scope: 'week', start: '2026-12-26', end: '2027-01-01' });
  assert.equal(L.period('month', '2028-02-10').end, '2028-02-29');
  assert.equal(L.shift('month', '2026-12-31', 1), '2027-01-01');
  assert.equal(L.planEnd({ s: 'week', d: '2026-12-26' }), '2027-01-01');
});
test('الأوزان: تساوي، ومحدد مع تلقائي، ومجموع مش 100', () => {
  L.shares([{}, {}, {}, {}]).forEach(x => near(x, .25));
  const s = L.shares([{ w: 50 }, {}, { w: null }]); near(s[0], .5); near(s[1], .25);
  const o = L.shares([{ w: 100 }, { w: 100 }]); near(o[0], .5);
  near(L.shares([{ w: 0 }, { w: 0 }])[0], .5);
});
test('المهام الفرعية أوزانها متساوية، ومن غيرها التقدم من المهمة نفسها', () => {
  near(L.taskPct({ status: 'open', parts: [{ w: 70, done: true }, {}, {}, {}] }), .25);
  assert.deepEqual([L.taskPct({ status: 'open', parts: [] }), L.taskPct({ status: 'done' })], [0, 1]);
  assert.equal(L.taskPct({ status: 'done', parts: [{}] }), 1);
});
test('خطة العادة بتتملي بالترتيب، والتعليم اليدوي مبيتحسبش مرتين', () => {
  const parts = [{ id: 'a', total: 20 }, { id: 'b', total: 20 }];
  near(L.habitPlan(H({ parts }), 30).pct, .75);
  const m = L.habitPlan(H({ parts: [{ id: 'a', total: 20, done: true, used: 10 }, parts[1]] }), 10);
  near(m.pct, .5); assert.equal(m.remaining, 20);
});
test('الالتزام: اليوم الناقص نسبي، والنهارده الفاضي مش محسوب', () => {
  const h = H({ start: '2026-12-27' }), g = LG(h, { '2026-12-27': 2, '2026-12-28': 1 });
  near(L.adherence([h], g, '2026-12-01', '2026-12-31', '2026-12-29').pct, .75);
  assert.equal(L.adherence([h], g, '2026-12-01', '2026-12-31', '2026-12-30').n, 3);
});
test('السلسلة بتتخطى الأيام اللي مش مطلوبة', () => {
  const h = H({ target: 1, days: [0, 2] }); // أحد وثلاثاء
  assert.equal(L.streak(h, LG(h, { '2026-12-27': 1, '2026-12-22': 1 }), '2026-12-29'), 2);
});
test('توقع الانتهاء والتأخير عن المستهدف', () => {
  const h = H({ start: '2026-12-26', goal: '2027-01-02', parts: [{ id: 'a', total: 20 }] });
  const f = L.forecast(h, LG(h, { '2026-12-26': 1, '2026-12-27': 1, '2026-12-28': 1, '2026-12-29': 1 }), '2026-12-29');
  assert.equal(f.eta, '2027-01-14'); assert.ok(f.late); near(f.need, 16 / 5);
});
test('المهام: المتأخر والمترحل محسوبين على فترتهم الأصلية', () => {
  const t = (o) => ({ status: 'open', parts: [], hist: [], area: 'شغل', ...o }), day = d => ({ s: 'day', d });
  const ts = [t({ plan: day('2026-12-27') }), t({ plan: day('2026-12-30'), hist: ['2026-12-26'] }), t({ status: 'done', doneAt: '2026-12-28', plan: day('2026-12-27') }), t({ status: 'cancel', plan: day('2026-12-27') }), t({ parts: [{ id: 'p', date: '2026-12-28' }] })];
  const r = L.taskStats(ts, '2026-12-26', '2026-12-29', '2026-12-29');
  assert.deepEqual([r.planned, r.done, r.late, r.lateDone, r.moved, r.finished], [4, 1, 2, 1, 1, 1]);
});
test('المدة: مهمة 5 أيام بتغطي أيامها ومتتأخرش غير بعد آخر يوم', () => {
  const plan = { s: 'day', d: '2026-12-29', n: 5 };
  assert.equal(L.planEnd(plan), '2027-01-02');
  assert.ok(L.covers(plan, '2027-01-02') && !L.covers(plan, '2027-01-03'));
  assert.ok(!L.isLate({ plan }, '2027-01-02') && L.isLate({ plan }, '2027-01-03'));
  near(L.dayMin({ min: 300, plan }), 60);
});
test('تقدم المشروع موزون بالمدة، والمفروض محسوب لحد امبارح', () => {
  const T = '2027-01-11', ts = [
    { status: 'done', days: 6, plan: { s: 'day', d: '2027-01-01', n: 6 } },
    { status: 'open', days: 10, parts: [{ done: true }, {}], plan: { s: 'day', d: '2027-01-06', n: 10 } },
    { status: 'open', days: 4 }, { status: 'cancel', days: 50 }];
  const r = L.projStats(ts, T);
  near(r.pct, 11 / 20); near(r.planned, 11 / 20);
  assert.deepEqual([r.n, r.done, r.late, r.start, r.end], [3, 1, 0, '2027-01-01', '2027-01-15']);
  assert.equal(L.projStats([], T).pct, 0);
});
test('أكواد WBS، والقسم اللي أبوه اتحذف يطلع لفوق', () => {
  const secs = [{ id: 'a' }, { id: 'b' }, { id: 'c', parent: 'a' }, { id: 'd', parent: 'c' }, { id: 'e', parent: 'gone' }];
  assert.deepEqual(L.wbs(secs).map(x => x.s.id + x.code), ['a1', 'c1.1', 'd1.1.1', 'b2', 'e3']);
  assert.deepEqual(L.secTree(secs, 'a'), ['a', 'c', 'd']);
});
test('كتابة الأنشطة سطر سطر، ورا بعض أو مع بعض', () => {
  const a = L.parseActs('حفر: 5\n\nصب خرسانة: ٣ أيام\nدرس 1', '2026-12-30', true);
  assert.deepEqual(a.map(x => [x.name, x.days, x.plan.d]), [['حفر', 5, '2026-12-30'], ['صب خرسانة', 3, '2027-01-04'], ['درس 1', 0, '2027-01-07']]);
  assert.equal(L.parseActs('حفر: 5\nردم: 2', '2026-12-30', false)[1].plan.d, '2026-12-30');
  assert.equal(L.parseActs('حفر: 5', '', true)[0].plan, null);
});
const R = (u, a, o = {}) => ({ u, n: 1, a, cur: a, ...o });
test('مواعيد التكرار: يومي وأسبوعي وشهري وسنوي', () => {
  assert.deepEqual(L.occs(R('day', '2026-12-30', { n: 2 }), '2026-12-29', '2027-01-04'), ['2026-12-30', '2027-01-01', '2027-01-03']);
  assert.deepEqual(L.occs(R('week', '2026-12-28', { w: [1, 4], n: 2 }), '2026-12-27', '2027-01-20'), ['2026-12-28', '2026-12-31', '2027-01-11', '2027-01-14']);
  assert.deepEqual(L.occs(R('month', '2027-01-31'), '2027-01-01', '2027-04-30'), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  assert.deepEqual(L.occs(R('year', '2028-02-29'), '2028-02-29', '2032-12-31'), ['2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29']);
  assert.equal(L.nextOcc(R('month', '2027-03-05'), '2026-01-01'), '2027-03-05');
  assert.equal(L.nextOcc(R('day', '2027-01-01', { until: '2027-01-02' }), '2027-01-02'), null);
  assert.equal(L.nthOcc(R('week', '2027-01-04'), 5), '2027-02-01');
});
const RT = o => ({ id: 't_1', name: 'x', status: 'open', min: 30, days: 0, hist: [], parts: [], plan: { s: 'day', d: o.rep.cur }, ...o });
const put = (ts, ch) => { const m = new Map(ts.map(t => [t.id, t])); for (const [id, d] of ch) d ? m.set(id, { ...d, id }) : m.delete(id); return [...m.values()]; };
test('خلصت: تتسجل النهارده وترجع في معادها، والتقارير تحسبها', () => {
  const t = RT({ rep: R('week', '2026-12-28'), parts: [{ id: 'p', done: true, doneAt: '2026-12-30', date: '2026-12-28' }], rem: { t: '09:00' } });
  const ts = put([t], L.finishRep(t, '2026-12-30')), m = ts.find(x => x.id === 't_1'), run = ts.find(x => x.from);
  assert.deepEqual([m.status, m.plan.d, m.rep.cur, m.parts[0].done, m.parts[0].date], ['open', '2027-01-04', '2027-01-04', false, '2027-01-04']);
  assert.deepEqual([run.status, run.doneAt, run.occ, run.rep, run.rem], ['done', '2026-12-30', '2026-12-28', undefined, undefined]);
  const s = L.taskStats(ts, '2026-12-26', '2027-01-01', '2026-12-30');
  assert.deepEqual([s.planned, s.done, s.lateDone, s.finished], [2, 2, 2, 2]);
  const back = put(ts, L.undoRun(run, ts));
  assert.equal(back.length, 1); assert.deepEqual([back[0].plan.d, back[0].rep.cur, back[0].status], ['2026-12-28', '2026-12-28', 'open']);
});
test('المرات اللي فاتت تتسجل لوحدها من غير ما تتكرر', () => {
  const t = L.roll(RT({ rep: R('day', '2026-12-26') }), '2026-12-29');
  assert.equal(t.plan.d, '2026-12-29'); assert.deepEqual(t.miss, ['2026-12-26', '2026-12-27', '2026-12-28']);
  assert.equal(L.roll(t, '2026-12-29'), t);
  const ts = put([t], L.finishRep(t, '2026-12-29'));
  const x = L.repStats(ts[0], ts, '2026-12-01', '2026-12-31', '2026-12-29'); assert.deepEqual([x.done, x.missed, x.streak], [1, 3, 1]);
  assert.equal(L.taskStats(ts, '2026-12-26', '2026-12-29', '2026-12-29').rate, .25);
  const wk = RT({ rep: R('week', '2026-12-28') }); assert.equal(L.roll(wk, '2026-12-30'), wk); assert.ok(L.isLate({ plan: wk.plan }, '2026-12-30'));
});
test('آخر مرة تقفل المهمة، والتفويت يتسجل', () => {
  const t = RT({ rep: R('day', '2026-12-28', { until: '2026-12-29' }) });
  const s = L.skipRep(t, '2026-12-28'); assert.deepEqual([s.plan.d, s.miss], ['2026-12-29', ['2026-12-28']]);
  const end = L.finishRep(s, '2026-12-29'); assert.equal(end.length, 1); assert.equal(end[0][1].status, 'done');
  assert.equal(L.skipRep(s, '2026-12-29').status, 'cancel');
});
test('التذكير: بالوقت المحلي، للجاي بس، وكل المرات الجاية', () => {
  const now = new Date(2026, 11, 29, 10, 0), t = RT({ rep: R('day', '2026-12-29'), rem: { t: '09:30', b: 0 } });
  const r = L.reminders([t], now);
  assert.equal(r.length, 30); assert.equal(+new Date(r[0].at), +new Date(2026, 11, 30, 9, 30));
  assert.equal(+new Date(L.reminders([{ ...t, rep: null, plan: { s: 'day', d: '2027-01-05' }, rem: { t: '08:00', b: 1 } }], now)[0].at), +new Date(2027, 0, 4, 8, 0));
  assert.equal(L.reminders([{ ...t, status: 'done' }], now).length, 0);
});
test('ملخص الصبح: كل يوم بحالته، والمتكررة واللي هتتأخر محسوبين', () => {
  const ts = [RT({ id: 'a', name: 'يومية', prio: 2, rep: R('day', '2026-12-29') }), { id: 'b', name: 'مرة', prio: 1, status: 'open', plan: { s: 'day', d: '2026-12-29' } }];
  const b = L.briefs(ts, [], '07:30', new Date(2026, 11, 29, 6, 0));
  assert.equal(b.length, 14); assert.equal(+new Date(b[0].at), +new Date(2026, 11, 29, 7, 30));
  assert.equal(b[0].body, 'عندك مهمتين. ابدأ بـ «مرة».'); assert.equal(b[1].body, 'عندك مهمة واحدة ومتأخرة واحدة. ابدأ بـ «يومية».');
  assert.equal(L.briefs([], [], '07:30', new Date(2026, 11, 29, 8, 0))[0].body, 'يومك لسه فاضي. اختار أهم حاجة وابدأ بيها.');
});
test('«خلصت» بتقفل المهام الفرعية، وإلغاؤها بيرجّع اللي اتقفل لوحده', () => {
  const t = { status: 'open', parts: [{ id: 'a', done: true, doneAt: '2026-12-28' }, { id: 'b' }] }, c = L.closeParts(t, '2026-12-29');
  assert.ok(c.every(p => p.done)); assert.equal(c[0].doneAt, '2026-12-28');
  assert.deepEqual(L.openParts({ parts: c }).map(p => p.done), [true, false]);
  assert.deepEqual(L.openParts({ parts: [{ done: true }, { done: true }] }).map(p => p.done), [false, false]);
});
test('العادة بمهام فرعية: يومها بنسبة اللي خلص، وتعديل القائمة ميغيرش اللي فات', () => {
  const h = H({ measure: 'check', start: '2026-12-27', subs: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }] }), d = '2026-12-28', id = L.logId(d, h.id);
  const l = L.dayLog(h, d, 0, ['a', 'b', 'c']), g = new Map([[id, l]]);
  near(L.dayFrac(h, d, g), .75); assert.equal(l.v, 0);
  near(L.dayFrac({ ...h, subs: [{ id: 'a' }] }, d, g), .75);
  near(L.adherence([h], g, '2026-12-27', d, '2026-12-29').pct, .375);
  assert.equal(L.dayLog(h, d, 0, ['a', 'b', 'c', 'd']).v, 1); assert.equal(L.dayLog(h, d, 1, []), null);
  assert.deepEqual(L.subsDone(h, { v: 1, t: 1 }), ['a', 'b', 'c', 'd']); assert.deepEqual(L.subsDone(h, l), ['a', 'b', 'c']);
  const q = H({ subs: h.subs }), m = L.dayLog(q, d, 5, ['a']); assert.equal(m.v, 5); near(L.dayFrac(q, d, new Map([[id, m]])), .25);
});
test('المهام الفرعية بتدخل نسبة التنفيذ حتى لو المهمة أو المرة ماخلصتش', () => {
  const plan = { s: 'day', d: '2026-12-28' }, ps = [{ id: 'a', done: true }, { id: 'b' }];
  const s = L.taskStats([{ status: 'open', plan, parts: ps }, { status: 'done', doneAt: '2026-12-28', plan }], '2026-12-28', '2026-12-28', '2026-12-29');
  near(s.rate, .75); assert.deepEqual([s.done, s.late], [1, 1]);
  const t = L.roll(RT({ rep: R('day', '2026-12-28'), parts: ps }), '2026-12-29');
  assert.ok(t.parts.every(p => !p.done)); near(L.taskStats([t], '2026-12-28', '2026-12-28', '2026-12-29').rate, .5);
  near(L.repStats(t, [t], '2026-12-28', '2026-12-28', '2026-12-29').rate, .5);
});
test('تذكير الملاحظة: مرة واحدة أو متكرر، واللي فات مبيتبعتش', () => {
  const now = new Date(2026, 11, 29, 10, 0), N = rem => ({ id: 'n_1', title: '', text: 'أول سطر\nباقي الكلام', rem });
  assert.equal(L.noteName(N()), 'أول سطر'); assert.equal(L.noteName({ title: ' ', text: '' }), 'ملاحظة من غير عنوان');
  const one = L.reminders([], now, [N({ d: '2026-12-29', t: '11:00', u: null })]);
  assert.equal(one.length, 1); assert.deepEqual([one[0].task, one[0].title, one[0].body, +new Date(one[0].at)], ['n_1', 'أول سطر', 'باقي الكلام', +new Date(2026, 11, 29, 11, 0)]);
  assert.equal(L.reminders([], now, [N({ d: '2026-12-29', t: '09:00', u: null })]).length, 0);
  assert.equal(L.noteNext(N({ d: '2026-12-01', t: '09:00', u: 'day' }), now).getDate(), 30);
  assert.equal(L.noteNext(N({ d: '2026-12-22', t: '11:00', u: 'week' }), now).getDate(), 29);
  assert.ok(L.noteDue(N({ d: '2026-11-29', t: '09:00', u: 'month' }), '2026-12-29')); assert.ok(!L.noteDue(N({ d: '2026-12-28', t: '09:00', u: null }), '2026-12-29'));
  assert.equal(L.reminders([], now).length, 0); assert.ok(L.noteNext(N({ d: '2027-05-05', t: '09:00', u: 'year' }), now));
});
test('عادة في «بعدين» مش مطلوبة ولا بتأثر على اللي فات، وبتبدأ من يوم ما تتفعل', () => {
  const T = '2026-12-29', Y = '2026-12-28', idea = L.setLater(H({ start: '2026-12-20' }), true, '2026-12-20');
  assert.ok(L.isLater(idea)); assert.ok(!L.isDue(idea, T)); assert.ok(!L.liveIn(idea, '2026-12-01', '2026-12-31'));
  assert.equal(L.adherence([idea], new Map(), '2026-12-20', T, T).n, 0);
  const on = L.setLater(idea, false, T); assert.equal(on.start, T); assert.ok(L.isDue(on, T)); assert.ok(!L.isLater(on));
  const p = L.setLater(H({ start: '2026-12-20' }), true, '2026-12-25');
  assert.ok(L.isDue(p, '2026-12-24')); assert.ok(!L.isDue(p, '2026-12-25')); assert.ok(L.liveIn(p, '2026-12-20', '2026-12-26')); assert.ok(!L.liveIn(p, '2026-12-26', T));
  const r = L.setLater(p, false, T); assert.ok(!L.isDue(r, Y)); assert.ok(L.isDue(r, T)); assert.equal(r.start, '2026-12-20');
  const l = L.setLater(H({ start: '2026-12-20' }), true, T, true); assert.ok(L.isDue(l, T)); assert.ok(!L.isDue(l, '2026-12-30'));
  assert.deepEqual(L.setLater(l, false, T).off, []); assert.equal(L.setLater(on, false, T), on);
});
