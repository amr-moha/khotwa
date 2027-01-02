// الحسابات فقط: لا تلمس الشاشة ولا التخزين، عشان نقدر نختبرها لوحدها.
// كل التواريخ نصوص محلية بصيغة YYYY-MM-DD، فالمقارنة بينها مقارنة نصوص عادية.

const pad = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d); };
export const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 864e5);
export const eachDay = (from, to) => { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };

// ---------- الفترات ----------
export function period(scope, date, weekStart = 6) {
  const d = toDate(date), y = d.getFullYear(), m = d.getMonth();
  if (scope === 'day') return { scope, start: date, end: date };
  if (scope === 'week') {
    const start = addDays(date, -((d.getDay() - weekStart + 7) % 7));
    return { scope, start, end: addDays(start, 6) };
  }
  if (scope === 'month') return { scope, start: iso(new Date(y, m, 1)), end: iso(new Date(y, m + 1, 0)) };
  return { scope, start: `${y}-01-01`, end: `${y}-12-31` };
}
export function shift(scope, date, n, weekStart = 6) {
  const p = period(scope, date, weekStart), d = toDate(p.start);
  if (scope === 'day') return addDays(date, n);
  if (scope === 'week') return addDays(p.start, 7 * n);
  if (scope === 'month') return iso(new Date(d.getFullYear(), d.getMonth() + n, 1));
  return `${d.getFullYear() + n}-01-01`;
}
// خطة المهمة: {s: نوع الفترة, d: أول يوم فيها, n: عدد الأيام لو المهمة بتاخد أكتر من يوم}
export const planEnd = plan => plan.s === 'day' ? addDays(plan.d, (plan.n || 1) - 1) : plan.s === 'week' ? addDays(plan.d, 6) : period(plan.s, plan.d).end;

export const covers = (plan, x) => plan?.s === 'day' && x >= plan.d && x <= planEnd(plan);
// وقت المهمة اللي بتاخد كذا يوم بيتوزع عليهم بالتساوي
export const dayMin = en => en.min / (en.plan?.n || 1);

// ---------- الأوزان والنسب ----------
// لأجزاء خطة العادة الطويلة. المهام الفرعية أوزانها متساوية دايماً.
// الجزء اللي وزنه محدد ياخد وزنه، والباقي من 100 يتقسم بالتساوي على الأجزاء التلقائية.
export function shares(parts) {
  if (!parts.length) return [];
  const fixed = p => p.w !== null && p.w !== undefined && p.w !== '';
  const sum = parts.reduce((a, p) => a + (fixed(p) ? Number(p.w) : 0), 0);
  const autos = parts.filter(p => !fixed(p)).length;
  const each = autos ? Math.max(0, 100 - sum) / autos : 0;
  const vals = parts.map(p => fixed(p) ? Number(p.w) : each);
  const total = vals.reduce((a, b) => a + b, 0);
  return total ? vals.map(v => v / total) : parts.map(() => 1 / parts.length);
}
export function taskPct(t) {
  if (t.status === 'done') return 1;
  const parts = t.parts || [];
  return parts.length ? parts.filter(p => p.done).length / parts.length : 0;
}
// «خلصت» على المهمة كلها بتقفل اللي باقي من مهامها الفرعية (auto)، وإلغاؤها بيرجّع اللي اتقفل لوحده بس.
export const closeParts = (t, today) => (t.parts || []).map(p => p.done ? p : { ...p, done: true, doneAt: today, auto: true });
export function openParts(t) {
  const ps = t.parts || [], auto = ps.some(p => p.auto), all = ps.every(p => p.done);
  return ps.map(({ auto: a, ...p }) => (auto ? a : all) ? { ...p, done: false, doneAt: null } : p);
}
// خطة العادة: اللي بيتسجل كل يوم بيملا الأجزاء بالترتيب. الجزء المتعلّم عليه يدوي
// بيستهلك الكمية اللي كانت فيه ساعتها (used) بس، عشان مفيش كمية تتحسب مرتين.
export function habitPlan(h, logged) {
  const parts = h.parts || [], sh = shares(parts);
  let left = Math.max(0, logged - parts.reduce((a, p) => a + (p.done ? p.used || 0 : 0), 0));
  const rows = parts.map((p, i) => {
    if (p.done) return { p, share: sh[i], fill: p.total || 0, frac: 1 };
    const fill = p.total > 0 ? Math.min(left, p.total) : 0;
    left -= fill;
    return { p, share: sh[i], fill, frac: p.total > 0 ? fill / p.total : 0 };
  });
  return {
    rows,
    pct: rows.reduce((a, r) => a + r.share * r.frac, 0),
    remaining: rows.reduce((a, r) => a + (r.p.total > 0 ? r.p.total - r.fill : 0), 0),
  };
}

// ---------- العادات ----------
export const logId = (date, hid) => `l_${date}_${hid}`;
// off: فترات العادة فيها في «بعدين» [من، إلى]. آخر فترة من غير نهاية = لسه في «بعدين». أيامها مش مطلوبة، واللي قبلها بيفضل في التقارير.
export const isLater = h => !!h.off?.length && !h.off.at(-1)[1];
const isOff = (h, date) => (h.off || []).some(([a, b]) => date >= a && !(b && date > b));
const isIdea = h => isLater(h) && h.off[0][0] <= h.start;
// اللي اتسجل فيها حاجة النهارده بتتوقف من بكرة، عشان تسجيل النهارده ميضيعش
export function setLater(h, on, today, logged) {
  if (on === isLater(h)) return h;
  if (on) return { ...h, off: [...(h.off || []), [logged ? addDays(today, 1) : today, null]] };
  if (isIdea(h)) return { ...h, start: today, off: [] };
  const a = h.off.at(-1)[0];
  return { ...h, off: [...h.off.slice(0, -1), ...(a < today ? [[a, addDays(today, -1)]] : [])] };
}
export const liveIn = (h, from, to) => {
  const a = h.start > from ? h.start : from;
  return a <= to && !(h.end && h.end < from) && !(h.off || []).some(([x, y]) => x <= a && !(y && y < to));
};
export const isDue = (h, date) =>
  date >= h.start && !isOff(h, date) && !(h.end && date > h.end) && (h.days || [0, 1, 2, 3, 4, 5, 6]).includes(toDate(date).getDay());
export const target = h => h.measure === 'check' ? 1 : Number(h.target) || 1;
export function dayFrac(h, date, logs) {
  const l = logs.get(logId(date, h.id));
  return l ? Math.min(1, l.n ? (l.s || []).length / l.n : l.v / (l.t || 1)) : 0;
}
// المهام الفرعية للعادة (subs) بتبدأ من جديد كل يوم. تسجيل اليوم: s اللي خلص منها، وn عددها ساعتها،
// فتعديل القائمة بعدين ميغيرش نسبة الأيام اللي فاتت.
export const subsDone = (h, l) => {
  const ids = (h.subs || []).map(x => x.id);
  return !l ? [] : l.n ? ids.filter(i => l.s.includes(i)) : l.v >= (l.t || 1) ? ids : [];
};
export function dayLog(h, d, v, s) {
  const n = (h.subs || []).length;
  if (n && h.measure === 'check') v = s.length === n ? 1 : 0;
  return v || (n && s.length) ? { h: h.id, d, v, t: target(h), ...(n ? { s, n } : {}) } : null;
}
// متوسط الالتزام. النهارده بيدخل الحساب بس لما يتسجل فيه حاجة، عشان اليوم لسه مخلصش.
export function adherence(habits, logs, from, to, today) {
  let sum = 0, n = 0;
  for (const d of eachDay(from, to < today ? to : today)) for (const h of habits) {
    if (!isDue(h, d) || (d === today && !logs.has(logId(d, h.id)))) continue;
    sum += dayFrac(h, d, logs); n++;
  }
  return { pct: n ? sum / n : null, n };
}
export function streak(h, logs, today) {
  let n = 0;
  for (let d = today; d >= h.start; d = addDays(d, -1)) {
    if (!isDue(h, d)) continue;
    if (dayFrac(h, d, logs) >= 1) n++;
    else if (d !== today) break;
  }
  return n;
}
export function habitLogs(h, logs) {
  const out = [];
  for (const l of logs.values()) if (l.h === h.id) out.push(l);
  return out;
}
export function forecast(h, logs, today) {
  const mine = habitLogs(h, logs), logged = mine.reduce((a, l) => a + l.v, 0), plan = habitPlan(h, logged);
  const back = h.off?.at(-1)?.[1], from = [h.start, addDays(today, -13), back ? addDays(back, 1) : ''].sort().at(-1);
  const span = daysBetween(from, today) + 1;
  const avg = mine.filter(l => l.d >= from && l.d <= today).reduce((a, l) => a + l.v, 0) / Math.max(1, span);
  const eta = plan.remaining > 0 && span >= 3 && avg > 0 && plan.remaining / avg < 36500
    ? addDays(today, Math.ceil(plan.remaining / avg)) : null;
  const left = h.goal ? daysBetween(today, h.goal) + 1 : 0;
  return {
    ...plan, logged, avg, eta,
    need: h.goal && plan.remaining > 0 && left > 0 ? plan.remaining / left : null,
    late: !!(h.goal && plan.pct < 1 && (h.goal < today || (eta && eta > h.goal))),
  };
}

// ---------- المهام ----------
// كل حاجة ليها معاد: المهمة نفسها، أو جزء منها متحدد له يوم.
export function entries(tasks) {
  const out = [];
  for (const t of tasks) {
    if (t.status === 'cancel') continue;
    const closed = t.status === 'done';
    if (t.plan || closed) out.push({ t, p: null, plan: t.plan || null, done: closed, doneAt: t.doneAt, min: t.min || 0, hist: t.hist || [] });
    for (const p of t.parts || []) if (p.date) out.push({
      t, p, plan: { s: 'day', d: p.date }, done: p.done || closed, doneAt: p.doneAt || t.doneAt, min: 0, hist: p.hist || [],
    });
  }
  return out;
}
export const isLate = (en, today) => !en.done && !!en.plan && planEnd(en.plan) < today;
// اللي لسه مخلصش بيتحسب بنسبة اللي تم من مهامه الفرعية (part)
export function taskStats(tasks, from, to, today) {
  const inside = d => d >= from && d <= to;
  let planned = 0, done = 0, late = 0, lateDone = 0, finished = 0, moved = 0, missed = 0, part = 0;
  for (const en of entries(tasks)) {
    if (en.plan && inside(planEnd(en.plan))) {
      planned++;
      if (en.done) { done++; if (en.doneAt > planEnd(en.plan)) lateDone++; }
      else { if (!en.p) part += taskPct(en.t); if (isLate(en, today)) late++; }
    }
    // المعاد القديم اللي فات قبل الترحيل يفضل محسوب على فترته كحاجة ماتعملتش.
    for (const x of en.hist) if (inside(x)) { planned++; moved++; }
    if (en.done && en.doneAt && inside(en.doneAt)) finished++;
  }
  // المرات اللي فاتت من المهام المتكررة محسوبة على يومها
  for (const t of tasks) for (const x of t.miss || []) if (inside(x)) { planned++; missed++; part += t.mp?.[x] || 0; }
  return { planned, done, late, lateDone, finished, moved, missed, part, rate: planned ? (done + part) / planned : null };
}
export function areaMinutes(tasks, from, to) {
  const m = new Map();
  for (const t of tasks) if (t.status === 'done' && t.doneAt >= from && t.doneAt <= to) {
    const x = m.get(t.area) || { min: 0, n: 0 }; x.min += t.min || 0; x.n++; m.set(t.area, x);
  }
  return [...m].map(([area, x]) => ({ area, ...x })).sort((a, b) => b.min - a.min || b.n - a.n);
}

// ---------- التكرار ----------
// rep: {u: day|week|month|year, n: كل كام, a: بداية السلسلة, w: أيام الأسبوع, ws: أول الأسبوع, until: آخر يوم, cur: المرة الحالية}
// المواعيد كلها محسوبة من البداية a، فمعاد يوم 31 بيرجع 31 بعد فبراير، وتأجيل مرة واحدة ميغيرش السلسلة.
export function nextOcc(rep, after) {
  const { u, a, until } = rep, n = Math.max(1, rep.n || 1);
  let d = null;
  if (u === 'day') d = after < a ? a : addDays(a, (Math.floor(daysBetween(a, after) / n) + 1) * n);
  else if (u === 'week') {
    const w = rep.w?.length ? rep.w : [toDate(a).getDay()], week = x => period('week', x, rep.ws ?? 6).start, w0 = week(a);
    for (let x = after < a ? a : addDays(after, 1), i = 0; i <= 7 * n + 7 && !d; x = addDays(x, 1), i++)
      if (w.includes(toDate(x).getDay()) && Math.round(daysBetween(w0, week(x)) / 7) % n === 0) d = x;
  } else {
    const s = toDate(a), step = u === 'year' ? 12 * n : n, e = toDate(after < a ? a : after);
    for (let k = Math.floor(((e.getFullYear() - s.getFullYear()) * 12 + e.getMonth() - s.getMonth()) / step); !d; k++) {
      const m = s.getMonth() + k * step, x = iso(new Date(s.getFullYear(), m, Math.min(s.getDate(), new Date(s.getFullYear(), m + 1, 0).getDate())));
      if (x > after && x >= a) d = x;
    }
  }
  return d && !(until && d > until) ? d : null;
}
export function occs(rep, after, to, max = 1e4) {
  const out = [];
  for (let d = nextOcc(rep, after); d && d <= to && out.length < max; d = nextOcc(rep, d)) out.push(d);
  return out;
}
export const nthOcc = (rep, times) => occs({ ...rep, until: null }, addDays(rep.a, -1), '9999', times).at(-1);
const uniq = xs => [...new Set(xs)].sort();
const dayPlan = (t, d) => ({ s: 'day', d, ...(t.days > 1 ? { n: t.days } : {}) });
const fresh = (t, d) => {
  const by = daysBetween(t.rep.cur, d);
  return (t.parts || []).map(({ doneAt, hist, auto, ...p }) => ({ ...p, done: false, ...(p.date ? { date: addDays(p.date, by) } : {}) }));
};
const goTo = (t, d) => ({ ...t, status: 'open', doneAt: null, plan: dayPlan(t, d), parts: fresh(t, d), hist: [], rep: { ...t.rep, cur: d } });
// مرة فاتت. mp = نسبة اللي كان خلص منها، لو كان خلص جزء من مهامها الفرعية
const lost = (t, days, d, run = t) => { const f = taskPct({ ...run, status: 'open' }); return { miss: uniq([...(t.miss || []), ...days]), ...(f ? { mp: { ...t.mp, [d]: f } } : {}) }; };
// لو معاد المرة اللي بعدها جه، القديمة تتسجل إنها فاتت، والمهمة تقف على آخر مرة مطلوبة.
export function roll(t, today) {
  if (!t.rep || t.status !== 'open' || !t.plan) return t;
  const due = occs(t.rep, t.rep.cur, today);
  return due.length ? { ...goTo(t, due.at(-1)), ...lost(t, [t.rep.cur, ...due.slice(0, -1)], t.rep.cur) } : t;
}
// خلصت: نسخة مقفولة بتاريخ النهارده للتقارير، والأصل ينتقل للمعاد اللي بعده.
export function finishRep(t, today) {
  const next = nextOcc(t.rep, t.rep.cur);
  if (!next) return [[t.id, { ...t, status: 'done', doneAt: today }]];
  const { rep, rem, miss, mp, ...run } = t;
  return [[t.id, goTo(t, next)], [`${t.id}_${rep.cur}`, { ...run, status: 'done', doneAt: today, from: t.id, occ: rep.cur }]];
}
export function skipRep(t, today) {
  const next = nextOcc(t.rep, t.rep.cur), gone = lost(t, [t.rep.cur], t.rep.cur);
  return next ? { ...goTo(t, next), ...gone } : { ...t, ...gone, status: 'cancel', doneAt: today };
}
// إلغاء علامة «خلصت» من مرة قديمة: آخر مرة ترجع مفتوحة، واللي قبلها تتسجل إنها فاتت.
export function undoRun(run, tasks) {
  const t = tasks.find(x => x.id === run.from);
  if (!t?.rep) { const { from, occ, ...rest } = run; return [[run.id, { ...rest, status: 'open', doneAt: null }]]; }
  const last = t.status === 'open' && !tasks.some(x => x.from === t.id && x.occ > run.occ);
  return [[run.id, null], [t.id, last ? { ...t, plan: run.plan, parts: run.parts, hist: run.hist || [], rep: { ...t.rep, cur: run.occ } } : { ...t, ...lost(t, [run.occ], run.occ, run) }]];
}
// المرات الجاية اللي لسه مجاش دورها، عشان تظهر في الخطة
export const upcoming = (tasks, to) => tasks.filter(t => t.rep && t.status === 'open' && t.plan)
  .flatMap(t => occs(t.rep, t.rep.cur, to).map(d => ({ t, p: null, plan: dayPlan(t, d), done: false, min: t.min || 0, hist: [], next: true })));
export function repStats(t, tasks, from, to, today) {
  const inside = d => d >= from && d <= to, all = tasks.filter(x => x.from === t.id).map(x => x.occ);
  if (t.status === 'done') all.push(t.rep.cur);
  const miss = t.miss || [], done = all.filter(inside).length;
  const over = t.status === 'open' && t.plan && inside(t.rep.cur) && planEnd(t.plan) < today, missed = miss.filter(inside).length + (over ? 1 : 0);
  const part = miss.filter(inside).reduce((a, d) => a + (t.mp?.[d] || 0), over ? taskPct(t) : 0);
  return { done, missed, planned: done + missed, rate: done + missed ? (done + part) / (done + missed) : null, streak: all.filter(d => !miss.length || d > miss.at(-1)).length };
}
// ---------- الملاحظات ----------
export const noteName = n => n.title.trim() || n.text.trim().split('\n')[0].slice(0, 80) || 'ملاحظة من غير عنوان';
// rem: {d: اليوم, t: 'HH:MM', u: null أو day|week|month|year للتكرار}
const noteRep = r => ({ u: r.u, n: 1, a: r.d });
export function noteTimes(n, now, far, max = 30) {
  if (!n.rem) return [];
  const [h, m] = n.rem.t.split(':').map(Number), ds = n.rem.u ? occs(noteRep(n.rem), addDays(iso(now), -1), far, max) : [n.rem.d];
  return ds.map(d => { const x = toDate(d); x.setHours(h, m); return x; }).filter(x => x > now);
}
export const noteNext = (n, now) => noteTimes(n, now, '9999', 2)[0] || null;
export const noteDue = (n, d) => !!n.rem && (n.rem.u ? nextOcc(noteRep(n.rem), addDays(d, -1)) : n.rem.d) === d;

// ---------- التذكير ----------
// rem: {t: 'HH:MM', b: قبلها بكام يوم}
export function reminders(tasks, now, notes = []) {
  const out = new Map(), far = addDays(iso(now), 60);
  for (const n of notes) for (const at of noteTimes(n, now, far)) {
    const name = noteName(n), body = n.title.trim() ? n.text.trim() : n.text.trim().split('\n').slice(1).join(' ').trim();
    out.set(n.id + +at, { task: n.id, at: at.toISOString(), title: name.slice(0, 200), body: body.replace(/\s+/g, ' ').slice(0, 140) || 'تذكير بالملاحظة' });
  }
  for (const t of tasks) {
    if (!t.rem || !t.plan || t.status !== 'open') continue;
    for (const d of [t.plan.d, ...(t.rep ? occs(t.rep, t.rep.cur, far, 30) : [])]) {
      const at = toDate(addDays(d, -(t.rem.b || 0))), [h, m] = t.rem.t.split(':').map(Number); at.setHours(h, m);
      if (at > now) out.set(t.id + +at, { task: t.id, at: at.toISOString(), title: t.name, body: !t.rem.b ? 'معادها النهارده' : t.rem.b === 1 ? 'معادها بكرة' : `معادها ${d.split('-').reverse().join('/')}` });
    }
  }
  return [...out.values()].sort((a, b) => a.at.localeCompare(b.at)).slice(0, 500);
}

// ---------- ملخص اليوم ----------
// صورة اليوم d لو مفيش حاجة اتغيرت من دلوقتي: مهامه بالأهم، والمتأخر، والعادات المطلوبة
export function dayBrief(tasks, habits, d) {
  const ens = entries(tasks.map(t => roll(t, d))), key = en => (en.done ? 10 : 0) + (en.t.prio || 2);
  return { list: ens.filter(en => covers(en.plan, d)).sort((a, b) => key(a) - key(b)), late: ens.filter(en => isLate(en, d)), habits: habits.filter(h => isDue(h, d)) };
}
const say = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : `${n} ${n % 100 >= 3 && n % 100 <= 10 ? few : many}`;
export function briefText(b) {
  const open = b.list.filter(en => !en.done), first = open[0] || b.late[0], out = [];
  if (open.length) out.push(say(open.length, 'مهمة واحدة', 'مهمتين', 'مهام', 'مهمة'));
  if (b.late.length) out.push(say(b.late.length, 'متأخرة واحدة', 'متأخرتين', 'متأخرات', 'متأخرة'));
  if (b.habits.length) out.push(say(b.habits.length, 'عادة واحدة', 'عادتين', 'عادات', 'عادة'));
  const name = first && (first.p ? first.p.name : first.t.name);
  return out.length ? `عندك ${out.join(' و')}.${name ? ` ابدأ بـ «${name.length > 90 ? name.slice(0, 90) + '…' : name}».` : ''}` : 'يومك لسه فاضي. اختار أهم حاجة وابدأ بيها.';
}
// إشعار الصبح لأسبوعين قدام، وبيتحدث مع كل تعديل
export function briefs(tasks, habits, time, now) {
  const [h, m] = time.split(':').map(Number), out = [];
  for (let i = 0; i < 14; i++) {
    const d = addDays(iso(now), i), at = toDate(d); at.setHours(h, m);
    if (at > now) out.push({ task: 'brief', at: at.toISOString(), title: 'صباح الخير، ده ملخص يومك', body: briefText(dayBrief(tasks, habits, d)) });
  }
  return out;
}

// ---------- المشاريع ----------
// مهمة معادها لسه بعيد، عشان أنشطة المشاريع الطويلة متزحمش قائمة «دلوقتي».
export const isFar = (t, today) => !!t.plan && t.plan.d > addDays(today, 14);
// فترة المهمة على الـ bar chart. soft = المعاد تقريبي (أسبوع أو شهر أو سنة).
export function taskRange(t) {
  if (t.plan) return { start: t.plan.d, end: planEnd(t.plan), soft: t.plan.s !== 'day' };
  const ds = (t.parts || []).map(p => p.date).filter(Boolean).sort();
  if (ds.length) return { start: ds[0], end: ds.at(-1), soft: false };
  return t.status === 'done' && t.doneAt ? { start: t.doneAt, end: t.doneAt, soft: false } : null;
}
// التقدم موزون بمدة كل نشاط. planned = المفروض يكون خلص لحد آخر امبارح حسب الخطة.
export function projStats(tasks, today) {
  const all = tasks.filter(t => t.status !== 'cancel' && !t.from), ts = all.filter(t => !t.rep); // المتكررة مالهاش نهاية، فمتدخلش في نسبة التقدم
  let w = 0, a = 0, p = 0, start = null, end = null;
  for (const t of ts) {
    const k = t.days || 1, r = taskRange(t);
    w += k; a += k * taskPct(t);
    if (!r) continue;
    p += k * Math.min(1, Math.max(0, daysBetween(r.start, today) / (daysBetween(r.start, r.end) + 1)));
    if (!start || r.start < start) start = r.start;
    if (!end || r.end > end) end = r.end;
  }
  return { n: all.length, done: ts.filter(t => t.status === 'done').length, pct: w ? a / w : 0, planned: w ? p / w : 0, start, end,
    late: all.filter(t => entries([t]).some(en => isLate(en, today))).length };
}
// شجرة الأقسام مفرودة بالترتيب ومعاها الكود: 1، 1.1، 1.2، 2
export function wbs(secs) {
  const out = [], ids = new Set(secs.map(s => s.id));
  const walk = (parent, code, depth) => secs.filter(s => (ids.has(s.parent) ? s.parent : null) === parent)
    .forEach((s, i) => { const c = code + (i + 1); out.push({ s, code: c, depth }); walk(s.id, c + '.', depth + 1); });
  walk(null, '', 0);
  return out;
}
export const secTree = (secs, id) => [id, ...secs.filter(s => s.parent === id).flatMap(s => secTree(secs, s.id))];
// سطر لكل نشاط: «الاسم: المدة». chain = كل نشاط يبدأ بعد ما اللي قبله يخلص.
export function parseActs(text, start, chain) {
  let d = start || null;
  return text.replace(/[٠-٩]/g, c => c.charCodeAt(0) - 1632).split('\n').map(x => x.trim()).filter(Boolean).map(line => {
    const m = line.match(/^(.+?)\s*[:：]\s*(\d{1,4})(?:\s*(?:يوم|أيام|ايام))?$/), name = m ? m[1] : line, days = m ? +m[2] : 0;
    const plan = d ? { s: 'day', d, ...(days > 1 ? { n: days } : {}) } : null;
    if (d && chain) d = addDays(d, days || 1);
    return { name, days, plan };
  });
}

// ---------- المقترحات ----------
export function suggestions({ habits, tasks, logs, today, cap, fmtDate, projects = [] }) {
  const out = [], add = (level, text) => out.push({ level, text });
  const active = habits.filter(h => !h.end && !isLater(h)), open = tasks.filter(t => t.status === 'open'), ens = entries(tasks);
  const late = ens.filter(en => isLate(en, today));
  if (late.length) add(2, `عندك ${late.length} في المتأخرات. خد قرار فيهم الأول: ترحيل أو تأجيل أو إلغاء.`);
  for (const g of projects) {
    const x = projStats(tasks.filter(t => t.proj === g.id), today);
    if (x.planned - x.pct > .1) add(2, `مشروع «${g.name}» متأخر عن خطته: المفروض ${Math.round(x.planned * 100)}% والفعلي ${Math.round(x.pct * 100)}%.`);
    else if (g.end && x.pct < 1 && x.end > g.end) add(1, `مشروع «${g.name}»: آخر نشاط بيخلص بعد المعاد المستهدف ${fmtDate(g.end)}.`);
  }
  for (const h of active) {
    const f = forecast(h, logs, today);
    if (f.late) {
      if (h.goal < today) add(2, `«${h.name}»: المعاد المستهدف عدى والخطة لسه مخلصتش. حدد معاد جديد.`);
      else if (f.need) add(2, `«${h.name}»: على معدلك الحالي هتتأخر عن ${fmtDate(h.goal)}. محتاج حوالي ${Math.ceil(f.need * 10) / 10} في اليوم.`);
    }
    const from = addDays(today, -13), a = adherence([h], logs, from, today, today);
    if (a.n >= 5 && a.pct < .5) add(1, `«${h.name}»: التزامك ${Math.round(a.pct * 100)}% في آخر أسبوعين. قلل المستهدف لحد ما تثبت، وبعدها زوّده.`);
    else if (a.n >= 12 && a.pct >= .95 && h.measure !== 'check') add(0, `«${h.name}»: ثابت عليها أسبوعين. ممكن تزود المستهدف شوية.`);
  }
  for (const t of open) {
    const moves = (t.hist || []).length;
    if (moves >= 3) add(1, `«${t.name}» اترحلت ${moves} مرات. قسمها لمهام فرعية أو ألغيها.`);
    else if (t.min >= 120 && !(t.parts || []).length) add(0, `«${t.name}» مهمة طويلة من غير تقسيم. ضيف لها مهام فرعية عشان تعرف تبدأ.`);
  }
  for (const t of open) if (t.rep) {
    const x = repStats(t, tasks, addDays(today, -29), today, today);
    if (x.missed >= 3 && x.rate < .5) add(1, `«${t.name}» فاتت ${x.missed} مرات في آخر 30 يوم. قلل معدل التكرار أو غيّر يومها.`);
  }
  const load = [...ens, ...upcoming(tasks, addDays(today, 6))];
  for (let i = 0; i < 7; i++) {
    const d = addDays(today, i);
    const min = load.filter(en => covers(en.plan, d) && !en.done).reduce((a, en) => a + dayMin(en), 0);
    if (min > cap) { add(1, `${fmtDate(d)} محمّل أكتر من وقتك (${Math.round(min / 6) / 10} ساعة من ${cap / 60}). انقل حاجة ليوم تاني.`); break; }
  }
  const now = open.filter(t => t.bucket === 'now' && !isFar(t, today));
  if (now.length > 7) add(1, `في قائمة «دلوقتي» ${now.length} مهام. سيب أهم 5 وانقل الباقي لـ«بعدين».`);
  const loose = now.filter(t => !t.plan && !(t.parts || []).some(p => p.date)).length;
  if (loose) add(0, `${loose} من مهام «دلوقتي» من غير معاد. حددلهم وقت من شاشة الخطة.`);
  const days = [0, 1, 2, 3, 4, 5, 6].map(w => {
    let s = 0, n = 0;
    for (let i = 1; i <= 56; i++) {
      const d = addDays(today, -i);
      if (toDate(d).getDay() !== w) continue;
      const a = adherence(active, logs, d, d, today);
      if (a.n) { s += a.pct; n++; }
    }
    return { w, n, pct: n ? s / n : null };
  }).filter(x => x.n >= 3);
  if (days.length === 7) {
    const avg = days.reduce((a, x) => a + x.pct, 0) / 7, worst = days.reduce((a, x) => x.pct < a.pct ? x : a);
    if (avg - worst.pct > .2) add(0, `أضعف يوم عندك ${['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'][worst.w]} (${Math.round(worst.pct * 100)}%). خفف روتين اليوم ده.`);
  }
  return out.sort((a, b) => b.level - a.level).slice(0, 6);
}
