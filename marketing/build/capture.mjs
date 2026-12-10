// Captures sharp phone-sized screens of a DEMO copy of DineSync for the videos.
// Needs: the demo app on APP/API below, a Chromium browser started with --remote-debugging-port=9333,
// and DEMO_CREDENTIALS pointing at a JSON file {"password": "..."} for the demo accounts.
// Never point this at a restaurant with real data: it opens tables, places orders and settles bills.
import fs from 'node:fs';
import path from 'node:path';

const APP = process.env.DEMO_APP || 'http://localhost:5183';
const API = process.env.DEMO_API || 'http://localhost:8010';
const CDP = process.env.DEMO_CDP || 'http://127.0.0.1:9333';
const OUT = path.resolve(import.meta.dirname, 'captures');
const PASSWORD = JSON.parse(fs.readFileSync(process.env.DEMO_CREDENTIALS, 'utf8')).password;
const USERS = { ADMIN: 'ayesha', WAITER: 'bilal', KITCHEN: 'imran', DEVELOPER: 'pilot_developer' };
const TABLE = 5;
fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- demo server helpers ----------
const logins = {};
async function login(role) {
  if (!logins[role]) {
    const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Restaurant': 'main' }, body: JSON.stringify({ username: USERS[role], password: PASSWORD }) });
    if (!r.ok) throw new Error(`login ${role}: ${r.status}`);
    logins[role] = await r.json();
  }
  return logins[role];
}
async function api(method, url, role, body, headers = {}) {
  const h = { 'Content-Type': 'application/json', 'X-Restaurant': 'main', ...headers };
  if (role) h.Authorization = 'Bearer ' + (await login(role)).token;
  const r = await fetch(API + url, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${method} ${url}: ${r.status} ${JSON.stringify(data).slice(0, 200)}`);
  return data;
}

// ---------- browser helpers (Chrome DevTools Protocol, no dependencies) ----------
const target = await (await fetch(`${CDP}/json/new?about:blank`, { method: 'PUT' })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0; const waiting = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); const p = waiting.get(m.id); if (!p) return; waiting.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); };
const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; waiting.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });

async function js(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
async function goto(url, wait = 2600) { await send('Page.navigate', { url: url.startsWith('http') ? url : APP + url }); await sleep(wait); }
const FIND = `(q,last)=>{const re=new RegExp(q,'i');const all=[...document.querySelectorAll('button,a,label,[role=button],summary')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&!e.disabled});const hit=all.filter(e=>re.test(((e.innerText||'').replace(/\\s+/g,' ')+' '+(e.getAttribute('aria-label')||'')).trim()));return last?hit.at(-1):hit[0]}`;
async function click(q, { last = false, wait = 900, optional = false } = {}) {
  const p = await js(`(()=>{const el=(${FIND})(${JSON.stringify(q)},${last});if(!el)return null;el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
  if (!p) { if (optional) return false; throw new Error('Nothing to click for: ' + q); }
  await sleep(150);
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
  await sleep(wait); return true;
}
async function type(selector, value) {
  await js(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)throw new Error('No field ${selector}');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await sleep(300);
}
const scrollToText = (q, offset = 90) => js(`(()=>{const re=new RegExp(${JSON.stringify(q)},'i');const el=[...document.querySelectorAll('h1,h2,h3,h4,p,span,strong,section,div,nav')].filter(e=>e.children.length<4&&re.test(e.innerText||'')).sort((a,b)=>(a.innerText||'').length-(b.innerText||'').length)[0];if(!el)return false;window.scrollTo(0,el.getBoundingClientRect().top+window.scrollY-${offset});return true})()`).then(() => sleep(500));
const hideToasts = () => js(`document.querySelectorAll('.guest-toast,[role=status].fixed,.ds-toast').forEach(e=>e.style.display='none')`);
async function shot(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'));
  console.log('captured', name);
}
async function signIn(role) {
  const data = await login(role);
  await js(`sessionStorage.setItem('dinesync_token',${JSON.stringify(data.token)});sessionStorage.setItem('dinesync_user',${JSON.stringify(JSON.stringify(data))});`);
}

// ---------- prepare a tidy demo restaurant ----------
const start = await api('GET', '/state', 'ADMIN');
for (const order of start.active_orders || []) {
  for (const status of ['COOKING', 'READY', 'SERVED']) await api('PATCH', `/orders/${order.id}/status`, 'ADMIN', { status }).catch(() => {});
}
for (const session of start.active_sessions || []) {
  await api('POST', `/tables/${session.table_number}/checkout`, 'ADMIN', { expected_session_id: session.id, payment_method: 'CASH' }).catch(e => console.log('skip settle', e.message));
}
const opened = await api('POST', `/tables/${TABLE}/open`, 'WAITER');
const pin = opened.active_pin, sessionId = opened.session.id;
const qr = (await api('GET', `/tables/${TABLE}/qr-token`, 'ADMIN')).qr_token;
const guestUrl = `/table/${TABLE}?restaurant=main&qr=${encodeURIComponent(qr)}`;

// ---------- public pages ----------
await goto('/');
await js(`localStorage.setItem('dinesync_lang','en')`);
await shot('home');
await js(`document.getElementById('pricing')?.scrollIntoView({block:'start'})`); await sleep(600);
await shot('pricing');
await goto('/staff?restaurant=main');
await shot('signin');

// ---------- owner setup ----------
await signIn('ADMIN');
await goto('/manage?restaurant=main&section=Setup');
await scrollToText('^Restaurant$', 150); await shot('setup');
await goto('/admin?restaurant=main');
await click('Menu Catalog'); await scrollToText('Menu Catalog & Recipe Routing', 110); await shot('menu-catalog');
await click('Floor & Tables'); await scrollToText('Floor & Dining Tables Manager', 110); await shot('tables');
await goto('/manage?restaurant=main&section=Staff');
await scrollToText('The people behind the service', 40); await shot('staff');
await goto('/admin?restaurant=main');
await click('Show table QR codes', { wait: 1500 });
await type('input[placeholder*="192.168"]', '192.168.1.20:5173');
await click(`^T${TABLE}$`, { wait: 1200 });
await shot('qr');

// ---------- guest orders ----------
await goto(guestUrl);
await shot('guest-home');
await scrollToText('On the menu', 20); await shot('guest-menu');
await click('Switch to Urdu'); await js(`document.getElementById('guest-menu')?.scrollIntoView({block:'start'})`); await sleep(700);
await shot('guest-menu-urdu');
await click('Switch to English');
await click('^.*Add Mint Margarita');
await click('Extra Fresh Mint', { wait: 400 });
await shot('guest-options');
await click('Add for PKR');
await click('^.*Add Chicken Malai Boti');
await click('Add for PKR', { optional: true });
await hideToasts();
await click('Review your order', { wait: 1200 });
// With "Guests need a table code" off (the default), the QR of an open table connects in one tap.
if (await js(`!!document.querySelector('[role=dialog] input')`)) await type('[role=dialog] input', pin);
await shot('guest-code');
await click('^Connect', { wait: 1800 });
await hideToasts();
await shot('guest-cart');
await click('Send order to kitchen', { wait: 2500 });
await hideToasts();
await shot('guest-status');

// ---------- floor and kitchen ----------
await signIn('WAITER');
await goto('/waiter?restaurant=main');
await scrollToText(`^Table ${TABLE}$`, 260); await shot('floor');
await signIn('KITCHEN');
await goto('/kitchen?restaurant=main');
await shot('kitchen');
await click('Start Cooking', { wait: 1500 }); await hideToasts(); await shot('kitchen-cooking');
await click('Mark Food Ready', { wait: 1500 }); await hideToasts(); await shot('kitchen-ready');
await goto(guestUrl);
await click('Your orders & bill', { wait: 1200 });
await shot('guest-ready');

// ---------- cashier ----------
const live = await api('GET', '/state', 'ADMIN');
for (const order of live.active_orders.filter(o => o.session_id === sessionId)) await api('PATCH', `/orders/${order.id}/status`, 'WAITER', { status: 'SERVED' });
await signIn('ADMIN');
await goto('/admin?restaurant=main');
await click(`^Table ${TABLE} `, { wait: 1200 });
await scrollToText('Bill estimate', 120); await shot('cashier-bill');
await api('POST', `/tables/${TABLE}/checkout`, 'ADMIN', { expected_session_id: sessionId, payment_method: 'CASH' });
await goto('/records?restaurant=main');
await shot('receipts');
await js(`document.querySelector('.ds-text-link')?.click()`); await sleep(1500);
await shot('receipt');
await goto(guestUrl);
await scrollToText('Thank you for sharing', 120); await shot('guest-paid');
await signIn('ADMIN');
await goto('/manage?restaurant=main&section=Insights');
await scrollToText('Reporting period', 40); await shot('insights');
await goto('/manage?restaurant=main&section=Backups');
await scrollToText('backup', 120); await shot('backups');

// ---------- several restaurants ----------
await signIn('DEVELOPER');
await goto('/developer?restaurant=main');
await shot('restaurants');
await click('^Add restaurant', { wait: 1200 });
await shot('add-restaurant');

await send('Target.closeTarget', { targetId: target.id }).catch(() => {});
ws.close();
console.log('done');
