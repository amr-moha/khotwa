// المظهر: شريط الاقتباسات وخلفيات الشاشات
export const LOOK = {
  on: true, sec: 12, anim: 'mix', font: 'IBM Plex Sans Arabic', size: 18, weight: 500, color: '#14224f', bg: '#ffc83d', head: '#14224f', screens: {},
  list: ['رحلة الألف ميل تبدأ بخطوة. (مثل)', '«أحب الأعمال إلى الله أدومها وإن قل» (حديث شريف، متفق عليه)', 'قليل دائم خير من كثير منقطع.', '﴿وَأَن لَّيْسَ لِلْإِنسَانِ إِلَّا مَا سَعَىٰ﴾ (النجم: 39)', 'من جدّ وجد، ومن زرع حصد. (مثل)', 'لا تؤجل عمل اليوم إلى الغد. (مثل)'],
};
// اللي محفوظ عنده الألوان الافتراضية القديمة ياخد الجديدة، واللي اختار ألوانه بنفسه تفضل زي ما هي
export const modern = l => ({ ...l, ...(l.bg === '#ffb08a' && l.color === '#3a1405' ? { bg: LOOK.bg, color: LOOK.color } : {}), ...(l.head === '#0b4a4f' ? { head: LOOK.head } : {}) });
export const FONTS = { 'IBM Plex Sans Arabic': '400;500;600;700', Cairo: '400;500;600;700', Tajawal: '400;500;700', 'El Messiri': '400;500;600;700', 'Reem Kufi': '400;500;600;700', Amiri: '400;700', 'Aref Ruqaa': '400;700', Lalezar: '400' };
export const FONT_NAMES = { 'IBM Plex Sans Arabic': 'بليكس (خط التطبيق)', Cairo: 'القاهرة', Tajawal: 'تجوال', 'El Messiri': 'المسيري', 'Reem Kufi': 'ريم كوفي', Amiri: 'أميري (نسخ)', 'Aref Ruqaa': 'عارف رقعة', Lalezar: 'لاله زار (عريض)' };
export const ANIMS = { mix: 'منوّعة', fade: 'ظهور هادي', up: 'من تحت لفوق', side: 'من الجنب', zoom: 'تكبير', blur: 'من الضباب', words: 'كلمة كلمة', none: 'من غير حركة' };

// ---------- التباين ----------
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const hex = c => '#' + c.map(x => Math.round(x).toString(16).padStart(2, '0')).join('');
const lum = h => { const [r, g, b] = rgb(h).map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
const mix = (a, b, t) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t));
export const isHex = s => /^#[0-9a-f]{6}$/i.test(s);
// ألوان الكلام ثابتة لكل وضع، فبنقرّب الخلفية من الأبيض أو الأسود لحد ما كل كلام عليها يتقري.
const TEXT = { light: ['#131a30', '#535e7a', '#2449d8', '#c42d1c'], dark: ['#e9edf8', '#a0abc6', '#86a0ff', '#ff8f7d'] };
export function readable(bg) {
  const mode = contrast(bg, '#ffffff') > contrast(bg, '#131a30') ? 'dark' : 'light', ok = c => TEXT[mode].every(t => contrast(c, t) >= 4.5);
  for (let i = 0; i <= 20; i++) { const c = mix(bg, mode === 'light' ? '#ffffff' : '#000000', i / 20); if (ok(c)) return { mode, bg: c }; }
  return { mode, bg: mode === 'light' ? '#ffffff' : '#0e1424' };
}
const headSafe = c => { for (let i = 0; i <= 20; i++) { const x = mix(c, '#000000', i / 20); if (contrast(x, '#ffffff') >= 6) return x; } return '#14224f'; };

export function applyScreen(look, img, tab) {
  const r = document.documentElement, c = look.screens[tab], s = isHex(c) ? readable(c) : null;
  r.style.colorScheme = s ? s.mode : '';
  s ? r.style.setProperty('--bg', s.bg) : r.style.removeProperty('--bg');
  r.style.setProperty('--deep', headSafe(isHex(look.head) ? look.head : LOOK.head));
  document.querySelector('meta[name=theme-color]').content = look.on && look.list.length ? look.bg : look.head;
  // الصورة عليها طبقة من لون الشاشة عشان الكلام يفضل واضح
  const ok = typeof img === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(img);
  document.body.classList.toggle('pic', ok);
  ok ? r.style.setProperty('--pic', `url("${img}")`) : r.style.removeProperty('--pic');
}

// ---------- الشريط ----------
const loaded = new Set();
export function loadFont(f) {
  if (!FONTS[f] || loaded.has(f)) return;
  loaded.add(f);
  const l = document.createElement('link'); l.rel = 'stylesheet';
  l.href = `https://fonts.googleapis.com/css2?family=${f.replace(/ /g, '+')}:wght@${FONTS[f]}&display=swap`; document.head.append(l);
}
const O = { opacity: 0 }, FRAMES = {
  fade: [O, {}], up: [{ ...O, transform: 'translateY(70%)' }, {}], side: [{ ...O, transform: 'translateX(-60px)' }, {}],
  zoom: [{ ...O, transform: 'scale(.7)' }, {}], blur: [{ ...O, filter: 'blur(10px)' }, {}],
};
const calm = matchMedia('(prefers-reduced-motion: reduce)');
export function styleBar(el, look) {
  loadFont(look.font);
  Object.assign(el.style, { fontFamily: `"${FONTS[look.font] ? look.font : LOOK.font}","IBM Plex Sans Arabic",Tahoma,sans-serif`, fontSize: `${Math.min(36, Math.max(14, look.size))}px`, fontWeight: look.weight, color: isHex(look.color) ? look.color : LOOK.color, background: '' });
  el.style.setProperty('--qb', isHex(look.bg) ? look.bg : LOOK.bg);
}
export function animate(el, kind, turn = 0) {
  const kinds = [...Object.keys(FRAMES), 'words'];
  if (kind === 'mix') kind = kinds[turn % kinds.length];
  if (kind === 'none' || calm.matches) return;
  if (kind === 'words') return [...el.children].forEach((w, i) => w.animate([{ opacity: 0, transform: 'translateY(40%)' }, {}], { duration: 380, delay: i * 90, easing: 'ease-out', fill: 'backwards' }));
  el.animate(FRAMES[kind], { duration: 650, easing: 'cubic-bezier(.2,.7,.2,1)' });
}
export const quoteEl = text => {
  const p = document.createElement('p');
  text.split(/\s+/).forEach((w, i) => { const s = document.createElement('span'); s.textContent = w; p.append(i ? ' ' : '', s); });
  return p;
};
let key = '', cur = 0, turn = 0, timer;
export function mountBar(el, look) {
  const k = JSON.stringify([look.on, look.sec, look.anim, look.font, look.size, look.weight, look.color, look.bg, look.list]);
  if (k === key) return;
  key = k; clearInterval(timer);
  el.hidden = !look.on || !look.list.length;
  if (el.hidden) return;
  styleBar(el, look);
  // كل الاقتباسات فوق بعض في نفس الخانة، فارتفاع الشريط ثابت والشاشة متتهزش مع كل تغيير
  el.replaceChildren(...look.list.map(quoteEl));
  cur = new Date().getDate() % look.list.length; el.children[cur].classList.add('show');
  const next = () => {
    if (look.list.length < 2) return;
    el.children[cur].classList.remove('show'); cur = (cur + 1) % look.list.length;
    el.children[cur].classList.add('show'); animate(el.children[cur], look.anim, turn++);
  };
  const start = () => { clearInterval(timer); timer = setInterval(() => { if (!document.hidden) next(); }, Math.max(4, look.sec) * 1000); };
  el.onclick = () => { next(); start(); }; start();
}
// تصغير الصورة قبل حفظها عشان متملاش مساحة المتصفح
export async function shrink(file) {
  const b = await createImageBitmap(file), k = Math.min(1, 1400 / Math.max(b.width, b.height)), c = document.createElement('canvas');
  c.width = b.width * k; c.height = b.height * k; c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', .72);
}
