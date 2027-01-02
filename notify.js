// إشعارات التذكير: التطبيق بيبعت المواعيد الجاية للسيرفر، والسيرفر بيبعت الإشعار في وقته حتى لو التطبيق مقفول.
import * as S from './store.js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
let reg = null, sub = null;

export function state() {
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (apple && !navigator.standalone) return 'home';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'none';
  if (!S.user()) return 'login';
  if (Notification.permission === 'denied') return 'denied';
  return sub && Notification.permission === 'granted' && get('khotwa.push') === S.user().id ? 'on' : 'off';
}
export async function init() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('message', e => { if (/^(plan|home|notes\/n_\w+)$/.test(e.data)) location.hash = e.data; });
  try { reg = await navigator.serviceWorker.register('sw.js'); sub = await reg.pushManager?.getSubscription() || null; } catch {}
  // المتصفح ممكن يغيّر عنوان الإشعارات لوحده، فبنسجله تاني مع كل فتح
  if (state() === 'on') await store().catch(() => {});
}
const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function store() {
  const j = sub.toJSON();
  await S.rest('push_subs?on_conflict=user_id,endpoint', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: S.user().id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }) });
}
export async function enable() {
  if (await Notification.requestPermission() !== 'granted') return false;
  reg = await navigator.serviceWorker.ready;
  const r = await fetch(`${SUPABASE_URL}/functions/v1/remind`, { headers: { apikey: SUPABASE_KEY } });
  if (!r.ok) throw new Error('key');
  sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes((await r.json()).key) });
  await store(); set('khotwa.push', S.user().id);
  return true;
}
export async function disable() {
  if (!sub) return;
  if (S.user()) await S.rest(`push_subs?endpoint=eq.${encodeURIComponent(sub.endpoint)}`, { method: 'DELETE' });
  await sub.unsubscribe(); sub = null; set('khotwa.push', '');
}
export const test = () => S.rest('reminders?on_conflict=user_id,task,fire_at', { method: 'POST', headers: { Prefer: 'return=minimal' },
  body: JSON.stringify({ user_id: S.user().id, task: 'test', fire_at: new Date().toISOString(), title: 'خطوة', body: 'إشعار تجربة. التذكير شغال على الجهاز ده' }) });

// المواعيد بتتبعت بعد ما المزامنة تخلص بس، عشان جهاز بياناته قديمة ميمسحش تذكير جديد
let sending = false;
export async function push(list) {
  if (sending || S.status() !== 'ok') return;
  const k = `khotwa.rem.${S.user().id}`, now = JSON.stringify(list), old = get(k);
  if (now === old || (!list.length && !old)) return;
  sending = true;
  try { await S.rest('rpc/set_reminders', { method: 'POST', body: JSON.stringify({ rows: list }) }); set(k, now); } catch {} finally { sending = false; }
}
// لو الإشعارات مش متفعلة، التذكير يظهر جوه التطبيق وهو مفتوح
export function tick(list, show) {
  if (state() === 'on') return;
  const now = new Date().toISOString(), last = get('khotwa.seen') || '';
  const due = list.filter(r => r.at <= now && r.at > last);
  if (due.length) { set('khotwa.seen', due.at(-1).at); due.forEach(show); }
}
