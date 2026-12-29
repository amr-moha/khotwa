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
  const parts = t.parts || [], sh = shares(parts);
  return parts.reduce((a, p, i) => a + (p.done ? sh[i] : 0), 0);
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
export const isDue = (h, date) =>
  date >= h.start && !(h.end && date > h.end) && (h.days || [0, 1, 2, 3, 4, 5, 6]).includes(toDate(date).getDay());
export const target = h => h.measure === 'check' ? 1 : Number(h.target) || 1;
export function dayFrac(h, date, logs) {
  const l = logs.get(logId(date, h.id));
  return l ? Math.min(1, l.v / (l.t || 1)) : 0;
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
  const from = h.start > addDays(today, -13) ? h.start : addDays(today, -13);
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
export function taskStats(tasks, from, to, today) {
  const inside = d => d >= from && d <= to;
  let planned = 0, done = 0, late = 0, lateDone = 0, finished = 0, moved = 0;
  for (const en of entries(tasks)) {
    if (en.plan && inside(planEnd(en.plan))) {
      planned++;
      if (en.done) { done++; if (en.doneAt > planEnd(en.plan)) lateDone++; }
      else if (isLate(en, today)) late++;
    }
    // المعاد القديم اللي فات قبل الترحيل يفضل محسوب على فترته كحاجة ماتعملتش.
    for (const x of en.hist) if (inside(x)) { planned++; moved++; }
    if (en.done && en.doneAt && inside(en.doneAt)) finished++;
  }
  return { planned, done, late, lateDone, finished, moved, rate: planned ? done / planned : null };
}
export function areaMinutes(tasks, from, to) {
  const m = new Map();
  for (const t of tasks) if (t.status === 'done' && t.doneAt >= from && t.doneAt <= to) {
    const x = m.get(t.area) || { min: 0, n: 0 }; x.min += t.min || 0; x.n++; m.set(t.area, x);
  }
  return [...m].map(([area, x]) => ({ area, ...x })).sort((a, b) => b.min - a.min || b.n - a.n);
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
  const ts = tasks.filter(t => t.status !== 'cancel');
  let w = 0, a = 0, p = 0, start = null, end = null;
  for (const t of ts) {
    const k = t.days || 1, r = taskRange(t);
    w += k; a += k * taskPct(t);
    if (!r) continue;
    p += k * Math.min(1, Math.max(0, daysBetween(r.start, today) / (daysBetween(r.start, r.end) + 1)));
    if (!start || r.start < start) start = r.start;
    if (!end || r.end > end) end = r.end;
  }
  return { n: ts.length, done: ts.filter(t => t.status === 'done').length, pct: w ? a / w : 0, planned: w ? p / w : 0, start, end,
    late: ts.filter(t => entries([t]).some(en => isLate(en, today))).length };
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
  const active = habits.filter(h => !h.end), open = tasks.filter(t => t.status === 'open'), ens = entries(tasks);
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
    if (moves >= 3) add(1, `«${t.name}» اترحلت ${moves} مرات. قسمها لأجزاء أصغر أو ألغيها.`);
    else if (t.min >= 120 && !(t.parts || []).length) add(0, `«${t.name}» مهمة طويلة من غير تقسيم. قسمها عشان تعرف تبدأ.`);
  }
  for (let i = 0; i < 7; i++) {
    const d = addDays(today, i);
    const min = ens.filter(en => covers(en.plan, d) && !en.done).reduce((a, en) => a + dayMin(en), 0);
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
