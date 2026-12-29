// التخزين: كل حاجة بتتحفظ على الجهاز فوراً (وتشتغل من غير نت)، وبعدها تتزامن مع Supabase لو متفعّل.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const cloud = !!(SUPABASE_URL && SUPABASE_KEY);
const SESSION = 'khotwa.session';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
let storageOk = true;
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); storageOk = true; } catch { storageOk = false; } };

let session = cloud ? read(SESSION, null) : null;
let docs = new Map(), dirty = new Set(), cursor = '';
let listener = () => {}, busy = false, again = false, timer, lastError = '';

const key = (uid = session?.user?.id) => `khotwa.data.${uid || 'local'}`;
function load() {
  const s = read(key(), {});
  docs = new Map(Object.entries(s.docs || {}));
  dirty = new Set(s.dirty || []);
  cursor = s.cursor || '';
}
const persist = () => write(key(), { docs: Object.fromEntries(docs), dirty: [...dirty], cursor });

export const all = () => docs;
export const user = () => session?.user || null;
export const onChange = fn => { listener = fn; };
export const status = () => !storageOk ? 'full' : !cloud ? 'local' : !session ? 'out' : lastError ? 'error' : dirty.size || busy ? 'saving' : 'ok';

// data = null معناها حذف
export function put(changes) {
  for (const [id, data] of changes) { docs.set(id, data); dirty.add(id); }
  persist(); listener();
  clearTimeout(timer); timer = setTimeout(sync, 600);
}

// ---------- الحساب ----------
async function auth(path, body, opts = {}) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
    method: opts.method || 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json', ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.msg || j.error_description || j.message || r.statusText), { status: r.status, code: j.error_code || j.code });
  return j;
}
function saveSession(j) {
  session = { access: j.access_token, refresh: j.refresh_token, exp: Date.now() + j.expires_in * 1000, user: { id: j.user.id, email: j.user.email } };
  write(SESSION, session);
}
// أول دخول: اللي اتسجل على الجهاز قبل كده يتنقل للحساب.
function adopt(j) {
  const before = session ? null : new Map(docs);
  saveSession(j); load();
  if (before?.size) {
    for (const [id, d] of before) if (!docs.has(id)) { docs.set(id, d); dirty.add(id); }
    persist();
    try { localStorage.removeItem('khotwa.data.local'); } catch {}
  }
  listener(); sync();
}
const here = () => encodeURIComponent(location.origin + location.pathname);
export async function signIn(email, password) { adopt(await auth('token?grant_type=password', { email, password })); }
export async function signUp(email, password) {
  const j = await auth(`signup?redirect_to=${here()}`, { email, password });
  if (j.access_token) { adopt(j); return true; }
  return false; // محتاج يأكد من الإيميل
}
export const recover = email => auth(`recover?redirect_to=${here()}`, { email });
export async function setPassword(password) { await auth('user', { password }, { method: 'PUT', token: await token() }); }
export async function signOut() {
  await sync();
  if (dirty.size) throw new Error('unsynced');
  const t = session?.access, k = key();
  if (t) auth('logout?scope=local', null, { token: t }).catch(() => {});
  try { localStorage.removeItem(k); localStorage.removeItem(SESSION); } catch {}
  session = null; lastError = ''; load(); listener();
}
let refreshing;
async function token() {
  if (session.exp - Date.now() > 60000) return session.access;
  refreshing ||= auth('token?grant_type=refresh_token', { refresh_token: session.refresh })
    .then(saveSession)
    .catch(e => { if (e.status === 400 || e.status === 401) e.expired = true; throw e; })
    .finally(() => { refreshing = null; });
  await refreshing;
  return session.access;
}

// ---------- المزامنة ----------
export async function rest(path, init = {}) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init, headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json', ...init.headers },
  });
  if (!r.ok) throw Object.assign(new Error(await r.text()), { status: r.status });
  return r;
}
export async function sync() {
  if (!cloud || !session) return;
  if (busy) { again = true; return; }
  busy = true; listener();
  const uid = session.user.id;
  try {
    while (dirty.size) {
      const ids = [...dirty].slice(0, 200), sent = new Map(ids.map(id => [id, docs.get(id)]));
      await rest('items?on_conflict=user_id,id', {
        method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(ids.map(id => ({ user_id: uid, id, data: sent.get(id) ?? null }))),
      });
      // لو اتعدلت تاني أثناء الإرسال تفضل في الانتظار
      for (const id of ids) if (docs.get(id) === sent.get(id)) dirty.delete(id);
      persist();
    }
    // نرجع 10 ثواني لورا عشان مفيش تعديل متزامن من جهاز تاني يفوتنا
    const since = cursor ? new Date(Date.parse(cursor) - 10000).toISOString() : '1970-01-01T00:00:00Z';
    let changed = false;
    for (let off = 0; ; off += 1000) {
      const rows = await (await rest(`items?select=id,data,updated_at&updated_at=gte.${encodeURIComponent(since)}&order=updated_at,id&limit=1000&offset=${off}`)).json();
      for (const r of rows) {
        if (r.updated_at > cursor) cursor = r.updated_at;
        if (dirty.has(r.id) || JSON.stringify(docs.get(r.id) ?? null) === JSON.stringify(r.data)) continue;
        docs.set(r.id, r.data); changed = true;
      }
      if (rows.length < 1000) break;
    }
    lastError = ''; persist();
    if (changed) listener();
  } catch (e) {
    lastError = e.expired ? 'expired' : 'offline';
  } finally {
    busy = false; listener();
    if (again) { again = false; sync(); }
  }
}
export const problem = () => lastError;

// ---------- البداية ----------
load();
// الرجوع من لينك تأكيد الإيميل أو تغيير كلمة السر
export async function fromLink() {
  if (!cloud || !location.hash.includes('access_token=')) return null;
  const q = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', location.pathname);
  const u = await auth('user', null, { method: 'GET', token: q.get('access_token') });
  adopt({ access_token: q.get('access_token'), refresh_token: q.get('refresh_token'), expires_in: +q.get('expires_in') || 3600, user: u });
  return q.get('type');
}
addEventListener('online', sync);
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
setInterval(() => { if (!document.hidden) sync(); }, 45000);
// لو التطبيق مفتوح في تاب تاني على نفس الجهاز
addEventListener('storage', e => { if (e.key === key()) { load(); listener(); } });
