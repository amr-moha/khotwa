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
test('نسبة المهمة من أوزان أجزائها', () => {
  near(L.taskPct({ status: 'open', parts: [{ w: 70, done: true }, {}] }), .7);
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
