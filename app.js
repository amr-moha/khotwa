import * as L from './logic.js';
import * as S from './store.js';
import * as K from './look.js';
import * as N from './notify.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const uid = p => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const today = () => L.iso(new Date());
const pct = x => x === null ? '—' : Math.round(x * 100) + '%';
const num = x => String(Math.round(x * 10) / 10);
const count = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : `${n} ${n % 100 >= 3 && n % 100 <= 10 ? few : many}`;
const tasksN = n => count(n, 'مهمة واحدة', 'مهمتين', 'مهام', 'مهمة');
const subsN = n => count(n, 'مهمة فرعية واحدة', 'مهمتين فرعيتين', 'مهام فرعية', 'مهمة فرعية');
const daysN = n => count(n, 'يوم واحد', 'يومين', 'أيام', 'يوم');
const mins = m => m < 60 ? `${num(m)} دقيقة` : m % 60 ? `${num(m / 60)} ساعة` : count(m / 60, 'ساعة', 'ساعتين', 'ساعات', 'ساعة');
const hm = m => { const h = Math.floor(m / 60), r = Math.round(m % 60); return h && r ? `${mins(h * 60)} و${mins(r)}` : mins(Math.round(m)); };
const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const SHORT = ['أحد', 'اثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت'];
const fmt = (d, o) => new Intl.DateTimeFormat('ar-EG-u-nu-latn', o).format(L.toDate(d));
const dmy = d => d.split('-').reverse().join('/'); // يوم/شهر/سنة
const fd = d => d === today() ? 'النهارده' : d === L.addDays(today(), 1) ? 'بكرة' : d === L.addDays(today(), -1) ? 'امبارح'
  : `${DAYS[L.toDate(d).getDay()]} ${dmy(d)}`;
const SCOPES = { day: 'يوم', week: 'أسبوع', month: 'شهر', year: 'سنة' };
const PRIO = { 1: 'مهمة جداً', 2: 'عادية', 3: 'ممكن تستنى' };
const I = {
  prev: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>', next: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20l1-4L16 5l3 3L8 19z"/></svg>', x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

// ---------- البيانات ----------
let habits = [], tasks = [], projects = [], labels = [], notes = [], logs = new Map(), cfg = {}, look = K.LOOK, img = '';
const DEFAULTS = { cap: 180, ws: 6, brief: { on: true, t: '07:30' }, areas: ['شغل', 'مذاكرة', 'كورسات', 'مهارات', 'أمور شخصية'] };
function index() {
  habits = []; tasks = []; projects = []; labels = []; notes = []; logs = new Map(); cfg = DEFAULTS; look = K.LOOK; img = '';
  for (const [id, d] of S.all()) {
    if (!d) continue;
    if (id === 'settings') cfg = { ...DEFAULTS, ...d };
    else if (id === 'look') look = K.modern({ ...K.LOOK, ...d });
    else if (id === 'bgimage') img = d.src;
    else if (id.startsWith('l_')) logs.set(id, d);
    else if (id.startsWith('h_')) habits.push({ ...d, id });
    else if (id.startsWith('t_')) tasks.push(L.roll({ ...d, id }, today()));
    else if (id.startsWith('g_')) projects.push({ ...d, id });
    else if (id.startsWith('n_')) notes.push({ ...d, id });
    else if (id.startsWith('b_')) labels.push({ ...d, id });
  }
  for (const x of [habits, projects, labels]) x.sort((a, b) => a.at - b.at);
  notes.sort((a, b) => !!b.pin - !!a.pin || b.up - a.up);
  tasks.sort((a, b) => a.prio - b.prio || a.at - b.at);
}
const habit = id => habits.find(h => h.id === id), task = id => tasks.find(t => t.id === id), project = id => projects.find(g => g.id === id), note = id => notes.find(n => n.id === id);
const notesOf = t => notes.filter(n => (n.tasks || []).includes(t.id));
// الأقسام المتسجلة، ومعاها أي قسم لسه فيه مهام مفتوحة
const allAreas = () => [...new Set([...cfg.areas, ...tasks.filter(t => t.status === 'open').map(t => t.area)])];
const inProj = id => tasks.filter(t => t.proj === id && !t.from);
const labelsOf = t => labels.filter(l => (t.labels || []).includes(l.id));
const chip = l => `<span class="lb" style="--c:${/^#[0-9a-f]{6}$/i.test(l.color) ? l.color : '#2449d8'}">${esc(l.name)}</span>`;
const chips = t => labelsOf(t).map(chip).join('');
const projTag = t => { const g = project(t.proj), c = g?.secs.find(x => x.id === t.sec); return g ? `<span>${esc(g.name)}${c ? `، ${esc(c.name)}` : ''}</span>` : ''; };
const withDays = (plan, days) => plan?.s === 'day' ? { s: 'day', d: plan.d, ...(days > 1 ? { n: days } : {}) } : plan;
const strip = ({ id, ...d }) => d;
let toastTimer;
function toast(msg, undo) {
  // النافذة المفتوحة بتغطي الرسالة، فبتتكتب جواها كمان جنب زرار الحفظ
  if ($('dlgMsg')) $('dlgMsg').textContent = msg;
  $('toast').innerHTML = `<span>${esc(msg)}</span>${undo ? '<button>تراجع</button>' : ''}`;
  if (undo) $('toast').querySelector('button').onclick = () => { $('toast').hidden = true; undo(); };
  $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 6000);
}
function save(changes, msg) {
  const before = changes.map(([id]) => [id, S.all().get(id) ?? null]);
  S.put(changes);
  if (msg) toast(msg, () => S.put(before));
}
const saveItem = (x, msg) => save([[x.id, strip(x)]], msg);

// ---------- حالة الشاشة ----------
const ui = { tab: 'home', day: null, area: '', scope: 'day', date: null, rs: 'week', rd: null, view: 'all', open: new Set(), label: '', fp: '', proj: null, pv: 'wbs', zoom: '', note: null };
const TABS = ['home', 'routine', 'tasks', 'notes', 'plan', 'reports'];
const segs = (name, map, cur) => `<div class="seg">${Object.entries(map).map(([k, v]) => `<button data-a="${name}" data-id="${k}" aria-pressed="${k === cur}">${v}</button>`).join('')}</div>`;
const stepper = (a, label) => `<div class="step"><button class="icon" data-a="${a}" data-id="-1" aria-label="السابق">${I.prev}</button><button data-a="${a}" data-id="0">${label}</button><button class="icon" data-a="${a}" data-id="1" aria-label="التالي">${I.next}</button></div>`;
const meter = p => `<div class="meter"><span style="width:${Math.round(p * 100)}%"></span></div>`;
const tick = (a, id, on, label, extra = '') => `<button class="tick" data-a="${a}" data-id="${id}" ${extra} aria-pressed="${!!on}" aria-label="${esc(label)}"></button>`;

function render() {
  index(); K.mountBar($('quote'), look); K.applyScreen(look, img, ui.tab);
  const focus = document.activeElement?.closest?.('main,header') ? document.activeElement : null;
  const key = focus?.dataset?.a && [focus.dataset.a, focus.dataset.id, focus.dataset.p, focus.dataset.n];
  // اللي بيتكتب في خانة مهمة فرعية ميضيعش لو الشاشة اترسمت تاني من المزامنة
  const typed = [...document.querySelectorAll('.addsub input')].map(i => [i.dataset.new, i.value, i === document.activeElement]).filter(x => x[1] || x[2]);
  for (const t of TABS) $('s-' + t).hidden = t !== ui.tab;
  for (const b of $('nav').children) b.dataset.id === ui.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  document.body.classList.toggle('home', ui.tab === 'home');
  ({ home, routine, tasks: board, notes: notesView, plan, reports })[ui.tab]();
  if (key && !focus.isConnected) [...document.querySelectorAll(`[data-a="${key[0]}"]`)].find(b => b.dataset.id === key[1] && b.dataset.p === key[2] && b.dataset.n === key[3])?.focus({ preventScroll: true });
  for (const [id, v, on] of typed) { const i = document.querySelector(`main [data-new="${CSS.escape(id)}"]`); if (i) { i.value = v; if (on) i.focus({ preventScroll: true }); } }
  pinTop();
  const st = S.status();
  $('sync').textContent = { local: navigator.onLine ? 'على الجهاز ده بس' : 'أوفلاين، محفوظ على الجهاز', out: 'سجّل دخول', ok: 'متزامن', saving: 'بيحفظ', error: S.problem() === 'expired' ? 'سجّل دخول تاني' : 'أوفلاين، محفوظ على الجهاز', full: 'مساحة المتصفح مليانة' }[st];
  $('sync').classList.toggle('warn', !['ok', 'saving'].includes(st));
}
S.onChange(() => { render(); N.push([...cfg.brief.on ? L.briefs(tasks, habits, cfg.brief.t, new Date()) : [], ...L.reminders(tasks, new Date(), notes)]); });

// الاقتباس وعنوان الصفحة وهم ثابتين فوق مع النزول
function pinTop() {
  const h = $('band').querySelector('h1'), qh = $('quote').offsetHeight, on = scrollY > 4 && (h || $('band')).getBoundingClientRect().bottom <= qh + 4;
  document.documentElement.style.setProperty('--qh', qh + 'px');
  document.body.classList.toggle('scrolled', scrollY > 4); document.body.classList.toggle('stuck', on); $('mini').tabIndex = on ? 0 : -1;
  $('mini').firstElementChild.firstElementChild.textContent = [$('nav').querySelector('[aria-current]')?.textContent.trim(), { routine: 1, plan: 1, reports: 1 }[ui.tab] ? h?.textContent : ui.tab === 'notes' && ui.note && $('nTitle').value.trim()].filter(Boolean).join(': ');
}
addEventListener('scroll', pinTop, { passive: true }); addEventListener('resize', pinTop);
$('mini').onclick = () => scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

// ---------- يومي ----------
// السما بتتغير مع الوقت، والشمس مكانها على القوس هو مكانك في اليوم (من 5 الصبح لنص الليل، من اليمين للشمال)
const sky = h => h < 5 || h >= 19 ? 'night' : h < 9 ? 'dawn' : h < 16 ? 'noon' : 'dusk';
function arc(now, list) {
  const at = h => { const t = Math.min(1, Math.max(0, (h - 5) / 19)); return { t, x: 180 + 160 * Math.cos(Math.PI * t), y: 140 - 118 * Math.sin(Math.PI * t) }; };
  const h = now.getHours() + now.getMinutes() / 60, s = at(h < 5 ? 24 : h), night = sky(h) === 'night', d = 'M340 140A160 118 0 0 0 20 140';
  const bells = list.filter(e => !e.done && !e.p && e.t.rem && !e.t.rem.b).map(e => { const [a, b] = e.t.rem.t.split(':'), p = at(+a + b / 60); return `<circle class="bell" cx="${p.x}" cy="${p.y}" r="4.5"><title>${esc(e.t.name)} ${clock(e.t.rem.t)}</title></circle>`; }).join('');
  return `<svg class="arc" viewBox="0 0 360 150" aria-hidden="true"><path d="${d}"/><path class="gone" d="${d}" pathLength="100" style="stroke-dasharray:${s.t * 100} 100"/>${bells}<circle class="halo" cx="${s.x}" cy="${s.y}" r="19"/><circle class="orb" cx="${s.x}" cy="${s.y}" r="11"/>${night ? `<circle class="bite" cx="${s.x + 5}" cy="${s.y - 4}" r="9"/>` : ''}</svg>`;
}
function home() {
  K.loadFont('Aref Ruqaa');
  const now = new Date(), T = today(), h = now.getHours(), b = L.dayBrief(tasks, habits, T), open = b.list.filter(e => !e.done), done = b.list.length - open.length;
  document.body.dataset.sky = sky(h);
  const need = open.reduce((a, e) => a + L.dayMin(e), 0), idea = tasks.find(t => t.status === 'open' && t.bucket === 'now' && !t.plan);
  const line = !b.list.length ? b.late.length ? 'مفيش مهام متحددة للنهارده، بس في متأخرات محتاجة قرارك.' : 'يومك لسه فاضي. اختار أهم حاجة وابدأ بيها.' : !open.length ? 'خلصت كل مهام النهارده. تسلم إيدك.' : need ? `محتاج حوالي ${hm(need)} من ${mins(cfg.cap)} متاحة ليك${need > cfg.cap ? '. اليوم زحمة، أجّل حاجة' : ''}.` : 'ركز على واحدة واحدة، والباقي ييجي وراها.';
  $('band').innerHTML = `<div class="hero"><div class="hi"><h1>${h >= 5 && h < 12 ? 'صباح الخير' : 'مساء الخير'}</h1><p class="when">${DAYS[now.getDay()]} ${dmy(T)}</p><p>${line}</p></div>
    <div class="dome">${arc(now, b.list)}<div class="left">${b.list.length ? open.length ? `<b>${open.length}</b><span>${done ? `باقي من ${b.list.length}` : open.length > 2 && open.length < 11 ? 'مهام النهارده' : 'مهمة النهارده'}</span>` : `<b>${done}</b><span>خلصوا كلهم</span>` : '<span>يوم مفتوح</span>'}</div></div></div>`;
  const noteT = notes.filter(n => L.noteDue(n, T)).sort((a, c) => a.rem.t.localeCompare(c.rem.t));
  const first = open[0], rest = b.list.filter(e => e !== first), tm = L.addDays(T, 1), nx = L.dayBrief(tasks, habits, tm).list.filter(e => !e.done);
  const tags = e => `<span class="tags">${e.p ? `<span>من: ${esc(e.t.name)}</span>` : ''}${e.t.prio === 1 ? '<span class="p1">مهمة جداً</span>' : ''}${chips(e.t)}<span>${esc(e.t.area)}</span>${projTag(e.t)}${e.min ? `<span>${mins(e.min)}</span>` : ''}${e.p ? '' : repTags(e.t)}</span>`;
  const lead = first ? `<h2>ابدأ بدي</h2><button class="name" data-a="editTask" data-id="${first.t.id}"><b>${esc(first.p ? first.p.name : first.t.name)}</b>${tags(first)}</button>${first.p ? '' : subBox(first.t)}<div class="row"><button class="main" data-a="${first.p ? 'tpart' : 'task'}" data-id="${first.t.id}" data-p="${first.p?.id || ''}">خلصتها</button><button data-a="when" ${enAttrs(first)}>المعاد</button></div>`
    : idea ? `<h2>${b.list.length ? 'لسه عندك وقت؟' : 'إيه رأيك تبدأ بدي؟'}</h2><button class="name" data-a="editTask" data-id="${idea.id}"><b>${esc(idea.name)}</b>${tags({ t: idea, p: null, min: idea.min })}</button><div class="row"><button class="main" data-a="startNow" data-id="${idea.id}">حطها النهارده</button><button data-a="tab" data-id="tasks">اختار غيرها</button></div>`
    : `<h2>${b.list.length ? 'خد نفسك' : 'دماغك مليانة؟'}</h2><p>${b.list.length ? 'مفيش حاجة تانية مستنياك النهارده.' : 'اكتب كل اللي شاغلك مرة واحدة، والترتيب بعدين.'}</p><div class="row"><button class="main" data-a="dump">فضّي دماغك</button></div>`;
  const hab = b.habits.map(x => { const f = L.dayFrac(x, T, logs), v = logs.get(L.logId(T, x.id))?.v || 0; const sn = (x.subs || []).length, sd = L.subsDone(x, logs.get(L.logId(T, x.id))).length; return `<button class="ring" data-a="${sn ? 'openHabit' : x.measure === 'check' ? 'habit' : 'value'}" data-id="${x.id}" aria-pressed="${f >= 1}" aria-label="${esc(x.name)}، ${pct(f)}"><i style="--f:${Math.round(f * 100)}%"></i><span>${esc(x.name)}${sn ? `<small>${sd ? `${sd} من ${subsN(sn)}` : subsN(sn)}</small>` : x.measure !== 'check' && v ? `<small>${num(v)} من ${num(L.target(x))}</small>` : ''}</span></button>`; }).join('');
  $('s-home').innerHTML = `<div class="lead">${lead}</div><div class="cols"><div>
    ${b.late.length ? `<div class="late"><div class="row"><h2>${count(b.late.length, 'متأخرة واحدة محتاجة', 'متأخرتين محتاجين', 'متأخرات محتاجة', 'متأخرة محتاجة')} قرارك</h2><button data-a="goDay">خد قرار</button></div>${b.late.slice(0, 3).map(e => `<div class="item">${esc(e.p ? `${e.p.name} (${e.t.name})` : e.t.name)} <small>كان معادها ${planLabel(e.plan)}</small></div>`).join('')}</div>` : ''}
    ${rest.length ? `<h2 class="sec">${first ? 'وبعدها' : 'اللي خلص النهارده'}</h2><div class="list block">${rest.map(entryRow).join('')}</div>` : ''}
    </div><div>
    ${hab ? `<div class="block"><h2 class="sec">روتين النهارده</h2><div class="rings">${hab}</div></div>` : ''}
    ${noteT.length ? `<div class="block"><h2 class="sec">ملاحظات النهارده</h2><div class="list">${noteT.map(n => `<div class="item"><button class="name" data-a="note" data-id="${n.id}"><b>${esc(L.noteName(n))}</b><span class="tags"><span>تذكير ${clock(n.rem.t)}</span></span></button></div>`).join('')}</div></div>` : ''}
    <div class="block"><h2 class="sec">بكرة</h2><p class="dim">${nx.length ? `${tasksN(nx.length)}: ${nx.slice(0, 3).map(e => esc(e.p ? e.p.name : e.t.name)).join('، ')}${nx.length > 3 ? ' وغيرهم' : ''}` : 'لسه مفيش حاجة متخططة.'}</p></div>
    <div class="bell-row"><span>${cfg.brief.on ? `ملخص الصبح الساعة ${clock(cfg.brief.t)}` : 'ملخص الصبح مقفول'}${cfg.brief.on && N.state() !== 'on' ? '<small class="hot">الإشعارات مش مفعّلة على الجهاز ده</small>' : ''}</span><button data-a="brief">${cfg.brief.on && N.state() !== 'on' ? 'فعّلها' : 'تعديل'}</button></div>
    </div></div>`;
}
function briefForm() {
  openDlg('ملخص الصبح', `<p class="dim">إشعار واحد كل يوم فيه عدد مهامك والمتأخرات والعادات، وتبدأ بإيه.</p><fieldset><legend>الإشعار</legend>${radios('on', { 1: 'شغال', 0: 'مقفول' }, cfg.brief.on ? 1 : 0)}</fieldset>
    <label>الساعة<input name="t" type="time" required value="${cfg.brief.t}"></label><div id="pushSet">${pushSettings()}</div><small>الملخص بيتجهز لأسبوعين قدام، وبيتحدث كل ما تفتح التطبيق.</small>`,
  f => { const on = dlg.querySelector('[name=on]:checked').value === '1'; save([['settings', { ...S.all().get('settings'), brief: { on, t: f.t.value } }]], on ? `ملخص الصبح هيوصلك الساعة ${clock(f.t.value)}` : 'ملخص الصبح اتقفل'); });
}

// ---------- الروتين ----------
const unitOf = h => h.measure === 'time' ? 'دقيقة' : h.unit || '';
function dayPct(d) {
  const due = habits.filter(h => L.isDue(h, d));
  return due.length ? due.reduce((a, h) => a + L.dayFrac(h, d, logs), 0) / due.length : null;
}
function habitRow(h, d) {
  const l = logs.get(L.logId(d, h.id)), v = l?.v || 0, t = L.target(h), full = L.dayFrac(h, d, logs) >= 1;
  const f = L.forecast(h, logs, today()), st = L.streak(h, logs, today()), open = ui.open.has(h.id), has = (h.parts || []).length, subs = h.subs || [], sd = L.subsDone(h, l), sOpen = ui.open.has('s' + h.id);
  const step = h.measure === 'time' ? 5 : 1;
  const ctl = h.measure === 'check' ? tick('habit', h.id, full, `تم: ${h.name}`)
    : `<div class="count"><button data-a="inc" data-id="${h.id}" data-n="${step}" aria-label="زوّد ${step}">+</button><button class="val" data-a="value" data-id="${h.id}" aria-label="اكتب الرقم">${v ? `${num(v)} من ${num(t)}` : `<span class="dim">المطلوب ${num(t)}</span>`}</button><button data-a="inc" data-id="${h.id}" data-n="-${step}" aria-label="قلل ${step}">−</button></div>`;
  return `<div class="item ${full ? 'done' : ''}"><div class="line">
    <button class="name" data-a="editHabit" data-id="${h.id}"><b>${esc(h.name)}</b><span class="tags">${h.measure === 'check' ? '' : `<span>${esc(unitOf(h))}</span>`}${st > 1 ? `<span>${daysN(st)} ورا بعض</span>` : ''}</span></button>${ctl}</div>
    ${subs.length ? `<div class="prog">${meter(L.dayFrac(h, d, logs))}<b>${pct(L.dayFrac(h, d, logs))}</b><button class="text" data-a="open" data-id="s${h.id}" aria-expanded="${sOpen}">${sOpen ? 'إخفاء' : subsN(subs.length)}</button></div>${sOpen ? `<div class="parts">${subs.map(x => `<div class="line ${sd.includes(x.id) ? 'done' : ''}">${tick('hsub', h.id, sd.includes(x.id), x.name, `data-p="${x.id}"`)}<span class="name">${esc(x.name)}</span></div>`).join('')}${addSub(h.id)}</div>` : ''}` : ''}
    ${has ? `<div class="prog"><span>الخطة الطويلة</span>${meter(f.pct)}<b>${pct(f.pct)}</b><button class="text" data-a="open" data-id="${h.id}" aria-expanded="${open}">${open ? 'إخفاء' : 'الأجزاء'}</button></div>` : ''}
    ${has && open ? `<div class="parts">${f.rows.map(r => `<div class="line ${r.p.done || r.frac >= 1 ? 'done' : ''}">${tick('hpart', h.id, r.p.done || r.frac >= 1, r.p.name, `data-p="${r.p.id}"`)}<span class="name">${esc(r.p.name)}</span><small>${r.p.total ? `${r.fill ? `${num(r.fill)} من ` : ''}${num(r.p.total)}${h.unit || h.measure === 'time' ? ' ' + esc(unitOf(h)) : ''}، ` : ''}وزنه ${num(r.share * 100)}%</small></div>`).join('')}
      <small class="${f.late ? 'hot' : ''}">${f.pct >= 1 ? 'الخطة خلصت.' : f.eta ? `على معدلك الحالي هتخلص ${fd(f.eta)}` : 'توقع ميعاد الانتهاء بيظهر بعد 3 أيام تسجيل'}${h.goal && f.pct < 1 ? `، والمستهدف ${fd(h.goal)}` : ''}</small></div>` : ''}
  </div>`;
}
const laterRow = h => `<div class="item"><div class="line"><button class="name" data-a="editHabit" data-id="${h.id}"><b>${esc(h.name)}</b><span class="tags">${h.measure === 'check' ? '' : `<span>${num(L.target(h))} ${esc(unitOf(h))}</span>`}${h.days.length < 7 ? `<span>${h.days.map(i => DAYS[i]).join(' و')}</span>` : ''}${(h.subs || []).length ? `<span>${subsN(h.subs.length)}</span>` : ''}</span></button><button data-a="startHabit" data-id="${h.id}" aria-label="ابدأ: ${esc(h.name)}">ابدأها</button></div></div>`;
function routine() {
  const T = today(), d = ui.day || T, p = dayPct(d), wk = L.period('week', d, cfg.ws), due = habits.filter(h => L.isDue(h, d));
  const full = due.filter(h => L.dayFrac(h, d, logs) >= 1).length;
  const later = habits.filter(h => !h.end && L.isLater(h)), others = habits.filter(h => !h.end && !L.isLater(h) && !L.isDue(h, d) && h.start <= d);
  $('band').innerHTML = `<div class="head"><div><h1>${fd(d)}</h1><small>${[T, L.addDays(T, -1)].includes(d) ? `${dmy(d)}${due.length ? '، ' : ''}` : ''}${due.length ? full ? `${full} من ${count(due.length, 'عادة واحدة', 'عادتين', 'عادات', 'عادة')} خلصت` : `${count(due.length, 'عادة واحدة', 'عادتين', 'عادات', 'عادة')} في اليوم ده` : ''}</small></div>
    ${!p ? '' : `<span class="big">${pct(p)}</span>`}${stepper('rweek', 'النهارده')}</div>
    <div class="week">${L.eachDay(wk.start, wk.end).map(x => { const q = x <= T ? dayPct(x) : null; return `<button data-a="day" data-id="${x}" aria-pressed="${x === d}" ${x > T ? 'disabled style="opacity:.45"' : ''} aria-label="${fd(x)} ${q === null ? '' : pct(q)}">${SHORT[L.toDate(x).getDay()]}<b>${+x.slice(8)}</b><i><span style="width:${(q || 0) * 100}%"></span></i></button>`; }).join('')}</div>`;
  const ens = L.entries(tasks), now = ens.filter(e => L.covers(e.plan, T)), late = ens.filter(e => L.isLate(e, T)).length;
  $('s-routine').innerHTML = `<div class="cols"><div>
    <div class="row sec"><h2>الروتين اليومي</h2><button class="main" data-a="newHabit">عادة جديدة</button></div>
    ${due.length || habits.some(h => !h.end && !L.isLater(h)) ? `<div class="list">${due.map(h => habitRow(h, d)).join('') || '<p class="item dim">مفيش عادات في اليوم ده.</p>'}</div>` : `<div class="empty"><h3>ابدأ بعادة أو اتنين بس</h3><p>اختار واحدة وعدّل فيها، أو ضيف عادة من عندك.</p><div class="chips"><button data-a="newHabit" data-id="quran">حفظ القرآن (بالعدد)</button><button data-a="newHabit" data-id="read">القراءة (بالوقت)</button><button data-a="newHabit" data-id="check">عادة تم أو لأ</button></div></div>`}
    ${others.length ? `<p class="dim" style="margin-top:12px">مش مطلوبة في اليوم ده: ${others.map(h => `<button class="text" data-a="editHabit" data-id="${h.id}">${esc(h.name)}</button>`).join('')}</p>` : ''}
    <div class="later"><h2>بعدين <span class="dim">${later.length || ''}</span></h2><p class="dim">عادات عايز تعملها بس لسه مبدأتش فيها. مش بتتحسب في التقدم ولا التقارير لحد ما تبدأها.</p>
    ${later.length ? `<div class="list">${later.map(laterRow).join('')}</div>` : ''}${addLine('later', 'عادة عايز تبدأها بعدين')}</div>
    </div><div>
    <div class="row sec"><h2>مهام النهارده</h2><button data-a="goDay">افتح الخطة</button></div>
    ${late ? `<p class="hot" style="margin-bottom:8px">${tasksN(late)} في المتأخرات محتاجة قرارك. <button class="text" data-a="goDay">شوفها</button></p>` : ''}
    <div class="list">${now.map(entryRow).join('') || `<p class="item dim">${tasks.some(t => t.status === 'open') ? 'مفيش مهام متحددة للنهارده. اختار من شاشة الخطة.' : 'لسه مفيش مهام. فضّي اللي في دماغك في شاشة المهام.'}</p>`}</div></div></div>`;
}

// ---------- التكرار والتذكير ----------
const REP = { day: 'يومي', week: 'أسبوعي', month: 'شهري', year: 'سنوي' };
const EVERY = { day: ['كل يوم', 'كل يومين', 'أيام', 'يوم'], week: ['كل أسبوع', 'كل أسبوعين', 'أسابيع', 'أسبوع'], month: ['كل شهر', 'كل شهرين', 'شهور', 'شهر'], year: ['كل سنة', 'كل سنتين', 'سنين', 'سنة'] };
const every = r => { const [a, b, c, d] = EVERY[r.u]; return count(r.n || 1, a, b, `${c}`, d).replace(/^(\d)/, 'كل $1'); };
const repText = r => every(r) + (r.u === 'week' && r.w?.length ? r.w.length === 7 ? ' في كل الأيام' : ` ${r.w.map(i => DAYS[i]).join(' و')}` : r.u === 'month' ? ` يوم ${+r.a.slice(8)}` : r.u === 'year' ? ` يوم ${r.a.slice(5).split('-').reverse().join('/')}` : '');
const BEFORE = { 0: 'في نفس اليوم', 1: 'قبلها بيوم', 2: 'قبلها بيومين', 3: 'قبلها بـ 3 أيام', 7: 'قبلها بأسبوع' };
const clock = t => new Date(`2027-01-01T${t}`).toLocaleTimeString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit' });
const repTags = t => (t.rep ? `<span class="rp">${repText(t.rep)}</span>` : t.from ? '<span>من مهمة متكررة</span>' : '') + (t.rem && t.status === 'open' ? `<span>تذكير ${clock(t.rem.t)}</span>` : '');
const saveAll = (changes, msg) => save(changes.map(([id, d]) => [id, d && strip(d)]), msg);
function finish(t) {
  t = { ...t, parts: L.closeParts(t, today()) };
  if (!t.rep) return saveItem({ ...t, status: 'done', doneAt: today() }, 'تمام، خلصت');
  const ch = L.finishRep(t, today());
  saveAll(ch, ch.length > 1 ? `خلصت، وهترجع ${fd(ch[0][1].plan.d)}` : 'خلصت، ودي كانت آخر مرة');
}
function skip(t) { const n = L.skipRep(t, today()); saveItem(n, n.status === 'open' ? `اتسجلت إنها فاتت، والمرة الجاية ${fd(n.plan.d)}` : 'اتسجلت إنها فاتت، ودي كانت آخر مرة'); }

// ---------- المهام ----------
const planLabel = p => !p ? '' : p.s === 'day' ? p.n > 1 ? `${dmy(p.d)} إلى ${dmy(L.planEnd(p))}` : fd(p.d) : p.s === 'week' ? `أسبوع ${dmy(p.d)}` : p.s === 'month' ? fmt(p.d, { month: 'long', year: 'numeric' }) : `سنة ${p.d.slice(0, 4)}`;
const CAN_DRAG = matchMedia('(hover:hover)').matches; // على اللمس، الضغطة المطوّلة بتفتح القايمة بدل السحب
function taskCard(t, inArea) {
  const late = L.isLate({ done: t.status === 'done', plan: t.plan }, today());
  return `<div class="item ${t.status === 'done' ? 'done' : ''}" ${CAN_DRAG && t.status === 'open' && inArea ? `draggable="true" data-drag="${t.id}"` : ''}><div class="line">${t.status === 'cancel' ? '' : tick('task', t.id, t.status === 'done', `خلصت: ${t.name}`)}
    <button class="name" data-a="editTask" data-id="${t.id}"><b>${esc(t.name)}</b><span class="tags">${t.prio === 1 ? '<span class="p1">مهمة جداً</span>' : ''}${inArea && t.bucket === 'later' ? '<span>بعدين</span>' : ''}${chips(t)}${inArea ? '' : `<span>${esc(t.area)}</span>`}${projTag(t)}${notesOf(t).length ? '<span>معاها ملاحظة</span>' : ''}${t.min ? `<span>${mins(t.min)}</span>` : ''}${t.days > 1 ? `<span>${daysN(t.days)}</span>` : ''}${repTags(t)}${t.plan ? `<span class="${late ? 'hot' : ''}">${planLabel(t.plan)}${late ? ' (متأخرة)' : ''}</span>` : ''}</span></button>
    ${t.status === 'open' && t.rep ? t.plan.d <= today() ? `<button data-a="skip" data-id="${t.id}">فوّت المرة دي</button>` : '' : t.status === 'open' ? `<button data-a="move" data-id="${t.id}">${t.bucket === 'now' ? 'لبعدين' : 'لدلوقتي'}</button>` : t.status === 'cancel' ? `<button data-a="reopen" data-id="${t.id}">رجّعها</button>` : ''}</div>
    ${subBox(t)}</div>`;
}
// المهام الفرعية تحت أي مهمة: شريط التقدم، ولما تتفتح تعلّم عليها وتزود
function subBox(t) {
  const parts = t.parts || [], open = ui.open.has(t.id), p = L.taskPct(t); if (!parts.length) return '';
  return `<div class="prog">${meter(p)}<b>${pct(p)}</b><button class="text" data-a="open" data-id="${t.id}" aria-expanded="${open}">${open ? 'إخفاء' : subsN(parts.length)}</button></div>${open ? `<div class="parts">${partRows(t)}${t.status === 'open' ? addSub(t.id) : ''}</div>` : ''}`;
}
const addLine = (id, label) => `<form class="addsub"><input data-new="${id}" placeholder="${label}" aria-label="${label}" autocomplete="off"><button>أضف</button></form>`;
const addSub = id => addLine(id, 'مهمة فرعية جديدة');
const partRows = t => t.parts.map(p => { const on = p.done || t.status === 'done'; return `<div class="line ${on ? 'done' : ''}">${t.status === 'cancel' ? '' : tick('tpart', t.id, on, p.name, `data-p="${p.id}"`)}<span class="name">${esc(p.name)}</span>${p.date ? `<small>${fd(p.date)}</small>` : ''}</div>`; }).join('');
document.addEventListener('submit', e => {
  const i = e.target.matches('.addsub') && e.target.querySelector('input'); if (!i) return;
  e.preventDefault(); const name = i.value.trim(), id = i.dataset.new, x = { id: uid('p'), name }; if (!name) return i.focus();
  i.value = '';
  if (id.startsWith('area:')) addTasks([name], id.slice(5));
  else if (id === 'later') saveItem(L.setLater({ ...newHabit(), id: uid('h'), name, target: 1, goal: null, subs: [] }, true, today()), 'اتضافت في «بعدين»');
  else if (id.startsWith('h_')) { const h = habit(id); saveHabit({ ...h, subs: [...h.subs, x] }, h); }
  else saveItem({ ...task(id), parts: [...task(id).parts, x] });
  document.querySelector(`main [data-new="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
});
// لو قائمة المهام الفرعية اتغيرت، نسبة النهارده تتحسب على القائمة الجديدة
function saveHabit(h, old, msg) {
  const id = L.logId(today(), h.id), l = logs.get(id), ids = x => (x?.subs || []).map(y => y.id).join();
  save([[h.id, strip(h)], ...(l && ids(h) !== ids(old) ? [[id, L.dayLog(h, today(), l.v, L.subsDone(old, l).filter(i => h.subs.some(y => y.id === i)))]] : [])], msg);
}
function board() {
  if (!labels.some(l => l.id === ui.label)) ui.label = '';
  if (!project(ui.fp)) ui.fp = '';
  const areas = allAreas(); if (!areas.includes(ui.area)) ui.area = '';
  const q = $('find').value.trim().toLowerCase();
  const show = t => (!ui.area || t.area === ui.area) && (!ui.label || (t.labels || []).includes(ui.label)) && (!ui.fp || t.proj === ui.fp) && (!q || [t.name, t.notes, project(t.proj)?.name, ...labelsOf(t).map(l => l.name), ...(t.parts || []).map(p => p.name)].join(' ').toLowerCase().includes(q));
  const open = tasks.filter(t => t.status === 'open' && show(t)), closed = tasks.filter(t => t.status !== 'open' && show(t) && !(t.from && t.doneAt < L.addDays(today(), -6))).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  const n = tasks.filter(t => t.status === 'open').length, nowN = tasks.filter(t => t.status === 'open' && t.bucket === 'now').length;
  $('band').innerHTML = `<h1>المهام</h1><small>${n ? `${tasksN(n)} مفتوحة${nowN ? `، منها ${nowN} لدلوقتي` : ''}` : 'اكتب كل اللي في دماغك، والترتيب بعدين'}</small>`;
  $('areas').innerHTML = ['', ...areas].map(a => `<button data-a="area" data-id="${esc(a)}" ${a ? `data-area="${esc(a)}"` : ''} aria-pressed="${a === ui.area}">${esc(a || 'الكل')}</button>`).join('') + '<button class="text" data-a="newArea">قسم جديد</button><button class="text" data-a="editAreas">تعديل الأقسام</button>';
  $('labels').innerHTML = labels.map(l => `<button data-a="label" data-id="${l.id}" aria-pressed="${l.id === ui.label}"><i style="background:${esc(l.color)}"></i>${esc(l.name)}</button>`).join('') + `<button class="text" data-a="editLabels">${labels.length ? 'تعديل الـ labels' : 'أضف labels'}</button>`;
  $('fproj').hidden = !projects.length;
  $('fproj').innerHTML = `<option value="">كل المشاريع</option>${projects.map(g => `<option value="${g.id}" ${g.id === ui.fp ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}`;
  const T = today(), opened = new Set([...$('board').querySelectorAll('details[open]')].map(x => x.dataset.k)), fold = (k, title, list, inArea) => list.length ? `<details data-k="${esc(k)}" ${opened.has(k) ? 'open' : ''}><summary>${title} (${list.length})</summary><div class="list">${list.map(t => taskCard(t, inArea)).join('')}</div></details>` : '';
  const split = all => [all.filter(t => !L.isFar(t, T)), all.filter(t => L.isFar(t, T)).sort((a, c) => a.plan.d.localeCompare(c.plan.d))], FAR = 'معادها بعد أسبوعين أو أكتر';
  // كل قسم بعنوانه وتحته مهامه: «دلوقتي» الأول وبعدها «بعدين»، وفي الآخر خانة إضافة للقسم نفسه
  const filtered = q || ui.label || ui.fp;
  const areaBox = a => {
    const all = open.filter(t => t.area === a); if (!all.length && (filtered || !ui.area)) return ''; // القسم الفاضي يظهر لما تختاره من فوق بس
    const [x, far] = split(all), list = [...x.filter(t => t.bucket === 'now'), ...x.filter(t => t.bucket !== 'now')];
    return `<section class="abox" data-area="${esc(a)}"><h2>${esc(a)}<small>${all.length ? tasksN(all.length) : 'مفيش مهام'}</small></h2>${list.length ? `<div class="list">${list.map(t => taskCard(t, true)).join('')}</div>` : ''}${fold('far:' + a, FAR, far, true)}${addLine(`area:${esc(a)}`, `مهمة جديدة في ${esc(a)}`)}</section>`;
  };
  $('board').innerHTML = `${(ui.area ? [ui.area] : areas).map(areaBox).join('') || `<p class="dim">${filtered ? 'مفيش مهام بالفلتر ده.' : 'مفيش مهام مفتوحة. اكتب مهمة فوق، أو اختار قسم وضيف فيه.'}</p>`}
    <div style="margin-top:28px">${fold('closed', 'خلصت أو اتلغت', closed.slice(0, 100))}</div>`;
}
// ---------- أقسام المهام ----------
const areaOptions = cur => [...new Set([...allAreas(), cur].filter(Boolean))].map(a => `<option ${a === cur ? 'selected' : ''}>${esc(a)}</option>`).join('');
const saveAreas = (areas, more = [], msg) => save([['settings', { ...S.all().get('settings'), areas }], ...more], msg);
function newArea() {
  openDlg('قسم جديد', '<label>اسم القسم<input name="name" required placeholder="مثلاً: طلبات البيت"></label>', f => {
    const name = f.name.value.trim(); if (!name) return false;
    if (allAreas().includes(name)) { toast('القسم ده موجود بالفعل'); return false; }
    const list = [...allAreas(), name]; ui.area = name; saveAreas(list, [], `قسم «${name}» اتعمل. ضيف أول مهمة فيه`);
  }, { ok: 'أضف' });
}
const areaRow = a => `<div class="arow" data-old="${esc(a)}"><input class="l-name" value="${esc(a)}" aria-label="اسم القسم" placeholder="اسم القسم"><button type="button" class="icon" data-a="upArea" aria-label="طلّع القسم لفوق"><svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button><button type="button" class="icon" data-a="delArea" aria-label="حذف القسم">${I.x}</button></div>`;
function areasForm() {
  const list = allAreas();
  openDlg('أقسام المهام', `<div id="arows">${list.map(areaRow).join('')}</div><div class="row"><button type="button" data-a="addArea">قسم جديد</button></div><small>لو حذفت قسم فيه مهام مفتوحة، مهامه هتتنقل لقسم «عام».</small>`, () => {
    const rows = [...$('arows').children].map(x => ({ old: x.dataset.old, name: x.querySelector('input').value.trim() })).filter(x => x.name);
    if (!rows.length) { toast('سيب قسم واحد على الأقل'); return false; }
    const to = (a, del) => rows.find(x => x.old && x.old === a)?.name ?? (del && list.includes(a) ? 'عام' : a);
    // الخلصان بيتغير اسم قسمه بس، ولو القسم اتحذف بيفضل باسمه القديم في التقارير
    const more = [...tasks, ...projects].map(x => [x, to(x.area, x.status === 'open' || x.id.startsWith('g_'))]).filter(([x, a]) => a !== x.area);
    ui.area = to(ui.area);
    saveAreas([...new Set([...rows.map(x => x.name), ...more.filter(([, a]) => a === 'عام').map(([, a]) => a)])], more.map(([x, area]) => [x.id, strip({ ...x, area })]), 'الأقسام اتحفظت');
  });
}
const toArea = t => openDlg('نقل لقسم', `<label>القسم<select name="to">${areaOptions(t.area)}</select></label>`, f => { const a = f.to.value; saveItem({ ...task(t.id), area: a }, `اتنقلت لـ«${a}»`); }, { ok: 'انقل' });
$('find').oninput = () => board();
$('fproj').onchange = e => { ui.fp = e.target.value; board(); };
$('quick').onsubmit = e => {
  e.preventDefault(); const v = $('quickName').value.trim(); if (!v) return;
  $('quickName').value = ''; addTasks([v]);
};
const newTask = name => ({ name, area: ui.tab === 'tasks' && ui.area || cfg.areas[0] || 'عام', bucket: 'later', prio: 2, min: 0, days: 0, plan: null, parts: [], hist: [], notes: '', labels: ui.tab === 'tasks' && ui.label ? [ui.label] : [], proj: ui.tab === 'tasks' && ui.fp || null, sec: null, status: 'open', at: Date.now() });
const addTasks = (names, area) => save(names.map((n, i) => [uid('t'), { ...newTask(n), ...(area ? { area } : {}), at: Date.now() + i }]), names.length === 1 ? `اتضافت في «${area || (ui.tab === 'tasks' ? newTask('').area : 'بعدين')}»` : `اتضافت ${tasksN(names.length)} في «بعدين»`);

let dragId;
document.addEventListener('dragstart', e => { dragId = e.target.closest?.('[data-drag]')?.dataset.drag; if (dragId) e.dataTransfer.setData('text/plain', dragId); });
const laneAt = e => dragId && e.target.closest?.('[data-area]');
document.addEventListener('dragover', e => { const l = laneAt(e); document.querySelectorAll('.over').forEach(x => x !== l && x.classList.remove('over')); if (l) { e.preventDefault(); l.classList.add('over'); } });
document.addEventListener('drop', e => { const l = laneAt(e), t = l && task(dragId); if (!t) return; e.preventDefault(); const a = l.dataset.area; if (a !== t.area) saveItem({ ...t, area: a }, `اتنقلت لـ«${a}»`); });
document.addEventListener('dragend', () => { dragId = null; document.querySelectorAll('.over').forEach(x => x.classList.remove('over')); });

const missed = (x, plan) => plan && L.planEnd(plan) < today() ? [...(x.hist || []), L.planEnd(plan)] : x.hist || [];
const noDates = t => (t.parts || []).map(p => p.done || !p.date ? p : { ...p, hist: missed(p, { s: 'day', d: p.date }), date: null });
function moveTask(t) {
  if (t.bucket === 'now') saveItem({ ...t, bucket: 'later', hist: missed(t, t.plan), plan: null, parts: noDates(t) }, 'اتنقلت لـ«بعدين»');
  else saveItem({ ...t, bucket: 'now' }, 'اتنقلت لـ«دلوقتي». حددلها معاد من الخطة');
}
const undoRun = (t, parts = L.openParts(t)) => saveAll(L.undoRun({ ...t, parts }, tasks), 'علامة «خلصت» اتشالت');
const toggleTask = t => t.status !== 'done' ? finish(t) : t.from ? undoRun(t) : saveItem({ ...t, status: 'open', doneAt: null, parts: L.openParts(t) });
function togglePart(t, pid) {
  const parts = (t.status === 'done' ? L.closeParts(t, t.doneAt) : t.parts).map(({ auto, ...p }) => p.id !== pid ? p : { ...p, done: !p.done, doneAt: p.done ? null : today() });
  if (t.from && t.status === 'done') return undoRun(t, parts);
  const all = parts.every(p => p.done);
  if (all && t.rep) return finish({ ...t, parts });
  saveItem({ ...t, parts, status: all ? 'done' : 'open', doneAt: all ? today() : null }, all ? 'كل المهام الفرعية خلصت، والمهمة اتقفلت' : '');
}

// ---------- الخطة ----------
const enAttrs = e => `data-id="${e.t.id}" data-p="${e.p?.id || ''}"`;
function entryRow(e) {
  const label = e.p ? e.p.name : e.t.name;
  return `<div class="item ${e.done ? 'done' : ''}"><div class="line">${e.next ? '<span class="tick soon" title="لسه مجاش دورها"></span>' : tick(e.p ? 'tpart' : 'task', e.t.id, e.done, `خلصت: ${label}`, e.p ? `data-p="${e.p.id}"` : '')}
    <button class="name" data-a="editTask" data-id="${e.t.id}"><b>${esc(label)}</b><span class="tags">${e.p ? `<span>من: ${esc(e.t.name)}</span>` : ''}${e.t.prio === 1 ? '<span class="p1">مهمة جداً</span>' : ''}${chips(e.t)}<span>${esc(e.t.area)}</span>${projTag(e.t)}${!e.p && e.plan?.n > 1 ? `<span>لحد ${dmy(L.planEnd(e.plan))}</span>` : ''}${e.min ? `<span>${mins(e.min)}</span>` : ''}${e.p ? '' : repTags(e.t)}</span></button>
    ${e.done || e.next ? '' : `<button data-a="when" ${enAttrs(e)}>المعاد</button>`}</div>${e.p || e.next ? '' : subBox(e.t)}</div>`;
}
function plan() {
  if (ui.scope === 'proj') return projectsView();
  const T = today(), s = ui.scope, d = ui.date || T, P = L.period(s, d, cfg.ws), ens = [...L.entries(tasks).filter(e => e.plan), ...L.upcoming(tasks, P.end)];
  const inP = (e, a = P.start, b = P.end) => e.plan.d <= b && (e.plan.s === 'day' ? L.planEnd(e.plan) : e.plan.d) >= a;
  const on = x => ens.filter(e => L.covers(e.plan, x)), load = x => on(x).reduce((a, e) => a + L.dayMin(e), 0);
  const mine = ens.filter(e => inP(e)), done = mine.filter(e => e.done).length;
  const title = s === 'day' ? fd(d) : s === 'week' ? `${dmy(P.start)} إلى ${dmy(P.end)}` : s === 'month' ? fmt(d, { month: 'long', year: 'numeric' }) : `سنة ${d.slice(0, 4)}`;
  $('band').innerHTML = `<div class="head"><div><h1>${title}</h1><small>${mine.length ? done ? `خلص ${done} من ${mine.length}` : `${tasksN(mine.length)} في الخطة` : 'لسه مفيش حاجة متخططة'}${s === 'day' ? `، ${load(d) ? `${mins(load(d))} من ${mins(cfg.cap)}` : mins(cfg.cap)} متاحة` : ''}</small></div>${segs('scope', SCOPE_TABS, s)}${stepper('pstep', s === 'day' ? 'النهارده' : 'الحالي')}</div>`;
  const late = ens.filter(e => L.isLate(e, T));
  const lateBox = late.length ? `<div class="late"><h2>متأخرات محتاجة قرارك (${late.length})</h2>${late.map(e => `<div class="item"><b>${esc(e.p ? `${e.p.name} (${e.t.name})` : e.t.name)}</b> <small>كان معادها ${planLabel(e.plan)}${e.hist.length ? `، واترحلت ${count(e.hist.length, 'مرة', 'مرتين', 'مرات', 'مرة')}` : ''}</small>
    <div class="acts"><button data-a="late" data-n="today" ${enAttrs(e)}>النهارده</button><button data-a="late" data-n="tomorrow" ${enAttrs(e)}>بكرة</button><button data-a="when" ${enAttrs(e)}>معاد تاني</button>${!e.p && e.t.rep ? `<button data-a="skip" data-id="${e.t.id}">فوّت المرة دي</button><button class="danger" data-a="stopRep" data-id="${e.t.id}">وقّف التكرار</button>` : `<button data-a="late" data-n="later" ${enAttrs(e)}>أجّلها لبعدين</button>${e.p ? '' : `<button class="danger" data-a="late" data-n="cancel" ${enAttrs(e)}>إلغاء</button>`}`}</div></div>`).join('')}</div>` : '';
  const whole = ens.filter(e => e.plan.s === s && s !== 'day' && inP(e));
  // المرشحين: مهام «دلوقتي» من غير معاد، أو معادها فترة أوسع بتحتوي الفترة دي
  const order = ['day', 'week', 'month', 'year'], si = order.indexOf(s);
  const cand = tasks.filter(t => t.status === 'open' && t.bucket === 'now' && (!t.plan || (order.indexOf(t.plan.s) > si && t.plan.d <= P.end && L.planEnd(t.plan) >= P.start)));
  const pick = P.end < T ? '' : `<div><h2 class="sec">اختار من «دلوقتي»</h2><div class="list">${cand.map(t => `<div class="item line"><button class="name" data-a="editTask" data-id="${t.id}"><b>${esc(t.name)}</b><span class="tags"><span>${esc(t.area)}</span>${t.min ? `<span>${mins(t.min)}</span>` : ''}${t.plan ? `<span>${planLabel(t.plan)}</span>` : ''}</span></button><button data-a="place" data-id="${t.id}">حطها هنا</button></div>`).join('') || '<p class="item dim">كل مهام «دلوقتي» ليها معاد. انقل من «بعدين» لو عايز تزود.</p>'}</div></div>`;
  let body;
  if (s === 'day') {
    const m = load(d), over = m > cfg.cap, unk = on(d).filter(e => !e.p && !e.min && !e.done).length;
    body = `<h2 class="sec">خطة اليوم</h2>${m ? `<div class="prog">${meter(Math.min(1, m / cfg.cap))}<span class="${over ? 'hot' : ''}">${over ? `زيادة ${mins(m - cfg.cap)}` : `باقي ${mins(cfg.cap - m)}`}</span></div>` : ''}${unk ? `<p class="dim">${tasksN(unk)} من غير وقت متوقع</p>` : ''}<div class="list" style="margin-top:12px">${on(d).map(entryRow).join('') || '<p class="item dim">اليوم فاضي. اختار مهمة من القائمة.</p>'}</div>`;
  } else if (s === 'week') {
    body = L.eachDay(P.start, P.end).map(x => `<div class="day"><h3 class="line"><button class="text name" data-a="toDay" data-id="${x}">${DAYS[L.toDate(x).getDay()]} ${dmy(x)}${x === T ? ' (النهارده)' : ''}</button>${load(x) ? `<small class="${load(x) > cfg.cap ? 'hot' : ''}">${mins(load(x))}</small>` : ''}</h3>${on(x).map(entryRow).join('')}</div>`).join('');
  } else if (s === 'month') {
    const lead = (L.toDate(P.start).getDay() - cfg.ws + 7) % 7;
    body = `<div class="cal">${[0, 1, 2, 3, 4, 5, 6].map(i => `<span class="dim">${SHORT[(i + cfg.ws) % 7]}</span>`).join('')}${'<span></span>'.repeat(lead)}${L.eachDay(P.start, P.end).map(x => { const a = on(x), l = a.some(e => L.isLate(e, T)); return `<button data-a="toDay" data-id="${x}" class="${x === T ? 'now' : ''}" aria-label="${fd(x)}، ${a.length} مهام">${+x.slice(8)}${a.length ? `<em class="${l ? 'hotbg' : ''}">${a.some(e => e.done) ? `${a.filter(e => e.done).length}/` : ''}${a.length}</em>` : ''}</button>`; }).join('')}</div><p class="dim" style="margin-top:8px">الرقم: اللي خلص من المخطط. اضغط على اليوم تفتحه.</p>`;
  } else {
    body = `<div class="months">${[...Array(12)].map((_, i) => { const m = L.period('month', `${d.slice(0, 4)}-${String(i + 1).padStart(2, '0')}-01`), a = ens.filter(e => e.plan.s !== 'year' && inP(e, m.start, m.end)), dn = a.filter(e => e.done).length; return `<button data-a="toMonth" data-id="${m.start}" class="${T >= m.start && T <= m.end ? 'now' : ''}"><b>${fmt(m.start, { month: 'long' })}</b><small>${a.length ? dn ? `${dn} من ${a.length}` : tasksN(a.length) : 'فاضي'}</small>${meter(a.length ? dn / a.length : 0)}</button>`; }).join('')}</div>`;
  }
  const wholeBox = s === 'day' ? '' : `<div class="block"><h2 class="sec">${{ week: 'أهداف الأسبوع', month: 'أهداف الشهر', year: 'أهداف السنة' }[s]}</h2><div class="list">${whole.map(entryRow).join('') || '<p class="item dim">مهام الفترة دي اللي لسه مالهاش يوم محدد بتظهر هنا.</p>'}</div></div>`;
  $('s-plan').innerHTML = `${lateBox}<div class="cols"><div>${body}</div><div>${wholeBox}${pick}</div></div>`;
}
// ---------- المشاريع ----------
const SCOPE_TABS = { proj: 'مشاريع', year: 'سنة', month: 'شهر', week: 'أسبوع', day: 'يوم' };
let gx = null; // مكان التمرير في الـ bar chart، عشان ميرجعش للأول مع كل تعديل
function gantt(rows) {
  const T = today(), withR = rows.filter(x => x.r);
  if (!withR.length) return '<div class="empty"><h3>لسه مفيش مواعيد</h3><p>حدد تاريخ بداية ومدة لأي نشاط، والـ bar chart هيترسم لوحده.</p></div>';
  let from = withR.reduce((a, x) => x.r.start < a ? x.r.start : a, withR[0].r.start), to = withR.reduce((a, x) => x.r.end > a ? x.r.end : a, withR[0].r.end);
  if (T < from && L.daysBetween(T, from) < 31) from = T;
  if (T > to && L.daysBetween(to, T) < 31) to = T;
  from = L.period('week', from, cfg.ws).start; to = L.addDays(to, 5);
  const span = L.daysBetween(from, to) + 1, zoom = ui.zoom || (span <= 45 ? 'day' : span <= 220 ? 'week' : 'month'), px = { day: 28, week: 9, month: 3 }[zoom];
  const nm = innerWidth < 820 ? 136 : 300, room = document.querySelector('main').clientWidth - nm - 34;
  to = L.addDays(from, Math.min(4000, Math.max(span, Math.ceil(room / px))) - 1);
  const total = L.daysBetween(from, to) + 1, X = d => L.daysBetween(from, d) * px, W = total * px;
  const months = [], ticks = [];
  for (let m = from; m <= to; m = L.shift('month', m, 1)) { const e = L.period('month', m).end, w = (L.daysBetween(m, e < to ? e : to) + 1) * px; months.push(`<b style="inset-inline-start:${X(m)}px;width:${w}px">${w > 50 ? fmt(m, w > 95 ? { month: 'long', year: 'numeric' } : { month: 'short' }) : ''}</b>`); if (zoom === 'month' && m > from) ticks.push([m, '']); }
  if (zoom !== 'month') for (let d = from; d <= to; d = L.addDays(d, zoom === 'day' ? 1 : 7)) ticks.push([d, zoom === 'day' ? +d.slice(8) : dmy(d).slice(0, 5)]);
  const bar = x => {
    if (!x.r) return '<small class="nob">من غير معاد</small>';
    const w = Math.max(6, (L.daysBetween(x.r.start, x.r.end) + 1) * px - 2), when = `${dmy(x.r.start)} إلى ${dmy(x.r.end)}`;
    return `<button class="gb ${x.head ? 'head' : ''} ${x.r.soft ? 'soft' : ''} ${x.late ? 'late1' : ''}" data-a="${x.a}" data-id="${x.id}" style="inset-inline-start:${X(x.r.start)}px;width:${w}px" title="${esc(x.name)}: ${when}، خلص ${pct(x.pct)}${x.late ? '، متأخر' : ''}" aria-label="${esc(x.name)}، ${when}، خلص ${pct(x.pct)}${x.late ? '، متأخر' : ''}"><i style="width:${Math.round(x.pct * 100)}%"></i></button>${x.pct > 0 && x.pct < 1 ? `<small class="gp" style="inset-inline-start:${X(x.r.start) + w + 6}px">${pct(x.pct)}</small>` : ''}`;
  };
  return `<div class="row sec gtools"><span class="lg"><i class="a"></i>خلص <i></i>باقي <i class="late1"></i>متأخر <i class="soft"></i>معاد تقريبي</span>${segs('zoom', { day: 'أيام', week: 'أسابيع', month: 'شهور' }, zoom)}</div>
    <div class="gantt" id="gantt" tabindex="0" role="region" aria-label="الجدول الزمني" data-today="${T >= from && T <= to ? X(T) : X(withR[0].r.start)}" style="--nm:${nm}px"><div class="gin" style="width:${nm + W}px">
    <div class="gl" aria-hidden="true">${ticks.map(([d]) => `<i style="inset-inline-start:${X(d)}px"></i>`).join('')}${T >= from && T <= to ? `<i class="now" style="inset-inline-start:${X(T) + px / 2}px"></i>` : ''}</div>
    <div class="gr gh" aria-hidden="true"><span class="gn"></span><div>${months.join('')}${ticks.map(([d, l]) => l === '' ? '' : `<small class="${d === T ? 'on' : ''}" style="inset-inline-start:${X(d)}px;width:${zoom === 'day' ? px : px * 7}px">${l}</small>`).join('')}</div></div>
    ${rows.map(x => `<div class="gr ${x.head ? 'sum' : ''}"><button class="gn" data-a="${x.a}" data-id="${x.id}" style="padding-inline-start:${4 + (x.depth || 0) * 12}px" title="${esc(x.name)}">${x.code ? `<bdi>${x.code}</bdi> ` : ''}${esc(x.name)}</button><div>${bar(x)}</div></div>`).join('')}</div></div>`;
}
function mountGantt() {
  const g = $('gantt'); if (!g) return;
  g.scrollLeft = gx ?? -Math.max(0, g.dataset.today - 80); g.onscroll = () => { gx = g.scrollLeft; };
}
const range = x => x.start ? `${dmy(x.start)} إلى ${dmy(x.end)}` : 'لسه من غير مواعيد';
const behind = x => x.planned - x.pct > .05;
const versus = x => x.planned ? `<small class="${behind(x) ? 'hot' : ''}">المفروض لحد النهارده ${pct(x.planned)}${behind(x) ? '، متأخر عن الخطة' : ''}</small>` : '';
const actsN = n => count(n, 'نشاط واحد', 'نشاطين', 'أنشطة', 'نشاط');
const order = ts => [...ts].sort((a, b) => (L.taskRange(a)?.start || '9').localeCompare(L.taskRange(b)?.start || '9') || a.at - b.at);
// صفوف المشروع بالترتيب: كل قسم وتحته أنشطته، والأنشطة اللي من غير قسم في الآخر
function projRows(g) {
  const T = today(), ts = inProj(g.id).filter(t => t.status !== 'cancel'), ids = new Set(g.secs.map(c => c.id));
  const act = (t, depth) => ({ t, id: t.id, a: 'editTask', name: t.name, depth, r: L.taskRange(t), pct: L.taskPct(t), late: L.entries([t]).some(e => L.isLate(e, T)) });
  const rows = L.wbs(g.secs).flatMap(({ s, code, depth }) => {
    const tree = L.secTree(g.secs, s.id), x = L.projStats(ts.filter(t => tree.includes(t.sec)), T);
    return [{ s, x, id: s.id, a: 'editSec', name: s.name, code, depth, head: true, r: x.start && { start: x.start, end: x.end }, pct: x.pct }, ...order(ts.filter(t => t.sec === s.id)).map(t => act(t, depth + 1))];
  });
  const loose = order(ts.filter(t => !ids.has(t.sec)));
  return { rows, loose: loose.map(t => act(t, 0)) };
}
function projectsView() {
  const T = today(), g = project(ui.proj);
  if (g) return projectView(g);
  $('band').innerHTML = `<div class="head"><div><h1>المشاريع</h1><small>${projects.length ? count(projects.length, 'مشروع واحد', 'مشروعين', 'مشاريع', 'مشروع') : 'قسّم الشغل الكبير لأقسام وأنشطة'}</small></div>${segs('scope', SCOPE_TABS, 'proj')}</div>`;
  const all = projects.map(p => ({ p, x: L.projStats(inProj(p.id), T) }));
  $('s-plan').innerHTML = !projects.length ? `<div class="empty"><h3>ابدأ بأول مشروع</h3><p>اكتب اسم المشروع وأقسامه، وبعدها حط الأنشطة جوه كل قسم. كل نشاط هيظهر لوحده في شاشة المهام.</p><button class="main" data-a="newProj">مشروع جديد</button></div>`
    : `<div class="row sec"><h2>مشاريعك</h2><button class="main" data-a="newProj">مشروع جديد</button></div><div class="list block">${all.map(({ p, x }) => `<div class="item"><div class="line"><button class="name" data-a="proj" data-id="${p.id}"><b>${esc(p.name)}</b><span class="tags"><span>${esc(p.area)}</span><span>${x.n ? actsN(x.n) : 'لسه من غير أنشطة'}</span><span>${range(x)}</span>${x.late ? `<span class="hot">${actsN(x.late)} متأخر</span>` : ''}</span></button><button data-a="proj" data-id="${p.id}">افتح</button></div>${x.n ? `<div class="prog">${meter(x.pct)}<b>${pct(x.pct)}</b></div>${versus(x)}` : ''}</div>`).join('')}</div>
      ${all.some(({ x }) => x.start) ? `<h2 class="sec">المشاريع على الزمن</h2>${gantt(all.map(({ p, x }) => ({ id: p.id, a: 'proj', name: p.name, r: x.start && { start: x.start, end: x.end }, pct: x.pct, late: x.late > 0 })))}` : ''}`;
  mountGantt();
}
function projectView(g) {
  const T = today(), x = L.projStats(inProj(g.id), T), { rows, loose } = projRows(g), over = g.end && x.end && x.pct < 1 && x.end > g.end ? L.daysBetween(g.end, x.end) : 0;
  $('band').innerHTML = `<div class="head"><div><button class="back" data-a="allProj">${I.prev}كل المشاريع</button><h1>${esc(g.name)}</h1><small>${range(x)}${g.end ? `، والمستهدف ${dmy(g.end)}` : ''}</small></div>${x.pct ? `<span class="big">${pct(x.pct)}</span>` : ''}${segs('scope', SCOPE_TABS, 'proj')}</div>`;
  const actRow = r => `<div class="line act ${r.t.status === 'done' ? 'done' : ''}" style="--d:${r.depth}">${tick('task', r.id, r.t.status === 'done', `خلصت: ${r.name}`)}<button class="name" data-a="editTask" data-id="${r.id}"><b>${esc(r.name)}</b><span class="tags">${chips(r.t)}${repTags(r.t)}${r.t.days ? `<span>${daysN(r.t.days)}</span>` : ''}${r.t.plan ? `<span class="${r.late ? 'hot' : ''}">${planLabel(r.t.plan)}${r.late ? ' (متأخر)' : ''}</span>` : r.r ? '' : '<span>من غير معاد</span>'}</span></button></div>${(r.t.parts || []).length ? `<div class="asub" style="--d:${r.depth}">${subBox(r.t)}</div>` : ''}`;
  const secRow = r => `<div class="line sect" style="--d:${r.depth}"><button class="name" data-a="editSec" data-id="${r.id}"><b><bdi>${r.code}</bdi> ${esc(r.name)}</b><span class="tags">${r.x.n ? `<span>${actsN(r.x.n)}</span><span>${range(r.x)}</span><span>${pct(r.pct)}</span>` : '<span>لسه من غير أنشطة</span>'}</span></button><button data-a="addActs" data-id="${r.id}" aria-label="أضف أنشطة في ${esc(r.name)}">أنشطة +</button></div>`;
  const list = rows.map(r => r.head ? secRow(r) : actRow(r)).join('')
    + (loose.length || !rows.length ? `<div class="line sect"><span class="name"><b>${rows.length ? 'من غير قسم' : 'أنشطة المشروع'}</b></span><button data-a="addActs" data-id="">أنشطة +</button></div>${loose.map(actRow).join('')}` : '');
  $('s-plan').innerHTML = `<div class="row sec ptools"><div class="chips">${Object.entries({ wbs: 'الأقسام والأنشطة', bars: 'Bar chart' }).map(([k, v]) => `<button data-a="pv" data-id="${k}" aria-pressed="${k === ui.pv}">${v}</button>`).join('')}</div><button data-a="newSec">قسم جديد</button><button data-a="editProj" data-id="${g.id}">تعديل المشروع</button></div>
    ${x.n ? `<div class="prog">${meter(x.pct)}<b>${pct(x.pct)}</b></div><p class="sec">${versus(x)} <small>النسبة موزونة بمدة كل نشاط.</small></p>` : ''}
    ${over ? `<p class="hot sec">آخر نشاط بيخلص بعد المستهدف بـ ${daysN(over)}.</p>` : ''}
    ${ui.pv === 'wbs' ? `<div class="tree">${list}</div>` : gantt([...rows, ...loose])}`;
  mountGantt();
}
const secOptions = (g, cur, skip = [], none = 'من غير قسم') => `<option value="">${none}</option>${g ? L.wbs(g.secs).filter(x => !skip.includes(x.s.id)).map(x => `<option value="${x.s.id}" ${x.s.id === cur ? 'selected' : ''}>${x.code} ${esc(x.s.name)}</option>`).join('') : ''}`;
function projForm(g) {
  const isNew = !g; g ||= { name: '', area: cfg.areas[0], end: null, secs: [], at: Date.now() };
  openDlg(isNew ? 'مشروع جديد' : 'تعديل المشروع', `<label>اسم المشروع<input name="name" required value="${esc(g.name)}"></label>
    <div class="two"><label>قسم المهام<select name="area">${areaOptions(g.area)}</select></label><label>المستهدف تخلصه (اختياري)${dateField('name="end"', g.end)}</label></div>
    ${isNew ? '<label>الأقسام الرئيسية (كل قسم في سطر)<textarea name="secs" rows="5" placeholder="التجهيزات&#10;التنفيذ&#10;التسليم"></textarea></label><small>تقدر تزود أقسام، أو أقسام جوه أقسام، بعدين.</small>' : ''}`,
  f => {
    if (!f.name.value.trim()) return false;
    const n = { ...g, id: g.id || uid('g'), name: f.name.value.trim(), area: f.area.value, end: f.end.value || null };
    if (isNew) { n.secs = f.secs.value.split('\n').map(v => v.trim()).filter(Boolean).map(name => ({ id: uid('s'), name, parent: null })); ui.proj = n.id; ui.pv = 'wbs'; gx = null; }
    saveItem(n, isNew ? 'المشروع اتعمل' : 'اتحفظ');
  }, { extra: isNew ? '' : `<button type="button" class="danger" data-a="delProj" data-id="${g.id}">حذف</button>` });
}
function secForm(id) {
  const g = project(ui.proj), c = g.secs.find(x => x.id === id);
  openDlg(c ? 'تعديل القسم' : 'قسم جديد', `<label>اسم القسم<input name="name" required value="${esc(c?.name)}"></label><label>جوه قسم<select name="parent">${secOptions(g, c?.parent, c ? L.secTree(g.secs, id) : [], 'قسم رئيسي')}</select></label>
    ${c ? `<fieldset><legend>الترتيب</legend><div class="row"><button type="button" data-a="secMove" data-id="${id}" data-n="-1">لفوق</button><button type="button" data-a="secMove" data-id="${id}" data-n="1">لتحت</button></div></fieldset>` : ''}`,
  f => {
    if (!f.name.value.trim()) return false;
    const now = project(g.id), v = { name: f.name.value.trim(), parent: f.parent.value || null };
    saveItem({ ...now, secs: c ? now.secs.map(x => x.id === id ? { ...x, ...v } : x) : [...now.secs, { id: uid('s'), ...v }] }, 'اتحفظ');
  }, { extra: c ? `<button type="button" class="danger" data-a="delSec" data-id="${id}">حذف القسم</button>` : '' });
}
function actsForm(sec) {
  const g = project(ui.proj), c = g.secs.find(x => x.id === sec), ends = inProj(g.id).filter(t => t.sec === (sec || null) && t.plan).map(t => L.planEnd(t.plan)).sort(), next = ends.length ? L.addDays(ends.at(-1), 1) : today();
  openDlg(`أنشطة في «${esc(c ? c.name : g.name)}»`, `<label>كل نشاط في سطر، والمدة بالأيام بعد نقطتين<textarea name="t" rows="6" placeholder="حفر الأساسات: 5&#10;صب الخرسانة: 3"></textarea></label>
    <label>أول نشاط يبدأ يوم (سيبه فاضي لو لسه مش عارف)${dateField('name="d"', next < today() ? today() : next)}</label>
    <fieldset><legend>المواعيد</legend>${radios('chain', { 1: 'ورا بعض', 0: 'كلهم يبدأوا مع بعض' }, 1)}</fieldset><small>هتلاقيهم في شاشة المهام على طول، وتضغط على أي نشاط تعدل فيه.</small>`,
  f => {
    const acts = L.parseActs(f.t.value, f.d.value, dlg.querySelector('[name=chain]:checked').value === '1'); if (!acts.length) return false;
    save(acts.map((a, i) => [uid('t'), { ...newTask(a.name), area: g.area, proj: g.id, sec: sec || null, days: a.days, plan: a.plan, bucket: a.plan ? 'now' : 'later', at: Date.now() + i }]), `اتضاف ${actsN(acts.length)}`);
  }, { ok: 'أضف' });
}

// ---------- الـ labels ----------
const PALETTE = ['#d9480f', '#1c7ed6', '#2f9e44', '#9c36b5', '#e0a100', '#c2255c', '#0c8599', '#6b7280'];
const nextColor = n => PALETTE[n % PALETTE.length];
const labelPick = (l, on) => `<label><input type="checkbox" name="lb" value="${l.id}" ${on ? 'checked' : ''}><span class="lbp"><i style="background:${esc(l.color)}"></i>${esc(l.name)}</span></label>`;
const labelRow = l => `<div class="lrow" data-id="${l.id || ''}"><input type="color" value="${esc(l.color)}" aria-label="اللون"><input class="l-name" value="${esc(l.name)}" aria-label="اسم الـ label" placeholder="مثلاً: مستني رد"><button type="button" class="icon" data-a="delLabel" aria-label="حذف الـ label">${I.x}</button></div>`;
function labelsForm() {
  openDlg('الـ labels', `<div id="lrows">${labels.map(labelRow).join('') || labelRow({ name: '', color: nextColor(0) })}</div><div class="row"><button type="button" data-a="addLabel">label جديد</button></div>`,
  () => {
    const rows = [...$('lrows').children].map((r, i) => ({ id: r.dataset.id, color: r.querySelector('[type=color]').value, name: r.querySelector('.l-name').value.trim(), i })).filter(x => x.name);
    save([...labels.filter(l => !rows.some(x => x.id === l.id)).map(l => [l.id, null]), ...rows.map(x => [x.id || uid('b'), { name: x.name, color: x.color, at: labels.find(l => l.id === x.id)?.at || Date.now() + x.i }])], 'اتحفظت');
  });
}

const PS = { day: 'يوم محدد أو تاريخ بداية', week: 'خلال أسبوع', month: 'خلال شهر', year: 'خلال سنة' };
function endNote() {
  const o = $('endNote'), f = dlg.querySelector('form').elements; if (!o) return;
  o.textContent = !f.ru?.value && f.ps.value === 'day' && f.pd.value && +f.days.value > 1 ? `هتخلص ${fd(L.addDays(f.pd.value, Math.round(+f.days.value) - 1))}` : '';
}
const daysOf = f => Math.min(3650, Math.max(0, Math.round(+f.days?.value || 0)));
function setPlan(t, pid, plan, msg) {
  if (pid) {
    const parts = t.parts.map(p => p.id !== pid ? p : { ...p, hist: missed(p, p.date && { s: 'day', d: p.date }), date: plan?.d || null });
    return saveItem({ ...t, parts, bucket: plan ? 'now' : t.bucket }, msg);
  }
  saveItem({ ...t, hist: missed(t, t.plan), plan: withDays(plan, t.days), bucket: plan ? 'now' : 'later' }, msg);
}

// ---------- الملاحظات ----------
// n_: {title, text, pin, at, up, rem: {d, t, u}, tasks: [ids]}. بتتحفظ لوحدها وانت بتكتب.
const noteText = n => [n.title, n.text].map(x => x.trim()).filter(Boolean).join('\n');
let ed = null, fresh = null, noteTimer; // ed: آخر نسخة من الملاحظة المفتوحة ظهرت في الخانات
const openNote = () => note(ui.note) || (fresh?.id === ui.note ? fresh : null);
function startNote(links = []) { const id = uid('n'); fresh = { id, title: '', text: '', pin: false, at: Date.now(), up: 0, rem: null, tasks: links }; go('notes', id); $('nTitle').focus(); }
function keepNote(more) {
  clearTimeout(noteTimer); if (!ed) return;
  const old = note(ed.id) || (fresh?.id === ed.id ? fresh : null), title = $('nTitle').value, text = $('nText').value; if (!old) return;
  if (!more && old.title === title && old.text === text) return;
  ed = { id: old.id, title, text };
  S.put([[old.id, strip({ ...old, title, text, ...more, up: Date.now() })]]);
}
const remText = r => `${r.u ? `${REP[r.u]}${r.u === 'day' ? '' : ` ${repText({ u: r.u, n: 1, a: r.d, w: [L.toDate(r.d).getDay()] }).replace(/^كل \S+ ?/, '')}`}` : fd(r.d)} ${clock(r.t)}`;
const remTag = n => !n.rem ? '' : L.noteNext(n, new Date()) ? `<span class="rp">تذكير ${remText(n.rem)}</span>` : `<span>تذكير فات ${remText(n.rem)}</span>`;
function notesView() {
  const n = openNote(); $('noteList').hidden = !!n; $('notePage').hidden = !n;
  if (!n) {
    ed = null;
    const q = $('nFind').value.trim().toLowerCase(), list = notes.filter(x => !q || [noteText(x), ...(x.tasks || []).map(i => task(i)?.name)].join(' ').toLowerCase().includes(q));
    $('band').innerHTML = `<h1>الملاحظات</h1><small>${notes.length ? count(notes.length, 'ملاحظة واحدة', 'ملاحظتين', 'ملاحظات', 'ملاحظة') : 'اكتب أي حاجة عايز ترجع لها بعدين'}</small>`;
    $('nFind').hidden = !notes.length;
    $('notes').innerHTML = list.map(x => { const body = x.title.trim() ? x.text.trim() : x.text.trim().split('\n').slice(1).join('\n').trim(), ts = (x.tasks || []).map(task).filter(Boolean); return `<button class="note" data-a="note" data-id="${x.id}"><b>${esc(L.noteName(x))}</b>${body ? `<span class="body">${esc(body.slice(0, 300))}</span>` : ''}<span class="tags">${x.pin ? '<span class="p1">مثبتة</span>' : ''}${remTag(x)}${ts.length ? `<span>مع مهمة: ${esc(ts[0].name)}${ts.length > 1 ? ` و${ts.length - 1} كمان` : ''}</span>` : ''}<span>اتعدلت ${fd(L.iso(new Date(x.up)))}</span></span></button>`; }).join('')
      || `<div class="empty"><p>${q ? 'مفيش ملاحظة فيها الكلام ده.' : 'لسه مفيش ملاحظات. افتح صفحة جديدة واكتب فيها، وتقدر تحط لها تذكير أو تربطها بمهمة.'}</p></div>`;
    return;
  }
  const first = ed?.id !== n.id;
  // تعديل جاي من جهاز تاني يظهر، إلا لو في كلام بيتكتب هنا ولسه ماتحفظش
  if (first || ($('nTitle').value === ed.title && $('nText').value === ed.text && (n.title !== ed.title || n.text !== ed.text))) { $('nTitle').value = n.title; $('nText').value = n.text; ed = { id: n.id, title: n.title, text: n.text }; growNote(); }
  $('band').innerHTML = `<button class="back" data-a="tab" data-id="notes">${I.prev}كل الملاحظات</button><p><small>${n.up ? `بتتحفظ لوحدها. آخر تعديل ${fd(L.iso(new Date(n.up)))}` : 'بتتحفظ لوحدها وانت بتكتب'}</small></p>`;
  const ts = (n.tasks || []).map(task).filter(Boolean);
  $('noteSide').innerHTML = `<div class="line"><span class="name"><b>التذكير</b><span class="tags">${remTag(n) || '<span>مفيش تذكير</span>'}</span></span><button data-a="noteRem">${n.rem ? 'تعديل' : 'أضف تذكير'}</button></div>
    <div class="line"><span class="name"><b>المهام المرتبطة</b>${ts.length ? '' : '<span class="tags"><span>مش مربوطة بمهمة</span></span>'}</span><button data-a="noteLink">اربط بمهمة</button></div>
    ${ts.length ? `<div class="list">${ts.map(t => `<div class="item ${t.status === 'done' ? 'done' : ''}"><div class="line">${t.status === 'cancel' ? '' : tick('task', t.id, t.status === 'done', `خلصت: ${t.name}`)}<button class="name" data-a="editTask" data-id="${t.id}"><b>${esc(t.name)}</b><span class="tags"><span>${esc(t.area)}</span>${t.plan ? `<span>${planLabel(t.plan)}</span>` : ''}</span></button><button class="icon" data-a="noteUnlink" data-id="${t.id}" aria-label="فك الربط مع ${esc(t.name)}">${I.x}</button></div></div>`).join('')}</div>` : ''}
    <div class="row"><button data-a="notePin" aria-pressed="${!!n.pin}">${n.pin ? 'شيل التثبيت' : 'ثبّتها فوق'}</button><button data-a="noteTask">اعملها مهمة</button><button data-a="noteCopy">نسخ النص</button><button class="danger" data-a="delNote">حذف</button></div>`;
}
// الخانة بتطول مع الكلام. المتصفحات الجديدة بتعملها من الـ CSS
function growNote() { if (CSS.supports('field-sizing', 'content')) return; const t = $('nText'), y = scrollY; t.style.height = 'auto'; t.style.height = t.scrollHeight + 4 + 'px'; scrollTo(0, y); }
for (const i of ['nTitle', 'nText']) $(i).addEventListener('input', () => { growNote(); clearTimeout(noteTimer); noteTimer = setTimeout(() => keepNote(), 800); });
$('nTitle').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('nText').focus(); } });
$('nFind').addEventListener('input', () => notesView());
addEventListener('pagehide', () => keepNote()); document.addEventListener('visibilitychange', () => { if (document.hidden) keepNote(); });
function noteRemForm() {
  const r = openNote().rem, T = today();
  openDlg('تذكير بالملاحظة', `<div class="two"><label>اليوم${dateField('name="d"', r?.d || T, true)}</label><label>الساعة<input name="t" type="time" required value="${r?.t || '09:00'}"></label></div>
    <label>يتكرر؟<select name="u"><option value="">مرة واحدة</option>${opts({ day: 'كل يوم', week: 'كل أسبوع في نفس اليوم', month: 'كل شهر في نفس اليوم', year: 'كل سنة في نفس اليوم' }, r?.u)}</select></label><div id="pushSet">${pushBox()}</div>`,
  f => {
    const rem = { d: f.d.value, t: f.t.value, u: f.u.value || null }; if (!rem.d) return false;
    if (!L.noteNext({ rem }, new Date())) { toast('المعاد ده فات. اختار وقت جاي'); return false; }
    keepNote({ rem }); toast(`هنفكرك ${remText(rem)}`);
  }, { extra: r ? '<button type="button" class="danger" data-a="noRem">شيل التذكير</button>' : '' });
}
function noteLinkForm() {
  const on = openNote().tasks || [], list = tasks.filter(t => on.includes(t.id) || t.status === 'open').sort((a, b) => on.includes(b.id) - on.includes(a.id));
  openDlg('اربط بمهمة', list.length ? `<input id="tkFind" type="search" placeholder="دوّر على مهمة" aria-label="دوّر على مهمة"><div class="tks">${list.map(t => `<label><input type="checkbox" name="tk" value="${t.id}" ${on.includes(t.id) ? 'checked' : ''}><span>${esc(t.name)} <small>${esc(t.area)}</small></span></label>`).join('')}</div>` : '<p class="dim">مفيش مهام مفتوحة. استخدم «اعملها مهمة» عشان تتحول لمهمة جديدة.</p>',
    () => { keepNote({ tasks: [...dlg.querySelectorAll('[name=tk]:checked')].map(i => i.value) }); toast('الربط اتحفظ'); }, { ok: list.length ? 'حفظ' : '' });
  if (list.length) $('tkFind').oninput = e => { const q = e.target.value.trim().toLowerCase(); for (const l of dlg.querySelectorAll('.tks label')) l.hidden = !l.textContent.toLowerCase().includes(q); };
}
function noteToTask(n) {
  if (ed?.id === n.id) { keepNote(); n = openNote(); }
  if (!noteText(n)) return toast('اكتب حاجة في الملاحظة الأول');
  const id = uid('t');
  S.put([[n.id, strip({ ...n, tasks: [...(n.tasks || []), id] })]]);
  save([[id, newTask(L.noteName(n))]], 'بقت مهمة في «بعدين»، ومربوطة بالملاحظة');
}

// ---------- التقارير ----------
function chart(title, sub, cols, table) {
  const max = Math.max(...cols.map(c => c.v || 0), 0), every = cols.length > 12 ? 5 : 1;
  return `<div class="block"><h2>${title}</h2><p class="dim">${sub}</p><div class="chart" role="img" aria-label="${title}">${cols.map(c => `<div tabindex="0" data-tip="${esc(c.tip)}">${c.v ? `<span style="height:${c.v / (c.max || max) * 100}%"></span>` : ''}</div>`).join('')}</div>
    <div class="axis" aria-hidden="true">${cols.map((c, i) => `<span>${i % every ? '' : esc(c.x)}</span>`).join('')}</div>
    <details><summary>الأرقام في جدول</summary><table><tr><th>${table[0]}</th><th>${table[1]}</th></tr>${cols.map(c => `<tr><td>${esc(c.long)}</td><td>${esc(c.val)}</td></tr>`).join('')}</table></details></div>`;
}
function reports() {
  const T = today(), s = ui.rs, d = ui.rd || T, P = L.period(s, d, cfg.ws), prev = L.period(s, L.shift(s, d, -1, cfg.ws), cfg.ws);
  const title = s === 'day' ? fd(d) : s === 'week' ? `${dmy(P.start)} إلى ${dmy(P.end)}` : s === 'month' ? fmt(d, { month: 'long', year: 'numeric' }) : `سنة ${d.slice(0, 4)}`;
  $('band').innerHTML = `<div class="head"><div><h1>${title}</h1><small>تقرير ${{ day: 'اليوم', week: 'الأسبوع', month: 'الشهر', year: 'السنة' }[s]}</small></div>${segs('rscope', { day: 'يوم', week: 'أسبوع', month: 'شهر', year: 'سنة' }, s)}${stepper('rstep', s === 'day' ? 'النهارده' : 'الحالي')}</div>`;
  const live = habits.filter(h => L.liveIn(h, P.start, P.end));
  const ad = L.adherence(live, logs, P.start, P.end, T), ad0 = L.adherence(habits, logs, prev.start, prev.end, T);
  const ts = L.taskStats(tasks, P.start, P.end, T), ts0 = L.taskStats(tasks, prev.start, prev.end, T);
  const lateNow = L.entries(tasks).filter(e => L.isLate(e, T));
  const prevName = { day: 'اليوم اللي قبله', week: 'الأسبوع اللي قبله', month: 'الشهر اللي قبله', year: 'السنة اللي قبلها' }[s];
  const diff = (a, b) => a === null || b === null ? '' : Math.round((a - b) * 100) === 0 ? `زي ${prevName}` : `${a > b ? 'أعلى' : 'أقل'} ${Math.abs(Math.round((a - b) * 100))} نقطة عن ${prevName}`;
  const time = [...logs.values()].filter(l => l.d >= P.start && l.d <= P.end && habit(l.h)?.measure === 'time').reduce((a, l) => a + l.v, 0);
  const H = ui.view !== 'tasks', K = ui.view !== 'habits';
  const k = (label, v, sub = '') => `<div><small>${label}</small><b>${v}</b><small>${sub}</small></div>`;
  const kpis = [H && k('الالتزام بالروتين', pct(ad.pct), diff(ad.pct, ad0.pct)), K && k('تنفيذ الخطة', pct(ts.rate), ts.planned ? ts.done ? `${ts.done} من ${ts.planned} في معادها أو بعده${ts.part ? '، ومعاهم اللي تم من المهام الفرعية' : ''}` : ts.part ? 'من اللي تم في المهام الفرعية' : `${tasksN(ts.planned)} لسه ماخلصتش` : 'مفيش مهام معادها هنا'), K && k('خلصت في الفترة', ts.finished || '—', ts0.finished ? `${prevName}: ${ts0.finished}` : ''), K && k('متأخر دلوقتي', lateNow.length || '—', [ts.moved && `${ts.moved} اترحلت`, ts.missed && `${ts.missed} فاتت`].filter(Boolean).join('، ')), H && ui.view === 'habits' && k('عادات في الفترة', live.length), H && ui.view === 'habits' && k('أطول سلسلة حالية', live.length ? daysN(Math.max(...live.map(h => L.streak(h, logs, T)))).replace(/^0 .*/, '—') : '—'), H && ui.view === 'habits' && k('وقت العادات', time ? mins(time) : '—')].filter(Boolean).join('');
  const buckets = s === 'year' ? [...Array(12)].map((_, i) => { const m = L.period('month', `${d.slice(0, 4)}-${String(i + 1).padStart(2, '0')}-01`); return { ...m, x: String(i + 1), long: fmt(m.start, { month: 'long' }) }; })
    : L.eachDay(P.start, P.end).map(x => ({ start: x, end: x, x: s === 'week' ? SHORT[L.toDate(x).getDay()] : String(+x.slice(8)), long: fd(x) }));
  const tips = L.suggestions({ habits, tasks, logs, today: T, cap: cfg.cap, fmtDate: fd, projects });
  const habitList = live.map(h => {
    const a = L.adherence([h], logs, P.start, P.end, T), f = L.forecast(h, logs, T), sum = L.habitLogs(h, logs).filter(l => l.d >= P.start && l.d <= P.end).reduce((x, l) => x + l.v, 0), st = L.streak(h, logs, T);
    return `<div class="item"><div class="line"><button class="name" data-a="editHabit" data-id="${h.id}"><b>${esc(h.name)}</b><span class="tags">${sum ? `<span>${h.measure === 'check' ? daysN(sum) : `${num(sum)} ${esc(unitOf(h))}`}</span>` : a.pct ? '' : '<span>لسه مفيش تسجيل</span>'}${(h.subs || []).length ? `<span>${subsN(h.subs.length)}</span>` : ''}${st > 1 ? `<span>${daysN(st)} ورا بعض</span>` : ''}${(h.parts || []).length ? `<span>الخطة الطويلة ${pct(f.pct)}</span>` : ''}${f.late ? '<span class="hot">متأخرة عن المستهدف</span>' : ''}</span></button><b>${pct(a.pct)}</b></div>${a.pct === null ? '' : `<div class="prog">${meter(a.pct)}</div>`}
      ${s === 'week' || s === 'month' ? `<div class="cells" aria-hidden="true">${buckets.map(b => { const fr = L.dayFrac(h, b.start, logs); return `<i class="${!L.isDue(h, b.start) || b.start > T ? 'off' : ''}" title="${esc(b.long)}: ${pct(fr)}" ${fr ? `style="background:color-mix(in oklab,var(--pri) ${Math.round(30 + fr * 70)}%,var(--track))"` : ''}></i>`; }).join('')}</div>` : ''}</div>`;
  }).join('');
  const areas = L.areaMinutes(tasks, P.start, P.end), top = Math.max(...areas.map(a => a.min), 1);
  const reps = tasks.filter(t => t.rep).map(t => ({ t, x: L.repStats(t, tasks, P.start, P.end, T) })).filter(({ t, x }) => x.planned || t.status === 'open');
  const repList = reps.map(({ t, x }) => `<div class="item"><div class="line"><button class="name" data-a="editTask" data-id="${t.id}"><b>${esc(t.name)}</b><span class="tags"><span class="rp">${repText(t.rep)}</span>${x.planned ? `<span>خلصت ${x.done} من ${x.planned}</span>` : ''}${x.missed ? `<span class="hot">فاتت ${count(x.missed, 'مرة', 'مرتين', 'مرات', 'مرة')}</span>` : ''}${x.streak > 1 ? `<span>${count(x.streak, 'مرة', 'مرتين', 'مرات', 'مرة')} ورا بعض</span>` : ''}${t.status === 'open' ? `<span>الجاية ${fd(t.plan.d)}</span>` : '<span>وقفت</span>'}</span></button><b>${pct(x.rate)}</b></div>${x.planned ? `<div class="prog">${meter(x.rate)}</div>` : ''}</div>`).join('');
  const active = tasks.filter(t => t.status === 'open' && (t.parts || []).length).sort((a, b) => L.taskPct(b) - L.taskPct(a));
  $('s-reports').innerHTML = `<div class="chips sec">${Object.entries({ all: 'الكل', habits: 'الروتين', tasks: 'المهام' }).map(([a, b]) => `<button data-a="view" data-id="${a}" aria-pressed="${a === ui.view}">${b}</button>`).join('')}</div>
    <div class="kpis">${kpis}</div><div class="cols"><div>
    ${H && s !== 'day' ? chart('الالتزام بالروتين', s === 'year' ? 'متوسط كل شهر من 100%' : 'نسبة كل يوم من 100%', buckets.map(b => { const a = L.adherence(live, logs, b.start, b.end, T).pct; return { ...b, v: a, max: 1, val: pct(a), tip: `${b.long}: ${pct(a)}` }; }), ['الفترة', 'الالتزام']) : ''}
    ${H ? `<div class="block"><h2 class="sec">كل عادة لوحدها</h2><div class="list">${habitList || '<p class="item dim">مفيش عادات في الفترة دي.</p>'}</div></div>` : ''}
    ${K && s !== 'day' ? chart('المهام اللي خلصت', s === 'year' ? 'العدد في كل شهر' : 'العدد في كل يوم', buckets.map(b => { const n = L.taskStats(tasks, b.start, b.end, T).finished; return { ...b, v: n, val: n || '—', tip: `${b.long}: ${n || 'مفيش'}` }; }), ['الفترة', 'خلصت']) : ''}
    ${K && repList ? `<div class="block"><h2 class="sec">المهام المتكررة</h2><div class="list">${repList}</div></div>` : ''}
    </div><div>
    <div class="block"><h2 class="sec">مقترحات</h2>${tips.length ? `<ul class="tips">${tips.map(t => `<li class="l${t.level}">${esc(t.text)}</li>`).join('')}</ul>` : `<p class="dim">${habits.length || tasks.length ? 'مفيش ملاحظات دلوقتي. المقترحات بتبقى أدق بعد أسبوع تسجيل.' : 'ابدأ بعادة ومهمة، والمقترحات هتطلع من تسجيلك.'}</p>`}</div>
    ${K && lateNow.length ? `<div class="late"><div class="row"><h2>التأخيرات</h2><button data-a="goDay">خد قرار</button></div>${lateNow.map(e => `<div class="item">${esc(e.p ? `${e.p.name} (${e.t.name})` : e.t.name)} <small>متأخرة ${daysN(L.daysBetween(L.planEnd(e.plan), T))}</small></div>`).join('')}</div>` : ''}
    ${K && projects.length ? `<div class="block"><h2 class="sec">تقدم المشاريع دلوقتي</h2><div class="list">${projects.map(p => { const x = L.projStats(inProj(p.id), T); return `<div class="item"><button class="name" data-a="proj" data-id="${p.id}"><b>${esc(p.name)}</b></button><div class="prog">${meter(x.pct)}<b>${pct(x.pct)}</b></div>${versus(x)}</div>`; }).join('')}</div></div>` : ''}
    ${K && active.length ? `<div class="block"><h2 class="sec">تقدم المهام حسب مهامها الفرعية</h2><div class="list">${active.map(t => `<div class="item"><button class="name" data-a="editTask" data-id="${t.id}"><b>${esc(t.name)}</b></button><div class="prog">${meter(L.taskPct(t))}<b>${pct(L.taskPct(t))}</b></div></div>`).join('')}</div></div>` : ''}
    ${K && areas.length ? `<div class="block"><h2>وقت المهام اللي خلصت</h2><p class="dim sec">بالوقت المتوقع لكل مهمة، حسب القسم</p>${areas.map(a => `<div style="margin-bottom:10px"><div class="line"><span class="name">${esc(a.area)}</span><small>${a.min ? mins(a.min) : tasksN(a.n) + ' من غير وقت'}</small></div>${meter(a.min / top)}</div>`).join('')}</div>` : ''}
    </div></div>`;
}

// ---------- النوافذ ----------
const dlg = $('dlg');
let submit;
function openDlg(title, body, onSubmit, { ok = 'حفظ', extra = '' } = {}) {
  dlg.innerHTML = `<form method="dialog" novalidate><h2 id="dlgTitle">${title}</h2>${body}<div class="foot"><p id="dlgMsg" role="alert"></p>${ok ? `<button class="main" value="ok">${ok}</button>` : ''}<button type="button" data-a="close">${ok ? 'رجوع' : 'إغلاق'}</button>${extra}</div></form>`;
  submit = onSubmit; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0;
}
// المراجعة بنفسنا بدل المتصفح: خانة مخفية متمنعش الحفظ، وأي نقص يتقال بالعربي وبنروح لمكانه.
const wrong = i => { const v = i.validity; return v.customError ? i.validationMessage : v.valueMissing ? 'الخانة دي لازم تتملي' : v.tooShort ? `لازم ${i.minLength} حروف على الأقل` : v.typeMismatch ? 'الإيميل مش مكتوب صح' : v.rangeUnderflow ? `أقل رقم ${i.min}` : v.rangeOverflow ? `أكبر رقم ${i.max}` : 'القيمة مش صح'; };
dlg.addEventListener('submit', e => {
  e.preventDefault();
  const f = dlg.querySelector('form').elements, say = m => { $('dlgMsg').textContent = m; };
  say('');
  const bad = [...f].find(i => i.willValidate && !i.checkValidity() && !i.closest('[hidden],.gen'));
  if (bad) { const n = bad.closest('label')?.firstChild?.textContent.trim(); say(`${n ? n + ': ' : ''}${wrong(bad)}`); const fold = bad.closest('details'); if (fold) fold.open = true; bad.scrollIntoView({ block: 'center' }); return bad.focus({ preventScroll: true }); }
  if (submit?.(f) !== false) dlg.close();
  else if (!$('dlgMsg').textContent && !$('authNote')) say('كمّل البيانات الناقصة الأول');
});
dlg.addEventListener('input', () => { if ($('dlgMsg')) $('dlgMsg').textContent = ''; }, true);
const radios = (name, map, cur) => `<div class="pick">${Object.entries(map).map(([k, v]) => `<label><input type="radio" name="${name}" value="${k}" ${String(cur) === k ? 'checked' : ''}><span>${v}</span></label>`).join('')}</div>`;

// خانة تاريخ بصيغة يوم/شهر/سنة على أي جهاز. الخانة المخفية بتشيل القيمة بس، والنتيجة بنرسمها إحنا،
// لأن نتيجة المتصفح مبتفتحش من زرار على كل الأجهزة وشكلها بيتغير حسب لغة الجهاز.
const dateField = (attrs, v, req) => `<span class="date"><input class="d-text" inputmode="numeric" placeholder="يوم/شهر/سنة" dir="ltr" autocomplete="off" value="${v ? dmy(v) : ''}" ${req ? 'required' : ''}><input ${attrs} type="date" value="${v || ''}" hidden><button type="button" class="icon" data-a="pickDate" aria-label="افتح النتيجة"><svg viewBox="0 0 24 24"><path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"/></svg></button></span>`;
const latin = s => s.replace(/[٠-٩]/g, c => c.charCodeAt(0) - 1632).replace(/[۰-۹]/g, c => c.charCodeAt(0) - 1776);
function parseDmy(s) {
  const m = latin(s).trim().match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})$/); if (!m) return null;
  const y = m[3].length === 2 ? 2000 + +m[3] : +m[3], d = new Date(y, m[2] - 1, +m[1]);
  return y > 1999 && d.getMonth() === m[2] - 1 && d.getDate() === +m[1] ? L.iso(d) : null;
}
function typedDate(i, e) {
  const nat = i.nextElementSibling;
  if (e?.inputType?.startsWith('insert')) {
    let s = latin(i.value).replace(/[.\-\/]+/g, '/');
    if (/^(\d{2}|\d{1,2}\/\d{2})$/.test(s)) s += '/';
    if (s !== i.value) i.value = s;
  }
  const v = i.value.trim() ? parseDmy(i.value) : '';
  nat.value = v || '';
  i.setCustomValidity(v === null ? 'اكتب التاريخ يوم/شهر/سنة، مثلاً 05/01/2027' : v && nat.min && v < nat.min ? 'اختار تاريخ النهارده أو بعده' : '');
}
dlg.addEventListener('change', e => { const x = e.target; if (x.id === 'calY' || x.id === 'calMo') { calM = `${$('calY').value}-${$('calMo').value}-01`; drawCal(); } else if (x.classList.contains('d-text') && x.nextElementSibling.value) x.value = dmy(x.nextElementSibling.value); });
// النتيجة
let calI, calM;
function drawCal() {
  const nat = calI.nextElementSibling, T = today(), y = +calM.slice(0, 4), lead = (L.toDate(calM).getDay() - cfg.ws + 7) % 7, y0 = +T.slice(0, 4);
  const years = [...new Set([...Array(14)].map((_, i) => y0 - 3 + i).concat(y))].sort((a, b) => a - b);
  let box = $('calp'); if (!box) { box = document.createElement('div'); box.id = 'calp'; box.dataset.a = 'calClose'; dlg.append(box); }
  box.innerHTML = `<div class="calc" data-a="none" role="group" aria-label="اختار التاريخ"><div class="line"><button type="button" class="icon" data-a="calMove" data-n="-1" aria-label="الشهر السابق">${I.prev}</button>
    <select id="calMo" aria-label="الشهر">${[...Array(12)].map((_, i) => { const m = String(i + 1).padStart(2, '0'); return `<option value="${m}" ${m === calM.slice(5, 7) ? 'selected' : ''}>${fmt(`2027-${m}-01`, { month: 'long' })}</option>`; }).join('')}</select><select id="calY" aria-label="السنة">${years.map(v => `<option ${v === y ? 'selected' : ''}>${v}</option>`).join('')}</select>
    <button type="button" class="icon" data-a="calMove" data-n="1" aria-label="الشهر التالي">${I.next}</button></div>
    <div class="cal">${[0, 1, 2, 3, 4, 5, 6].map(i => `<span class="dim">${SHORT[(i + cfg.ws) % 7]}</span>`).join('')}${'<span></span>'.repeat(lead)}${L.eachDay(calM, L.period('month', calM).end).map(d => `<button type="button" data-a="calPick" data-id="${d}" class="${d === T ? 'now' : ''}" aria-pressed="${d === nat.value}" aria-label="${DAYS[L.toDate(d).getDay()]} ${dmy(d)}" ${nat.min && d < nat.min ? 'disabled' : ''}>${+d.slice(8)}</button>`).join('')}</div>
    <div class="row"><button type="button" class="main" data-a="calPick" data-id="${T}">النهارده</button>${calI.required ? '' : '<button type="button" data-a="calPick" data-id="">امسح التاريخ</button>'}<button type="button" data-a="calClose">رجوع</button></div></div>`;
}
const closeCal = () => { const b = $('calp'); if (!b) return false; b.remove(); calI.parentElement.querySelector('button').focus(); return true; };
dlg.addEventListener('cancel', e => { if (closeCal()) e.preventDefault(); });
// الكتابة في خانة رقم بتستبدل الرقم القديم على طول
document.addEventListener('focusin', e => { if (e.target.type === 'number') e.target.select(); });

// محرر واحد لتلات حاجات: sub مهام العادة الفرعية كل يوم، task مهام المهمة الفرعية، habit أجزاء خطة العادة الطويلة
const EDITOR = {
  sub: ['المهام الفرعية', 'بتتعاد من جديد كل يوم، وكلها بوزن متساوي. من غيرها التقدم بيتحسب من العادة نفسها.'],
  task: ['المهام الفرعية', 'كلها بوزن متساوي، والتقدم بيتحسب من اللي خلص منها. من غيرها بيتحسب من المهمة نفسها.'],
  habit: ['الأجزاء ونسبة كل جزء', 'سيب الوزن فاضي يتقسم بالتساوي، أو اكتب النسبة اللي عايزها.'],
};
function partRow(p, kind) {
  const del = `<button type="button" class="icon" data-a="delPart" aria-label="حذف ${esc(p.name)}">${I.x}</button>`;
  if (kind !== 'habit') return `<div class="prow sub ${kind === 'task' ? 'dated' : ''}" data-pid="${p.id || ''}"><input class="f-name" value="${esc(p.name)}" placeholder="اسم المهمة الفرعية" aria-label="اسم المهمة الفرعية" enterkeyhint="next">${del}${kind === 'task' ? `<label><span>يومها (اختياري)</span>${dateField('class="f-date"', p.date)}</label>` : ''}</div>`;
  return `<div class="prow" data-pid="${p.id || ''}"><label class="pn">اسم الجزء<input class="f-name" value="${esc(p.name)}"></label><label>الكمية<input class="f-total" type="number" min="0" step="any" value="${p.total || ''}"></label>
    <label>الوزن %<input class="f-w" type="number" min="0" max="100" step="any" placeholder="تلقائي" value="${p.w ?? ''}"></label>${del}</div>`;
}
const partsEditor = (parts, kind) => `<fieldset class="ed" id="ed-${kind}" data-kind="${kind}"><legend>${EDITOR[kind][0]}</legend><small>${EDITOR[kind][1]}</small>
  <div class="prows">${parts.map(p => partRow(p, kind)).join('')}</div>${kind === 'habit' ? '<small id="wsum"></small>' : ''}<div class="row"><button type="button" data-a="addPart">${kind === 'habit' ? 'جزء جديد' : 'مهمة فرعية جديدة'}</button></div>
  ${kind === 'sub' ? '' : `<details class="gen"><summary>أضف عدد كبير مرة واحدة</summary><div class="two"><label>العدد<input class="gn" type="number" min="1" max="120" value="30"></label><label>الاسم<input class="gname" value="${kind === 'habit' ? 'جزء' : 'درس'}"></label></div><div class="two">${kind === 'habit' ? '<label>كمية كل جزء<input class="gt" type="number" min="0" step="any" value="20"></label>' : '<span></span>'}<button type="button" data-a="genParts">أضفهم</button></div></details>`}</fieldset>`;
function addRow(box) { const l = box.querySelector('.prows'); l.insertAdjacentHTML('beforeend', partRow({ name: '' }, box.dataset.kind)); l.lastElementChild.querySelector('input').focus(); weightNote(); }
// Enter في اسم مهمة فرعية بينقل للي بعدها بدل ما يحفظ النافذة
dlg.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.isComposing || !e.target.classList.contains('f-name')) return;
  e.preventDefault(); const next = e.target.closest('.prow').nextElementSibling;
  if (next) next.querySelector('.f-name').focus(); else if (e.target.value.trim()) addRow(e.target.closest('.ed'));
});
const readParts = (kind, old) => [...$('ed-' + kind).querySelector('.prows').children].map(r => {
  const o = (old || []).find(p => p.id === r.dataset.pid) || { id: uid('p') }, g = c => r.querySelector(c)?.value.trim();
  const p = { ...o, name: g('.f-name') };
  if (r.querySelector('.f-w')) p.w = g('.f-w') === '' ? null : Math.max(0, +g('.f-w'));
  if (r.querySelector('.f-total')) p.total = +g('.f-total') || 0;
  if (r.querySelector('.f-date')) { const nd = g('.f-date') || null; if (nd !== (o.date || null) && !o.done) p.hist = missed(o, o.date && { s: 'day', d: o.date }); p.date = nd; }
  return p;
}).filter(p => p.name);
function weightNote() {
  if (!$('wsum')) return;
  const v = [...document.querySelectorAll('.f-w')].map(i => i.value), sum = v.reduce((a, x) => a + (+x || 0), 0), auto = v.filter(x => x === '').length;
  $('wsum').className = sum > 100 || (sum === 100 && auto) ? 'hot' : '';
  $('wsum').textContent = !v.length || auto === v.length ? '' : sum > 100 ? `المجموع ${num(sum)}%، أكبر من 100. هنحسبها كنسب من المجموع.${auto ? ' الأجزاء التلقائية هتبقى صفر.' : ''}`
    : auto ? `محدد ${num(sum)}%، والباقي ${num(100 - sum)}% بيتقسم على ${count(auto, 'جزء واحد', 'جزئين', 'أجزاء', 'جزء')}.` : sum < 100 ? `المجموع ${num(sum)}%، هنحسبها كنسب من المجموع.` : 'المجموع 100%.';
}
dlg.addEventListener('input', e => {
  if (e.target.classList.contains('f-w')) weightNote();
  if (e.target.classList.contains('d-text')) typedDate(e.target, e);
  if (e.target.name === 'measure') habitKind();
  if (e.target.name === 'proj') dlg.querySelector('[name=sec]').innerHTML = secOptions(project(e.target.value));
  endNote(); repNote();
  if ($('qprev')) previewQuote();
  if (e.target.name === 'scr') { target = e.target.value; drawSw(); }
  if (e.target.id === 'bgc') setBg(e.target.value);
  if (e.target.id === 'hdc') { draft.head = e.target.value; drawSw(); }
});
function habitKind() {
  const m = dlg.querySelector('[name=measure]:checked').value;
  $('fTarget').hidden = m === 'check'; $('fUnit').hidden = m !== 'count';
  $('tLabel').textContent = m === 'time' ? 'كام دقيقة في اليوم' : 'المستهدف في اليوم';
}

const newHabit = () => ({ name: '', measure: 'check', target: '', unit: '', days: [0, 1, 2, 3, 4, 5, 6], start: today(), goal: '', parts: [], at: Date.now() });
function habitForm(h, preset) {
  const P = { quran: { name: 'حفظ القرآن', measure: 'count', target: 1, unit: 'صفحة' }, read: { name: 'القراءة', measure: 'time', target: 30 } }[preset];
  const isNew = !h;
  h ||= { ...newHabit(), ...P };
  const order = [0, 1, 2, 3, 4, 5, 6].map(i => (i + cfg.ws) % 7);
  openDlg(isNew ? 'عادة جديدة' : 'تعديل العادة', `
    <label>اسم العادة<input name="name" required value="${esc(h.name)}"></label>
    ${partsEditor(h.subs || [], 'sub')}
    <fieldset><legend>القائمة</legend>${radios('bucket', { now: 'دلوقتي', later: 'بعدين' }, L.isLater(h) ? 'later' : 'now')}</fieldset>
    <fieldset><legend>بتتقاس بإيه؟</legend>${radios('measure', { check: 'تم أو لأ', count: 'عدد', time: 'وقت' }, h.measure)}</fieldset>
    <div class="two"><label id="fTarget"><span id="tLabel"></span><input name="target" type="number" min="0.1" step="any" value="${h.target || ''}"></label><label id="fUnit">الوحدة<input name="unit" placeholder="صفحة، آية، كوب" value="${esc(h.unit)}"></label></div>
    <fieldset><legend>أيام العادة</legend><div class="pick">${order.map(i => `<label><input type="checkbox" name="days" value="${i}" ${h.days.includes(i) ? 'checked' : ''}><span>${DAYS[i]}</span></label>`).join('')}</div></fieldset>
    <details class="fold" ${(h.parts || []).length ? 'open' : ''}><summary>خطة طويلة بأجزاء، زي حفظ القرآن أو كتاب (اختياري)</summary><div>${partsEditor(h.parts || [], 'habit')}
    <label>عايز تخلص الخطة إمتى؟ (اختياري)${dateField('name="goal"', h.goal)}</label></div></details>
    ${isNew || !(h.parts || []).length ? '' : `<small>لو كنت مخلص أجزاء قبل ما تستخدم التطبيق، علّم عليها من زرار «الأجزاء» في شاشة الروتين.</small>`}`,
  f => {
    const measure = dlg.querySelector('[name=measure]:checked').value, days = [...dlg.querySelectorAll('[name=days]:checked')].map(i => +i.value);
    if (!f.name.value.trim() || (measure !== 'check' && !(+f.target.value > 0)) || !days.length) { toast(!days.length ? 'اختار يوم واحد على الأقل' : 'اكتب الاسم والمستهدف'); return false; }
    const later = dlg.querySelector('[name=bucket]:checked').value === 'later', moved = later !== L.isLater(h);
    saveHabit({ ...L.setLater(h, later, today(), logs.has(L.logId(today(), h.id))), id: h.id || uid('h'), subs: readParts('sub', h.subs), name: f.name.value.trim(), measure, target: measure === 'check' ? 1 : +f.target.value, unit: f.unit.value.trim(), days, goal: f.goal.value || null, parts: readParts('habit', h.parts) }, h, moved ? later ? isNew ? 'اتضافت في «بعدين»' : 'اتنقلت لـ«بعدين»، وتاريخها محفوظ' : 'بدأت من النهارده' : isNew ? 'العادة اتضافت' : 'اتحفظت');
  }, { extra: isNew ? '' : `<button type="button" class="danger" data-a="stopHabit" data-id="${h.id}">${L.isLater(h) && !L.habitLogs(h, logs).length ? 'حذف' : 'إيقاف'}</button>` });
  habitKind(); weightNote();
}
function taskForm(t) {
  const isNew = !t.id; dlg.dataset.task = t.id || '';
  openDlg(isNew ? 'مهمة جديدة' : 'تعديل المهمة', `
    <label>المهمة<input name="name" required value="${esc(t.name)}"></label>
    ${partsEditor(t.parts || [], 'task')}
    <div class="two"><label>القسم<select name="area">${areaOptions(t.area)}</select></label><label>محتاجة كام دقيقة؟<input name="min" type="number" min="0" step="any" value="${t.min || ''}"></label></div>
    ${projects.length ? `<div class="two"><label>المشروع<select name="proj"><option value="">من غير مشروع</option>${projects.map(g => `<option value="${g.id}" ${g.id === t.proj ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label><label>قسم المشروع<select name="sec">${secOptions(project(t.proj), t.sec)}</select></label></div>` : ''}
    <fieldset><legend>Labels</legend><div class="pick" id="lpick">${labels.map(l => labelPick(l, (t.labels || []).includes(l.id))).join('')}</div><div class="addl"><input id="lnew" placeholder="label جديد" aria-label="اسم label جديد"><button type="button" data-a="newLabel">أضف</button></div></fieldset>
    <fieldset><legend>الأولوية</legend>${radios('prio', PRIO, t.prio)}</fieldset>
    <fieldset id="bucketBox"><legend>القائمة</legend>${radios('bucket', { now: 'دلوقتي', later: 'بعدين' }, t.bucket)}</fieldset>
    <div class="two"><label id="psBox">المعاد<select name="ps"><option value="">من غير معاد</option>${opts(PS, t.plan?.s)}</select></label><label><span id="pdName">التاريخ</span>${dateField('name="pd"', t.plan?.d || today())}</label></div>
    <label>المدة بالأيام<input name="days" type="number" min="1" max="3650" step="1" value="${t.days || ''}"><small id="endNote"></small></label>
    ${t.from ? '' : repFields(t)}
    <label>تفاصيل المهمة<textarea name="notes" rows="3">${esc(t.notes)}</textarea></label>
    ${isNew ? '' : `<fieldset><legend>الملاحظات المرتبطة</legend><div class="row">${notesOf(t).map(n => `<button type="button" data-a="noteOf" data-id="${n.id}">${esc(L.noteName(n))}</button>`).join('')}<button type="button" class="text" data-a="noteFor" data-id="${t.id}">ملاحظة جديدة للمهمة دي</button></div></fieldset>`}`,
  f => {
    if (!f.name.value.trim()) return false;
    let rep = readRep(f, t);
    const days = rep ? Math.min(daysOf(f), repGap(rep)) : daysOf(f), rem = f.remB?.value ? { t: f.remT.value || '09:00', b: +f.remB.value } : null;
    if (rep === false) return false;
    const base = rep ? { s: 'day', d: t.rep && f.pd.value === t.plan?.d ? t.plan.d : rep.cur } : planFrom(f);
    if (rem && !base) { toast('حدد معاد للمهمة عشان نقدر نفكرك بيها'); return false; }
    const plan = withDays(base, days), same = JSON.stringify(plan) === JSON.stringify(t.plan), parts = readParts('task', t.parts);
    let bucket = dlg.querySelector('[name=bucket]:checked').value;
    // اللي ليه معاد يبقى في «دلوقتي»، إلا لو المستخدم نقله بنفسه لـ«بعدين»
    const defer = !rep && bucket === 'later' && t.bucket === 'now' && !isNew;
    if (!defer && (plan || parts.some(p => p.date && !p.done))) bucket = 'now';
    const n = { ...t, id: t.id || uid('t'), name: f.name.value.trim(), area: f.area.value, min: Math.max(0, +f.min.value || 0), days, proj: f.proj ? f.proj.value || null : t.proj || null, sec: f.sec ? f.sec.value || null : t.sec || null, labels: [...dlg.querySelectorAll('[name=lb]:checked')].map(i => i.value), prio: +dlg.querySelector('[name=prio]:checked').value, bucket, rep, rem, notes: f.notes.value.trim(), parts, plan: defer ? null : plan, hist: same && !defer ? t.hist : t.status === 'open' ? missed(t, t.plan) : t.hist };
    if (defer) n.parts = noDates(n);
    // تعديل الأجزاء ممكن يغير حالة المهمة
    if (parts.length && n.status === 'open' && parts.every(p => p.done)) { n.status = 'done'; n.doneAt = today(); }
    else if (n.status === 'done' && parts.some(p => !p.done && !(t.parts || []).some(o => o.id === p.id))) { n.status = 'open'; n.doneAt = null; }
    // تكرار لمهمة خلصانة: اللي خلص يتسجل بتاريخه، والمرة الجاية تتفتح
    if (rep && n.status === 'done') return saveAll(L.finishRep({ ...n, status: 'open' }, n.doneAt || today()), 'اتحفظت');
    saveItem(n, 'اتحفظت');
  }, { extra: isNew ? '' : `<button type="button" class="danger" data-a="delTask" data-id="${t.id}">حذف</button>` });
  weightNote(); endNote(); repNote(); formWas = formNow();
}
// فتح ملاحظة من نموذج المهمة بيحفظ التعديلات الأول عشان متضيعش
let formWas = '';
const formNow = () => [...dlg.querySelector('form').elements].filter(i => !i.closest('.gen')).map(i => i.type === 'radio' || i.type === 'checkbox' ? i.checked : i.value).join('\n');
function leaveForm(then) { if (formNow() !== formWas) dlg.querySelector('form').requestSubmit(); else dlg.close(); if (!dlg.open) then(); }
// حقول التكرار والتذكير في نموذج المهمة
function repFields(t) {
  const r = t.rep, order = [0, 1, 2, 3, 4, 5, 6].map(i => (i + cfg.ws) % 7);
  return `<fieldset><legend>التكرار</legend><div class="two"><label>بتتكرر؟<select name="ru"><option value="">من غير تكرار</option>${opts(REP, r?.u)}</select></label><label class="rep"><span>كل كام <span id="rnU"></span></span><input name="rn" type="number" min="1" max="365" step="1" value="${r?.n || 1}"></label></div>
    <div class="pick rep" id="rwBox">${order.map(i => `<label><input type="checkbox" name="rw" value="${i}" ${r?.w?.includes(i) ? 'checked' : ''}><span>${DAYS[i]}</span></label>`).join('')}</div>
    <div class="two rep"><label>بتنتهي<select name="re">${opts({ '': 'من غير نهاية', until: 'في تاريخ', times: 'بعد عدد مرات' }, r?.times ? 'times' : r?.until ? 'until' : '')}</select></label><label id="ruBox">آخر يوم${dateField('name="rd"', r?.times ? '' : r?.until)}</label><label id="rtBox">عدد المرات<input name="rt" type="number" min="1" max="1000" step="1" value="${r?.times || ''}"></label></div><small id="repNote" class="rep"></small></fieldset>
    <fieldset><legend>التذكير</legend><div class="two"><label>فكّرني<select name="remB"><option value="">من غير تذكير</option>${opts(BEFORE, t.rem?.b)}</select></label><label id="remTB">الساعة<input name="remT" type="time" value="${t.rem?.t || '09:00'}"></label></div><div id="remState"></div></fieldset>`;
}
// null = من غير تكرار، false = في حاجة ناقصة
function readRep(f, t, quiet) {
  const no = m => { if (!quiet) toast(m); return false; };
  if (!f.ru?.value) return null;
  if (!f.pd.value) return no('حدد تاريخ أول مرة');
  const u = f.ru.value, w = [...dlg.querySelectorAll('[name=rw]:checked')].map(i => +i.value), old = t.rep;
  let r = { u, n: Math.min(365, Math.max(1, Math.round(+f.rn.value || 1))), ...(u === 'week' ? { w: w.length ? w : [L.toDate(f.pd.value).getDay()], ws: old?.ws ?? cfg.ws } : {}) };
  // لو القاعدة والمعاد زي ما هما، السلسلة تكمل من بدايتها الأصلية
  const same = old && f.pd.value === t.plan?.d && old.u === r.u && old.n === r.n && String(old.w) === String(r.w);
  r = same ? { ...r, a: old.a, cur: old.cur } : { ...r, a: f.pd.value };
  if (!same) {
    r.a = L.nextOcc(r, L.addDays(r.a, -1));
    r.cur = L.occs(r, L.addDays(r.a, -1), today()).at(-1) || r.a; // اللي قبل ما التكرار يتعمل مش محسوب إنه فات
  }
  if (f.re.value === 'until') { if (!f.rd.value) return no('حدد آخر يوم للتكرار'); if (f.rd.value < r.cur) return no('آخر يوم لازم يكون بعد أول مرة'); r.until = f.rd.value; }
  if (f.re.value === 'times') { if (!(+f.rt.value >= 1)) return no('اكتب عدد المرات'); r.times = Math.round(+f.rt.value); r.until = L.nthOcc(r, r.times); if (r.until < r.cur) return no('المهمة اتكررت أكتر من العدد ده بالفعل'); }
  return r;
}
// المدة مينفعش تعدي على المرة اللي بعدها
const repGap = r => Math.min(...L.occs({ ...r, until: null }, L.addDays(r.cur, -1), '9999', 8).map((d, i, a) => i ? L.daysBetween(a[i - 1], d) : 3650));
function repNote() {
  const f = dlg.querySelector('form')?.elements; if (!f?.ru) return;
  const u = f.ru.value, t = (dlg.dataset.task && task(dlg.dataset.task)) || {};
  for (const x of dlg.querySelectorAll('.rep')) x.hidden = !u;
  $('psBox').hidden = $('bucketBox').hidden = !!u; $('pdName').textContent = u && !t.rep ? 'أول مرة' : 'التاريخ';
  $('rwBox').hidden = u !== 'week'; $('ruBox').hidden = f.re.value !== 'until'; $('rtBox').hidden = f.re.value !== 'times';
  $('rnU').textContent = { day: 'يوم', week: 'أسبوع', month: 'شهر', year: 'سنة' }[u] || '';
  const r = readRep(f, t, true);
  $('repNote').textContent = r ? `${repText(r)}. المرات الجاية: ${L.occs(r, L.addDays(r.cur, -1), '9999', 3).map(fd).join('، ')}${r.times ? `. آخر مرة ${dmy(r.until)}` : ''}${daysOf(f) > repGap(r) ? `. المدة هتبقى ${daysN(repGap(r))} بس، لأن المرة اللي بعدها بتبدأ` : ''}` : '';
  $('remTB').hidden = !f.remB.value; $('remState').innerHTML = f.remB.value ? pushBox() : '';
}
// حالة الإشعارات على الجهاز ده
function pushBox() {
  return { on: '<small>الإشعارات شغالة على الجهاز ده.</small>', off: '<div class="row"><button type="button" data-a="pushOn">فعّل الإشعارات على الجهاز ده</button></div>',
    login: '<small class="hot">سجّل دخول الأول من الإعدادات عشان التذكير يوصلك والتطبيق مقفول.</small>', denied: '<small class="hot">الإشعارات مقفولة من إعدادات الجهاز أو المتصفح. افتحها لـ«خطوة» وجرب تاني.</small>',
    home: '<small class="hot">على الآيفون: من زرار المشاركة في Safari اختار «إضافة إلى الشاشة الرئيسية»، وافتح التطبيق من الأيقونة وفعّل الإشعارات من هناك.</small>',
    none: '<small class="hot">المتصفح ده مش بيدعم الإشعارات. التذكير هيظهر جوه التطبيق وهو مفتوح.</small>' }[N.state()];
}
const planFrom = f => f.ps.value && f.pd.value ? { s: f.ps.value, d: L.period(f.ps.value, f.pd.value, cfg.ws).start } : null;
function whenForm(t, pid) {
  const p = pid && t.parts.find(x => x.id === pid), T = today(), long = !p && t.plan?.n > 1, one = !p && t.rep;
  openDlg(`معاد «${esc(p ? p.name : t.name)}»`, `<div class="two">${p || one ? '<input type="hidden" name="ps" value="day">' : `<label>النوع<select name="ps">${opts(PS, t.plan?.s)}</select></label>`}<label>التاريخ${dateField(`name="pd" ${long ? '' : `min="${T}"`}`, long ? t.plan.d : T, true)}</label></div>${one ? '<small>هيتغير معاد المرة دي بس، والتكرار هيكمل زي ما هو.</small>' : p ? '' : `<label>المدة بالأيام<input name="days" type="number" min="1" max="3650" step="1" value="${t.days || ''}"><small id="endNote"></small></label>`}`,
    f => { if (!f.pd.value) return false; setPlan(p || one ? t : { ...t, days: daysOf(f) }, pid, planFrom(f), 'المعاد اتغير'); }, { extra: one ? '' : `<button type="button" class="danger" data-a="noDate" data-id="${t.id}" data-p="${pid || ''}">شيل المعاد</button>` });
  if (!p && !one) endNote();
}
const pushSettings = () => pushBox() + (N.state() === 'on' ? '<div class="row"><button type="button" data-a="pushTest">جرّب إشعار</button><button type="button" data-a="pushOff">وقّفها على الجهاز ده</button></div>' : '');
function settingsForm() {
  const u = S.user();
  const acc = !S.cloud ? '<p class="dim">المزامنة لسه مش متفعّلة، والبيانات محفوظة على الجهاز ده بس. خد نسخة احتياطية كل فترة.</p>'
    : u ? `<p>داخل بحساب <bdi>${esc(u.email)}</bdi></p>${S.problem() === 'expired' ? '<p class="hot">الجلسة انتهت. اخرج وادخل تاني، بياناتك محفوظة على الجهاز.</p>' : ''}<div class="row"><button type="button" data-a="sync">مزامنة دلوقتي</button><button type="button" data-a="${S.problem() === 'expired' ? 'login' : 'logout'}">${S.problem() === 'expired' ? 'سجّل دخول تاني' : 'خروج'}</button></div>`
    : '<p class="dim">سجّل دخول عشان الموبايل والكمبيوتر يشوفوا نفس البيانات.</p><div class="row"><button type="button" class="main" data-a="login">دخول أو حساب جديد</button></div>';
  openDlg('الإعدادات', `<fieldset><legend>الحساب والمزامنة</legend>${acc}</fieldset>
    <div class="two"><label>ساعات المهام المتاحة في اليوم<input name="cap" type="number" min="0.5" max="16" step="any" value="${cfg.cap / 60}"></label><label>أول الأسبوع<select name="ws">${[6, 0, 1].map(i => `<option value="${i}" ${cfg.ws === i ? 'selected' : ''}>${DAYS[i]}</option>`).join('')}</select></label></div>
    <div class="row"><button type="button" data-a="editAreas">أقسام المهام</button></div>
    <fieldset><legend>المظهر</legend><div class="row"><button type="button" data-a="quotes">الاقتباسات</button><button type="button" data-a="screens">خلفيات الشاشات</button></div></fieldset>
    <fieldset><legend>إشعارات التذكير</legend><div id="pushSet">${pushSettings()}</div><div class="row"><button type="button" data-a="brief">ملخص الصبح</button></div></fieldset>
    <fieldset><legend>نسخة احتياطية</legend><div class="row"><button type="button" data-a="export">تنزيل نسخة</button><button type="button" data-a="import">استرجاع نسخة</button></div><input id="file" type="file" accept="application/json,.json" hidden></fieldset>`,
  f => {
    save([['settings', { ...S.all().get('settings'), cap: Math.round((+f.cap.value || 3) * 60), ws: +f.ws.value }]], 'اتحفظت');
  });
}
const opts = (map, cur) => Object.entries(map).map(([k, v]) => `<option value="${k}" ${String(cur) === k ? 'selected' : ''}>${v}</option>`).join('');
function quotesForm() {
  openDlg('الاقتباسات', `<div class="qprev" id="qprev"></div><p id="qwarn" class="hot" hidden>اللونين قريبين من بعض والكلام صعب يتقري. غيّر واحد منهم.</p>
    <fieldset><legend>إظهار الشريط</legend>${radios('on', { 1: 'ظاهر', 0: 'مخفي' }, look.on ? 1 : 0)}</fieldset>
    <label>الاقتباسات (كل اقتباس في سطر)<textarea name="list" rows="8">${esc(look.list.join('\n'))}</textarea></label>
    <div class="two"><label>نوع الخط<select name="font">${opts(K.FONT_NAMES, look.font)}</select></label><label>السمك<select name="weight">${opts({ 400: 'عادي', 500: 'متوسط', 600: 'سميك', 700: 'سميك جداً' }, look.weight)}</select></label></div>
    <label>حجم الخط<input name="size" type="range" min="14" max="36" value="${look.size}"></label>
    <div class="two"><label>لون الكلام<input name="color" type="color" value="${look.color}"></label><label>لون الخلفية<input name="bg" type="color" value="${look.bg}"></label></div>
    <div class="two"><label>الحركة<select name="anim">${opts(K.ANIMS, look.anim)}</select></label><label>يتغير كل<select name="sec">${opts({ 6: '6 ثواني', 12: '12 ثانية', 30: '30 ثانية', 60: 'دقيقة', 300: '5 دقايق' }, look.sec)}</select></label></div>
    <div class="row"><button type="button" data-a="tryAnim">جرّب الحركة</button></div>`,
  () => saveLook(quoteDraft(), 'اتحفظت'));
  previewQuote();
}
const quoteDraft = () => { const f = dlg.querySelector('form').elements; return { ...look, on: dlg.querySelector('[name=on]:checked').value === '1', list: f.list.value.split('\n').map(x => x.trim()).filter(Boolean), font: f.font.value, weight: +f.weight.value, size: +f.size.value, color: f.color.value, bg: f.bg.value, anim: f.anim.value, sec: +f.sec.value }; };
const saveLook = (l, msg) => save([['look', l]], msg);
let tries = 0;
function previewQuote(move) {
  const l = quoteDraft(), p = K.quoteEl(l.list[move ? tries % l.list.length : 0] || 'اكتب اقتباس عشان يظهر هنا');
  $('qprev').replaceChildren(p); K.styleBar($('qprev'), l); $('qwarn').hidden = K.contrast(l.color, l.bg) >= 4.5;
  if (move) K.animate(p, l.anim, tries++);
}
const COLORS = { '#ffffff': 'أبيض', '#f7f1e6': 'رملي', '#e9f3ee': 'نعناعي', '#e8f0fb': 'سماوي', '#fdebef': 'وردي', '#efeafb': 'بنفسجي فاتح', '#13201c': 'أخضر ليلي', '#141a2b': 'كحلي', '#1c1a1f': 'فحمي' };
let draft, target = 'all';
function screensForm() {
  draft = { screens: { ...look.screens }, head: look.head, img }; target = 'all';
  openDlg('خلفيات الشاشات', `<fieldset><legend>أي شاشة؟</legend>${radios('scr', { all: 'كل الشاشات', routine: 'الروتين', tasks: 'المهام', notes: 'الملاحظات', plan: 'الخطة', reports: 'التقارير' }, 'all')}</fieldset>
    <fieldset><legend>لون الخلفية</legend><div class="sw" id="sw"></div></fieldset>
    <div class="two"><label>لون من اختيارك<input id="bgc" type="color"></label><label>لون الشريط العلوي<input id="hdc" type="color" value="${look.head}"></label></div>
    <fieldset><legend>صورة خلفية لكل الشاشات</legend><div class="row"><button type="button" data-a="pickImg">اختار صورة</button><button type="button" data-a="noImg" id="noImg">شيل الصورة</button></div><input id="imgf" type="file" accept="image/*" hidden></fieldset>
    <small>لو اللون يصعّب القراءة، التطبيق بيفتّحه أو بيغمّقه لوحده.</small>`,
  () => { save([['look', { ...look, screens: draft.screens, head: draft.head }], ['bgimage', draft.img ? { src: draft.img } : null]], 'الخلفيات اتحفظت'); });
  drawSw();
}
const TARGETS = () => target === 'all' ? TABS.slice(1) : [target];
function drawSw() {
  const c = draft.screens[TARGETS()[0]] || '', same = TARGETS().every(t => (draft.screens[t] || '') === c);
  $('sw').innerHTML = `<button type="button" class="auto" data-a="setBg" data-id="" aria-pressed="${same && !c}">تلقائي</button>` + Object.entries(COLORS).map(([h, n]) => `<button type="button" data-a="setBg" data-id="${h}" style="background:${h}" title="${n}" aria-label="${n}" aria-pressed="${same && c === h}"></button>`).join('');
  $('bgc').value = K.isHex(c) ? c : '#ffffff'; $('noImg').hidden = !draft.img;
  K.applyScreen({ ...look, screens: draft.screens, head: draft.head }, draft.img, target === 'all' ? ui.tab : target);
}
const setBg = c => { for (const t of TARGETS()) c ? draft.screens[t] = c : delete draft.screens[t]; drawSw(); };
dlg.addEventListener('close', () => dlg.open || K.applyScreen(look, img, ui.tab));
const authMsg = e => ({ invalid_credentials: 'الإيميل أو كلمة السر غلط', email_not_confirmed: 'أكّد الإيميل من الرسالة اللي وصلتك الأول', user_already_exists: 'الإيميل ده مسجل قبل كده. اضغط دخول', weak_password: 'كلمة السر ضعيفة. خليها 8 حروف أو أكتر', signup_disabled: 'التسجيل الجديد مقفول', over_email_send_rate_limit: 'اتبعت رسايل كتير. استنى شوية وجرب تاني' }[e.code] || (e instanceof TypeError ? 'مفيش اتصال بالنت' : 'حصلت مشكلة: ' + e.message));
function loginForm() {
  openDlg('دخول', `<label>الإيميل<input name="email" type="email" autocomplete="email" dir="ltr" required></label><label>كلمة السر<input name="password" type="password" autocomplete="current-password" dir="ltr" minlength="8"></label>
    <div class="row"><button type="button" data-a="signup">حساب جديد</button><button type="button" class="text" data-a="recover">نسيت كلمة السر</button></div><p id="authNote" role="status" class="hot"></p>`,
  f => { run(async () => { await S.signIn(f.email.value.trim(), f.password.value); dlg.close(); toast('تمام، البيانات بتتزامن'); }); return false; }, { ok: 'دخول' });
}
async function run(fn) { try { await fn(); } catch (e) { if ($('authNote')) $('authNote').textContent = authMsg(e); else toast(authMsg(e)); } }
function passwordForm() {
  openDlg('كلمة سر جديدة', '<label>كلمة السر الجديدة<input name="password" type="password" autocomplete="new-password" dir="ltr" minlength="8" required></label><p id="authNote" role="status" class="hot"></p>',
    f => { run(async () => { await S.setPassword(f.password.value); dlg.close(); toast('كلمة السر اتغيرت'); }); return false; });
}

// ---------- الأوامر ----------
function setLog(h, v, s) {
  const d = ui.day || today(), id = L.logId(d, h.id);
  save([[id, L.dayLog(h, d, Math.max(0, Math.round(v * 100) / 100), s || L.subsDone(h, logs.get(id)))]]);
}
const go = (tab, n = null) => { keepNote(); const o = ed && note(ed.id); if (o && !noteText(o) && !o.rem && !o.tasks?.length) S.put([[o.id, null]]); // صفحة اتفضّت خالص
  ui.tab = tab; ui.note = n; history.replaceState(null, '', `#${tab}${n ? '/' + n : ''}`); scrollTo(0, 0); render(); };
const A = {
  tab: b => { ui.day = ui.date = ui.rd = null; go(b.dataset.id); },
  brief: briefForm, settings: settingsForm,
  startNow: b => { const t = task(b.dataset.id); setPlan(t, '', { s: 'day', d: today() }, 'بقت من مهام النهارده'); }, close: () => dlg.close(), login: loginForm,
  open: b => { const i = b.dataset.id; ui.open.has(i) ? ui.open.delete(i) : ui.open.add(i); render(); },
  day: b => { ui.day = b.dataset.id === today() ? null : b.dataset.id; render(); },
  rweek: b => { const n = +b.dataset.id, x = n ? L.addDays(ui.day || today(), 7 * n) : today(); ui.day = x >= today() ? null : x; render(); },
  newHabit: b => habitForm(null, b.dataset.id), editHabit: b => habitForm(habit(b.dataset.id)),
  habit: b => { const h = habit(b.dataset.id); const on = L.dayFrac(h, ui.day || today(), logs) >= 1; setLog(h, on ? 0 : 1, on ? [] : (h.subs || []).map(x => x.id)); },
  hsub: b => { const h = habit(b.dataset.id), l = logs.get(L.logId(ui.day || today(), h.id)), s = L.subsDone(h, l), p = b.dataset.p; setLog(h, l?.v || 0, s.includes(p) ? s.filter(x => x !== p) : [...s, p]); },
  openHabit: b => { ui.open.add('s' + b.dataset.id); go('routine'); document.querySelector(`#s-routine [data-a=editHabit][data-id="${b.dataset.id}"]`)?.scrollIntoView({ block: 'center' }); },
  inc: b => { const h = habit(b.dataset.id); setLog(h, (logs.get(L.logId(ui.day || today(), h.id))?.v || 0) + +b.dataset.n); },
  value: b => { const h = habit(b.dataset.id); openDlg(esc(h.name), `<label>عملت كام ${esc(unitOf(h))}؟ (${fd(ui.day || today())})<input name="v" type="number" min="0" step="any" value="${logs.get(L.logId(ui.day || today(), h.id))?.v || ''}"></label>`, f => setLog(h, +f.v.value || 0)); dlg.querySelector('input').select(); },
  hpart: b => {
    const h = habit(b.dataset.id), r = L.forecast(h, logs, today()).rows.find(x => x.p.id === b.dataset.p);
    if (!r.p.done && r.frac >= 1) return toast('الجزء ده اكتمل من تسجيلك اليومي');
    saveItem({ ...h, parts: h.parts.map(p => p.id !== r.p.id ? p : p.done ? { ...p, done: false, used: 0 } : { ...p, done: true, used: r.fill }) });
  },
  startHabit: b => saveItem(L.setLater(habit(b.dataset.id), false, today()), 'بدأت من النهارده'),
  stopHabit: b => { const h = habit(b.dataset.id), y = L.addDays(today(), -1); dlg.close(); if (L.isLater(h) && !L.habitLogs(h, logs).length) return save([[h.id, null]], 'العادة اتحذفت'); saveItem({ ...h, end: y < h.start ? h.start : y }, 'العادة اتوقفت، وتاريخها محفوظ في التقارير'); },
  area: b => { ui.area = b.dataset.id; render(); }, label: b => { ui.label = ui.label === b.dataset.id ? '' : b.dataset.id; render(); },
  newArea, editAreas: areasForm, delArea: b => b.closest('.arow').remove(), addArea: () => { $('arows').insertAdjacentHTML('beforeend', areaRow('')); $('arows').lastElementChild.querySelector('input').focus(); },
  upArea: b => { const x = b.closest('.arow'); x.previousElementSibling?.before(x); b.focus(); },
  note: b => go('notes', b.dataset.id), newNote: () => startNote(), noteOf: b => leaveForm(() => go('notes', b.dataset.id)), noteFor: b => leaveForm(() => startNote([b.dataset.id])),
  noteRem: noteRemForm, noteLink: noteLinkForm, notePin: () => keepNote({ pin: !openNote().pin }), noteTask: () => noteToTask(openNote()), noteCopy: () => copyText({ name: noteText(openNote()) }),
  noRem: () => { dlg.close(); keepNote({ rem: null }); toast('التذكير اتشال'); }, noteUnlink: b => keepNote({ tasks: openNote().tasks.filter(x => x !== b.dataset.id) }),
  delNote: () => { keepNote(); const id = ui.note, was = note(id); ed = null; if (was) save([[id, null]], 'الملاحظة اتحذفت'); go('notes'); },
  editLabels: labelsForm, delLabel: b => b.closest('.lrow').remove(),
  addLabel: () => { const n = $('lrows').children.length; $('lrows').insertAdjacentHTML('beforeend', labelRow({ name: '', color: nextColor(n) })); $('lrows').lastElementChild.querySelector('.l-name').focus(); },
  newLabel: () => {
    const name = $('lnew').value.trim(); if (!name) return $('lnew').focus();
    let l = labels.find(x => x.name === name);
    if (!l) { l = { id: uid('b'), name, color: nextColor(labels.length), at: Date.now() }; saveItem(l); }
    const old = dlg.querySelector(`[name=lb][value="${l.id}"]`); if (old) old.checked = true; else $('lpick').insertAdjacentHTML('beforeend', labelPick(l, true));
    $('lnew').value = '';
  },
  proj: b => { ui.proj = b.dataset.id; ui.scope = 'proj'; ui.date = null; gx = null; go('plan'); }, allProj: () => { ui.proj = null; gx = null; render(); },
  newProj: () => projForm(), editProj: b => projForm(project(b.dataset.id)), newSec: () => secForm(), editSec: b => secForm(b.dataset.id), addActs: b => actsForm(b.dataset.id),
  pv: b => { ui.pv = b.dataset.id; gx = null; render(); }, zoom: b => { ui.zoom = b.dataset.id; gx = null; render(); },
  delProj: b => { const g = b.dataset.id; dlg.close(); ui.proj = null; save([[g, null], ...inProj(g).map(t => [t.id, { ...strip(t), proj: null, sec: null }])], 'المشروع اتحذف، وأنشطته فضلت في المهام'); },
  delSec: b => {
    const id = b.dataset.id, g = project(ui.proj), up = g.secs.find(c => c.id === id).parent || null; dlg.close();
    save([[g.id, strip({ ...g, secs: g.secs.filter(c => c.id !== id).map(c => c.parent === id ? { ...c, parent: up } : c) })], ...inProj(g.id).filter(t => t.sec === id).map(t => [t.id, { ...strip(t), sec: up }])], up ? 'القسم اتحذف، ومحتواه طلع للقسم اللي فوقه' : 'القسم اتحذف، وأنشطته بقت من غير قسم');
  },
  secMove: b => {
    const g = project(ui.proj), me = g.secs.find(c => c.id === b.dataset.id), sib = g.secs.filter(c => (c.parent || null) === (me.parent || null)), o = sib[sib.indexOf(me) + +b.dataset.n];
    if (!o) return toast(+b.dataset.n < 0 ? 'القسم ده أول واحد' : 'القسم ده آخر واحد');
    saveItem({ ...g, secs: g.secs.map(c => c === me ? o : c === o ? me : c) }, 'الترتيب اتغير');
  },
  dump: () => openDlg('فضّي دماغك', '<p class="dim">اكتب كل حاجة في سطر من غير ترتيب. هتنزل في «بعدين» وترتبها براحتك.</p><label>اللي في دماغي<textarea name="t" rows="9"></textarea></label>', f => { const n = f.t.value.split('\n').map(x => x.trim()).filter(Boolean); if (!n.length) return false; addTasks(n); }, { ok: 'أضف الكل' }),
  editTask: b => taskForm(task(b.dataset.id)), task: b => toggleTask(task(b.dataset.id)), tpart: b => togglePart(task(b.dataset.id), b.dataset.p),
  ctx: b => { const f = ctx.items[+b.dataset.n][1]; closeCtx(true); f(); },
  skip: b => skip(task(b.dataset.id)), stopRep: b => saveItem({ ...task(b.dataset.id), status: 'cancel', doneAt: today() }, 'التكرار وقف، واللي خلص منها محفوظ في التقارير'),
  pushOn: () => N.enable().then(ok => { if (ok) toast('الإشعارات اشتغلت على الجهاز ده'); }, () => toast('التفعيل ماكملش. اتأكد من النت وجرب تاني')).finally(pushDraw), pushOff: () => N.disable().then(() => toast('الإشعارات وقفت على الجهاز ده'), () => toast('محتاج نت عشان نوقفها')).finally(pushDraw),
  pushTest: () => N.test().then(() => toast('هيوصلك إشعار تجربة خلال دقيقة. ممكن تقفل التطبيق'), () => toast('الإشعار ماتبعتش. اتأكد من النت')),
  move: b => moveTask(task(b.dataset.id)), reopen: b => {
    const t = task(b.dataset.id), d = t.rep && L.occs(t.rep, t.rep.cur, today()).at(-1); // فترة التوقف مش محسوبة إنها فاتت
    saveItem({ ...t, status: 'open', doneAt: null, ...(d ? { plan: withDays({ s: 'day', d }, t.days), rep: { ...t.rep, cur: d } } : {}) }, 'رجعت للقائمة');
  },
  delTask: b => { dlg.close(); save([[b.dataset.id, null]], 'اتحذفت'); },
  goDay: () => { ui.scope = 'day'; ui.date = null; go('plan'); },
  scope: b => { ui.scope = b.dataset.id; render(); }, pstep: b => { ui.date = +b.dataset.id ? L.shift(ui.scope, ui.date || today(), +b.dataset.id, cfg.ws) : null; render(); },
  toDay: b => { ui.scope = 'day'; ui.date = b.dataset.id; render(); }, toMonth: b => { ui.scope = 'month'; ui.date = b.dataset.id; render(); },
  place: b => setPlan(task(b.dataset.id), '', { s: ui.scope, d: L.period(ui.scope, ui.date || today(), cfg.ws).start }, 'دخلت الخطة'),
  when: b => whenForm(task(b.dataset.id), b.dataset.p), noDate: b => { const t = task(b.dataset.id); dlg.close(); if (b.dataset.p) setPlan(t, b.dataset.p, null, 'المعاد اتشال'); else saveItem({ ...t, hist: missed(t, t.plan), plan: null }, 'المعاد اتشال'); },
  late: b => {
    const t = task(b.dataset.id), n = b.dataset.n;
    if (n === 'cancel') return saveItem({ ...t, status: 'cancel', doneAt: today() }, 'المهمة اتلغت');
    if (n === 'later') return setPlan(t, b.dataset.p, null, b.dataset.p ? 'معاد المهمة الفرعية اتشال' : 'اتأجلت لـ«بعدين»');
    const d = L.addDays(today(), n === 'today' ? 0 : 1);
    // النشاط اللي بياخد كذا يوم: بدايته تفضل زي ما هي ونهايته تتمد
    if (!b.dataset.p && t.plan?.n > 1) return setPlan({ ...t, days: L.daysBetween(t.plan.d, d) + 1 }, '', { s: 'day', d: t.plan.d }, n === 'today' ? 'اتمد لحد النهارده' : 'اتمد لحد بكرة');
    setPlan(t, b.dataset.p, { s: 'day', d }, n === 'today' ? 'اترحلت للنهارده' : 'اترحلت لبكرة');
  },
  rscope: b => { ui.rs = b.dataset.id; render(); }, rstep: b => { const n = +b.dataset.id, x = n ? L.shift(ui.rs, ui.rd || today(), n, cfg.ws) : today(); ui.rd = x >= today() ? null : x; render(); },
  view: b => { ui.view = b.dataset.id; render(); },
  addPart: b => addRow(b.closest('.ed')),
  delPart: b => { b.closest('.prow').remove(); weightNote(); },
  genParts: b => {
    const box = b.closest('.ed'), g = c => box.querySelector(c)?.value.trim(), n = Math.min(120, Math.max(1, +g('.gn') || 1));
    box.querySelector('.prows').insertAdjacentHTML('beforeend', [...Array(n)].map((_, i) => partRow({ name: `${g('.gname') || 'جزء'} ${i + 1}`, total: +g('.gt') || 0 }, box.dataset.kind)).join(''));
    box.querySelector('.gen').open = false; weightNote();
  },
  quotes: quotesForm, tryAnim: () => previewQuote(true), screens: screensForm, setBg: b => setBg(b.dataset.id),
  pickDate: b => { calI = b.parentElement.querySelector('.d-text'); calM = (calI.nextElementSibling.value || today()).slice(0, 8) + '01'; drawCal(); $('calp').querySelector('[aria-pressed=true],.now,.cal button:not(:disabled)')?.focus(); },
  calMove: b => { calM = L.shift('month', calM, +b.dataset.n); drawCal(); $('calp').querySelector(`[data-a=calMove][data-n="${b.dataset.n}"]`).focus(); }, calClose: closeCal,
  calPick: b => { calI.value = b.dataset.id ? dmy(b.dataset.id) : ''; typedDate(calI); endNote(); repNote(); closeCal(); },
  noImg: () => { draft.img = ''; drawSw(); },
  pickImg: () => { const i = $('imgf'); i.onchange = async () => { try { draft.img = await K.shrink(i.files[0]); drawSw(); } catch { toast('الصورة دي مش مدعومة. جرب JPG أو PNG'); } }; i.click(); },
  sync: () => S.sync(),
  logout: () => run(async () => { try { await N.disable().catch(() => {}); await S.signOut(); dlg.close(); } catch { toast('في تعديلات لسه متزامنتش. اتصل بالنت وجرب تاني'); } }),
  signup: () => { const f = dlg.querySelector('form'); if (!f.reportValidity() || f.elements.password.value.length < 8) { $('authNote').textContent = 'اكتب إيميل وكلمة سر 8 حروف أو أكتر'; return; } run(async () => { if (await S.signUp(f.elements.email.value.trim(), f.elements.password.value)) { dlg.close(); toast('الحساب اتعمل'); } else $('authNote').textContent = 'وصلتك رسالة على الإيميل. افتح اللينك اللي فيها عشان الحساب يتفعّل.'; }); },
  recover: () => { const e = dlg.querySelector('[name=email]'); if (!e.reportValidity()) return; run(async () => { await S.recover(e.value.trim()); $('authNote').textContent = 'لو الإيميل مسجل، هتوصلك رسالة لتغيير كلمة السر.'; }); },
  export: () => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'khotwa', v: 1, docs: Object.fromEntries([...S.all()].filter(([, d]) => d)) })], { type: 'application/json' }));
    a.download = `khotwa-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
  import: () => { const i = $('file'); i.onchange = async () => { try { const j = JSON.parse(await i.files[0].text()), ok = Object.entries(j.docs).filter(([k, v]) => /^((settings|look|bgimage)$|[lhtgbn]_)/.test(k) && v && typeof v === 'object'); if (j.app !== 'khotwa' || !ok.length) throw 0; dlg.close(); save(ok, `اترجع ${ok.length} عنصر`); } catch { toast('الملف ده مش نسخة من التطبيق'); } }; i.click(); },
};
// ---------- قايمة الكليك اليمين ----------
// بتفتح بالماوس، وبالضغطة المطوّلة على الموبايل، وبزرار القايمة من الكيبورد
let ctx = null;
// لو المتصفح منع النسخ الحديث، الطريقة القديمة بتشتغل من الضغطة نفسها
function oldCopy(text) {
  const a = document.createElement('textarea'); a.value = text; a.style.cssText = 'position:fixed;top:0;opacity:0'; document.body.append(a); a.select();
  const ok = document.execCommand('copy'); a.remove(); if (!ok) throw 0;
}
const copyText = x => { const text = [x.name, ...(x.parts || x.subs || []).map(p => `- ${p.name}`)].join('\n'); return Promise.resolve(navigator.clipboard?.writeText(text) ?? Promise.reject()).catch(() => oldCopy(text)).then(() => toast('النص اتنسخ'), () => toast('المتصفح منع النسخ')); };
const newIds = ps => (ps || []).map(({ doneAt, hist, auto, used, ...p }) => ({ ...p, id: uid('p'), ...('done' in p ? { done: false } : {}) }));
function copyTask(t, more = {}) {
  const { from, occ, miss, mp, ...x } = strip(t), T = today(), past = !t.rep && t.plan && L.planEnd(t.plan) < T;
  return [uid('t'), { ...x, status: 'open', doneAt: null, hist: [], ...(past ? { plan: null } : {}), parts: newIds(t.parts).map(p => p.date && p.date < T ? { ...p, date: null } : p), at: Date.now(), ...more }];
}
function copyProj(g) {
  const id = uid('g'), ids = new Map(g.secs.map(s => [s.id, uid('s')]));
  save([[id, { ...strip(g), name: `${g.name} (نسخة)`, at: Date.now(), secs: g.secs.map(s => ({ ...s, id: ids.get(s.id), parent: ids.get(s.parent) || null })) }],
    ...inProj(g.id).filter(t => t.status !== 'cancel').map((t, i) => copyTask(t, { plan: t.plan, parts: newIds(t.parts), proj: id, sec: ids.get(t.sec) || null, at: Date.now() + i }))], 'المشروع اتنسخ بأقسامه وأنشطته');
}
function toProj(t) {
  openDlg('نقل لمشروع', `<label>المشروع أو القسم<select name="to"><option value="">من غير مشروع</option>${projects.map(g => `<optgroup label="${esc(g.name)}"><option value="${g.id}|" ${t.proj === g.id && !t.sec ? 'selected' : ''}>${esc(g.name)}، من غير قسم</option>${L.wbs(g.secs).map(({ s, code }) => `<option value="${g.id}|${s.id}" ${t.proj === g.id && t.sec === s.id ? 'selected' : ''}>${code} ${esc(s.name)}</option>`).join('')}</optgroup>`).join('')}</select></label>`,
    f => { const [p, s] = f.to.value.split('|'); saveItem({ ...task(t.id), proj: p || null, sec: s || null }, p ? `اتنقلت لـ«${project(p).name}»` : 'خرجت من المشروع'); }, { ok: 'انقل' });
}
function dropPart(t, pid) {
  const parts = t.parts.filter(p => p.id !== pid), all = t.status === 'open' && parts.length && parts.every(p => p.done);
  if (all && t.rep) return finish({ ...t, parts });
  saveItem({ ...t, parts, ...(all ? { status: 'done', doneAt: today() } : {}) }, 'المهمة الفرعية اتحذفت');
}
// كل سطر: [الاسم، اللي بيحصل، نوعه]. النص لوحده عنوان، وfalse بيتشال
function menuFor(id, p, soon) {
  const T = today(), tm = L.addDays(T, 1), act = (a, o) => () => A[a]({ dataset: { id, p, ...o } });
  if (id.startsWith('g_')) { const g = project(id); return g && [['افتح', act('proj')], ['تعديل', act('editProj')], 'نسخ', ['نسخة من المشروع كله', () => copyProj(project(id))], ['نسخ النص', () => copyText(g)], '', ['حذف', act('delProj'), 'danger']]; }
  if (id.startsWith('n_')) { const n = note(id); return n && [['افتح', act('note')], [n.pin ? 'شيل التثبيت' : 'ثبّتها فوق', () => S.put([[id, strip({ ...note(id), pin: !n.pin })]])], ['نسخ النص', () => copyText({ name: noteText(n) })], ['اعملها مهمة', () => noteToTask(note(id))], '', ['حذف', () => save([[id, null]], 'الملاحظة اتحذفت'), 'danger']]; }
  if (id.startsWith('h_')) {
    const h = habit(id); if (!h) return;
    const sub = p && (h.subs || []).find(x => x.id === p), later = L.isLater(h), d = ui.day || T, due = ['home', 'routine'].includes(ui.tab) && L.isDue(h, d);
    if (sub) return [due && [L.subsDone(h, logs.get(L.logId(d, id))).includes(p) ? 'شيل علامة خلصت' : 'خلصت', act('hsub')], ['نسخ النص', () => copyText(sub)], '', ['حذف', () => saveHabit({ ...habit(id), subs: habit(id).subs.filter(x => x.id !== p) }, habit(id), 'المهمة الفرعية اتحذفت'), 'danger']];
    const idea = later && !L.habitLogs(h, logs).length;
    return [due && (h.measure === 'check' ? [L.dayFrac(h, d, logs) >= 1 ? 'شيل علامة تم' : 'تم', act('habit')] : ['سجّل الرقم', act('value')]), ['تعديل', act('editHabit')],
      'نسخ', ['نسخة تانية', () => { const x = habit(id); save([[uid('h'), { ...strip(x), name: `${x.name} (نسخة)`, start: T, end: null, off: later ? [[T, null]] : [], subs: newIds(x.subs), parts: newIds(x.parts), at: Date.now() }]], 'اتعملت نسخة'); }], ['نسخ النص', () => copyText(h)],
      ...(h.end ? [] : ['نقل', later ? ['ابدأها من النهارده', act('startHabit')] : ['لـ«بعدين»', () => saveItem(L.setLater(habit(id), true, T, logs.has(L.logId(T, id))), 'اتنقلت لـ«بعدين»، وتاريخها محفوظ')], '', [idea ? 'حذف' : 'إيقاف', act('stopHabit'), 'danger']])];
  }
  const t = task(id), sub = p && t?.parts?.find(x => x.id === p); if (!t) return;
  const at = sub ? sub.date : t.plan?.s === 'day' && t.plan.d, open = !soon && t.status === 'open' && !sub?.done, go = d => () => setPlan(task(id), p, { s: 'day', d }, d === T ? 'اتنقلت للنهارده' : 'اتنقلت لبكرة');
  const dates = open ? ['نقل', at !== T && ['للنهارده', go(T)], at !== tm && ['لبكرة', go(tm)], ['لمعاد تاني', act('when', { p: p || '' })]] : [];
  if (sub) return [t.status !== 'cancel' && [sub.done || t.status === 'done' ? 'شيل علامة خلصت' : 'خلصت', act('tpart')], ['نسخ النص', () => copyText(sub)], ...dates, '', ['حذف', () => dropPart(task(id), p), 'danger']];
  return [!soon && t.status !== 'cancel' && [t.status === 'done' ? 'شيل علامة خلصت' : 'خلصت', act('task')], t.status === 'cancel' && ['رجّعها', act('reopen')], ['تعديل', act('editTask')],
    'نسخ', ['نسخة تانية', () => save([copyTask(task(id), { name: `${t.name} (نسخة)` })], 'اتعملت نسخة')], ['نسخ النص', () => copyText(t)],
    ...dates, open && !t.rep && [t.bucket === 'now' ? 'لـ«بعدين»' : 'لـ«دلوقتي»', act('move')], open && ['لقسم تاني', () => toArea(task(id))], open && projects.length > 0 && ['لمشروع', () => toProj(task(id))],
    !soon && !t.from && ['ملاحظة جديدة عنها', () => startNote([id])],
    '', open && t.rep && ['فوّت المرة دي', act('skip')], !soon && ['حذف', act('delTask'), 'danger']];
}
function closeCtx(back) { if (!ctx) return; const c = ctx; ctx = null; c.el.remove(); if (back) c.from?.focus?.({ preventScroll: true }); }
const CTX_IDS = '[data-id^="t_"],[data-id^="h_"],[data-id^="g_"],[data-id^="n_"]';
function openCtx(target, x, y) {
  if (!target.closest?.('main') || target.closest('input,textarea,select')) return false;
  const row = target.closest('.note,.ring,.line,.item,.gr,.lead'), b = row && (row.matches(CTX_IDS) ? row : row.querySelector(CTX_IDS)), items = b && menuFor(b.dataset.id, b.dataset.p || '', !!row.querySelector('.tick.soon'))?.filter((i, n, a) => i || (i === '' && a.slice(n + 1).some(Boolean)));
  if (!items) return false;
  closeCtx();
  const el = document.createElement('div'); el.id = 'ctx'; el.setAttribute('role', 'menu');
  el.innerHTML = items.map((i, n) => typeof i === 'string' ? i ? `<small role="presentation">${i}</small>` : '<hr>' : `<button role="menuitem" tabindex="-1" data-a="ctx" data-n="${n}" class="${i[2] || ''}">${i[0]}</button>`).join('');
  document.body.append(el); ctx = { el, items, from: document.activeElement === document.body ? b : document.activeElement };
  const r = el.getBoundingClientRect(), fit = (v, size, max) => Math.max(8, Math.min(v, max - size - 8));
  el.style.left = fit(x - r.width, r.width, document.documentElement.clientWidth) + 'px'; el.style.top = fit(y, r.height, innerHeight) + 'px';
  el.querySelector('button').focus({ preventScroll: true });
  return true;
}
document.addEventListener('contextmenu', e => {
  if (e.target.closest?.('#ctx')) return e.preventDefault();
  if (e.shiftKey) return; // Shift مع الكليك اليمين بيفتح قايمة المتصفح
  const r = e.target.getBoundingClientRect?.(), key = e.clientX <= 0 && e.clientY <= 0;
  if (openCtx(e.target, key ? r.right : e.clientX, key ? r.bottom : e.clientY)) { e.preventDefault(); clearTimeout(hold); }
});
document.addEventListener('pointerdown', e => { if (ctx && !ctx.el.contains(e.target)) closeCtx(); }, true);
document.addEventListener('keydown', e => {
  if (!ctx) return;
  const bs = [...ctx.el.querySelectorAll('button')], i = bs.indexOf(document.activeElement), to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: -1 }[e.key];
  if (to !== undefined) { e.preventDefault(); bs.at(to % bs.length).focus(); }
  else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closeCtx(true); }
});
addEventListener('scroll', e => { if (ctx && !ctx.el.contains(e.target)) closeCtx(); }, true);
addEventListener('resize', () => closeCtx());
// الآيفون مبيبعتش contextmenu، فالضغطة المطوّلة بنحسبها إحنا. والضغطة اللي فتحت القايمة متتحسبش كليك
let hold, held = false, hx, hy;
document.addEventListener('touchstart', e => {
  clearTimeout(hold); held = false; if (e.touches.length > 1) return;
  const { target, clientX, clientY } = e.touches[0]; hx = clientX; hy = clientY;
  if (!ctx) hold = setTimeout(() => { held = !!ctx || openCtx(target, clientX, clientY); }, 500);
}, { passive: true });
document.addEventListener('touchmove', e => { if (Math.hypot(e.touches[0].clientX - hx, e.touches[0].clientY - hy) > 10) clearTimeout(hold); }, { passive: true });
document.addEventListener('touchend', e => { clearTimeout(hold); if (held) e.preventDefault(); held = false; }, { passive: false });
document.addEventListener('touchcancel', () => clearTimeout(hold));

const pushDraw = () => { if (ui.tab === 'home') home(); if ($('pushSet')) $('pushSet').innerHTML = $('dlgTitle').textContent === 'تذكير بالملاحظة' ? pushBox() : pushSettings(); else if (dlg.open) repNote(); };
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (b) A[b.dataset.a]?.(b);
  else if (e.target === dlg && !dlg.querySelector('input,textarea')) dlg.close();
});
const route = () => { const [t, n] = location.hash.slice(1).split('/'); if (!TABS.includes(t)) return; ui.tab = t; ui.note = t === 'notes' && n || null; return true; };
addEventListener('hashchange', () => { keepNote(); if (route()) render(); });
for (const x of ['online', 'offline']) addEventListener(x, render);
let shownDay = today();
setInterval(() => { N.tick(L.reminders(tasks, new Date(Date.now() - 3e5), notes), r => toast(`تذكير: ${r.title}، ${r.body}`)); if (shownDay !== today()) { shownDay = today(); render(); } else if (ui.tab === 'home' && !dlg.open && new Date().getMinutes() % 5 === 0) render(); }, 30000);

const back = await S.fromLink().catch(() => { toast('اللينك منتهي. اطلب واحد جديد'); return null; });
route();
render(); S.sync(); N.init().then(pushDraw);
if (back === 'recovery') passwordForm();
navigator.storage?.persist?.();
