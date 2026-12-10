// Turns each scene in scenes.mjs into a 1080x1920 picture (./frames/<video>-NN.png).
// Needs a Chromium browser started with --remote-debugging-port=9333 and an internet connection for the fonts.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ad, guide, PRICES, CONTACT } from './scenes.mjs';

const HERE = import.meta.dirname;
const FRAMES = path.join(HERE, 'frames');
const CDP = process.env.DEMO_CDP || 'http://127.0.0.1:9333';
fs.mkdirSync(FRAMES, { recursive: true });
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));

const CSS = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1920px;overflow:hidden}
body{font-family:'Plus Jakarta Sans','Segoe UI',sans-serif;background:#f6f3ea;color:#16302a;position:relative}
.ur{font-family:'Noto Nastaliq Urdu','Segoe UI',sans-serif;direction:rtl;line-height:2.05}
.brand{display:flex;align-items:center;gap:16px;font-weight:800;font-size:38px;letter-spacing:-.5px}
.mark{width:58px;height:58px;border-radius:16px;background:#1b4338;display:grid;place-items:center;color:#f6f3ea;font-family:Georgia,serif;font-style:italic;font-size:30px;font-weight:400}
.screen .top{position:absolute;left:70px;right:70px;top:150px}
.screen .row{display:flex;justify-content:space-between;align-items:center}
.step{background:#1b4338;color:#f6f3ea;border-radius:999px;padding:10px 26px;font-size:28px;font-weight:700;letter-spacing:.5px}
.screen h1{font-family:Georgia,'Times New Roman',serif;font-weight:400;font-size:70px;line-height:1.08;letter-spacing:-1.5px;margin-top:38px;color:#16302a}
.screen .ur{font-size:42px;color:#4c6152;margin-top:6px}
.screen .note{font-size:30px;line-height:1.4;color:#5d6b5f;margin-top:10px;max-width:940px}
.phone{position:absolute;left:50%;transform:translateX(-50%);width:700px;border:16px solid #14261f;border-radius:74px;overflow:hidden;background:#14261f;box-shadow:0 50px 110px rgba(20,38,31,.32),0 0 0 2px #2c4a40}
.phone img{display:block;width:100%;border-radius:58px}
.blob{position:absolute;border-radius:50%;background:#e4ead7;filter:blur(2px)}
.card{background:#1b4338;color:#f6f3ea}
.card .inner{position:absolute;left:80px;right:80px;top:50%;transform:translateY(-50%);text-align:center}
.card .brand{justify-content:center;font-size:64px;color:#f6f3ea;margin-bottom:70px}
.card .mark{width:96px;height:96px;border-radius:26px;background:#f6f3ea;color:#1b4338;font-size:50px}
.card h1{font-family:Georgia,serif;font-weight:400;font-size:96px;line-height:1.08;letter-spacing:-2px}
.card h1 em{color:#c9d8a8}
.card .ur{font-size:54px;color:#d9e3c6;margin-top:24px}
.card .sub{font-size:36px;color:#b8c9ae;margin-top:46px;letter-spacing:.3px}
.ring{position:absolute;border:2px solid rgba(246,243,234,.12);border-radius:50%}
.plans{display:grid;gap:26px;margin-top:70px;text-align:left}
.plan{background:#f6f3ea;color:#16302a;border-radius:30px;padding:34px 40px;display:flex;justify-content:space-between;align-items:center}
.plan b{font-family:Georgia,serif;font-weight:400;font-size:54px;display:block}
.plan small{font-size:27px;color:#5d6b5f;display:block;margin-top:4px}
.plan .ur{font-size:26px;color:#5d6b5f;line-height:1.9;text-align:left;direction:rtl;unicode-bidi:plaintext}
.plan .price{text-align:right;font-size:26px;color:#5d6b5f;white-space:nowrap}
.plan .price strong{font-family:Georgia,serif;font-weight:400;font-size:66px;color:#1b4338;display:block;line-height:1}
.contact{margin:80px auto 0;background:#f6f3ea;color:#16302a;border-radius:36px;padding:38px 50px 42px;display:inline-block;min-width:720px}
.contact span{display:block;font-size:34px;font-weight:700;color:#1b4338;letter-spacing:.5px}
.card .contact .ur{font-style:normal;font-size:30px;margin:0 0 0 14px;color:#4c6152;display:inline}
.contact strong{display:block;font-family:Georgia,serif;font-weight:400;font-size:104px;line-height:1.1;letter-spacing:-1px;margin-top:8px;white-space:nowrap}
.contact small{display:block;font-size:36px;color:#4c6152;margin-top:10px;font-weight:600}
.fine{font-size:26px;color:#b8c9ae;margin-top:34px}
`;
const head = `<!doctype html><html><head><meta charset="utf-8"><link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Noto+Nastaliq+Urdu:wght@400;600&family=Plus+Jakarta+Sans:wght@400;600;700;800&display=block" rel="stylesheet"><style>${CSS}</style></head>`;
const brand = `<div class="brand"><span class="mark">D</span>DineSync</div>`;

function html(scene, index, total, kind) {
  if (scene.card) {
    const rings = `<div class="ring" style="width:1300px;height:1300px;left:-110px;top:-420px"></div><div class="ring" style="width:900px;height:900px;right:-380px;bottom:-260px"></div>`;
    let body;
    if (scene.card === 'pricing') {
      body = `<h1 style="font-size:84px">${esc(scene.en)}</h1><p class="ur">${esc(scene.ur)}</p><div class="plans">${PRICES.map(p => `<div class="plan"><div><b>${esc(p.plan)}</b><small>${esc(p.fit)}</small><span class="ur">${esc(p.fitUr)}</span></div><div class="price"><strong>${esc(p.price)}</strong>PKR / month</div></div>`).join('')}</div><p class="fine">Standard monthly price per restaurant</p>`;
    } else if (scene.card === 'title' && kind === 'ad') {
      body = `${brand}<h1>${esc(scene.en).replace('to cashier.', '<em>to cashier.</em>')}</h1><p class="ur">${esc(scene.ur)}</p><p class="sub">${esc(scene.sub)}</p>`;
    } else {
      const contact = scene.card === 'end' && CONTACT.number ? `<div class="contact"><span>${esc(CONTACT.label)} <i class="ur">${esc(CONTACT.labelUr)}</i></span><strong>${esc(CONTACT.number)}</strong>${CONTACT.name ? `<small>${esc(CONTACT.name)}</small>` : ''}</div>` : '';
      body = `${brand}<h1>${esc(scene.en)}</h1><p class="ur">${esc(scene.ur)}</p>${scene.sub ? `<p class="sub">${esc(scene.sub)}</p>` : ''}${contact}`;
    }
    return `${head}<body class="card">${rings}<div class="inner">${body}</div></body></html>`;
  }
  const shot = pathToFileURL(path.join(HERE, 'captures', scene.shot + '.png')).href;
  const steps = total;
  const chip = kind === 'guide' ? `<span class="step">Step ${index} of ${steps}</span>` : '';
  const phoneTop = scene.note ? 640 : 560;
  return `${head}<body class="screen"><div class="blob" style="width:900px;height:900px;right:-360px;top:420px"></div><div class="blob" style="width:520px;height:520px;left:-240px;bottom:120px;background:#ece7d6"></div>
<div class="top"><div class="row">${brand}${chip}</div><h1>${esc(scene.en)}</h1><p class="ur">${esc(scene.ur)}</p>${scene.note ? `<p class="note">${esc(scene.note)}</p>` : ''}</div>
<div class="phone" style="top:${phoneTop}px"><img src="${shot}"></div></body></html>`;
}

const target = await (await fetch(`${CDP}/json/new?about:blank`, { method: 'PUT' })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(r => { ws.onopen = r; });
let seq = 0; const waiting = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); const p = waiting.get(m.id); if (p) { waiting.delete(m.id); p(m.result || {}); } };
const send = (method, params = {}) => new Promise(res => { const id = ++seq; waiting.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
await send('Emulation.setDeviceMetricsOverride', { width: 1080, height: 1920, deviceScaleFactor: 1, mobile: false });

for (const [kind, scenes] of [['ad', ad], ['guide', guide]]) {
  const steps = scenes.filter(s => !s.card).length;
  let step = 0;
  for (let i = 0; i < scenes.length; i++) {
    if (!scenes[i].card) step++;
    const name = `${kind}-${String(i + 1).padStart(2, '0')}`;
    const file = path.join(FRAMES, name + '.html');
    fs.writeFileSync(file, html(scenes[i], step, steps, kind));
    await send('Page.navigate', { url: pathToFileURL(file).href });
    await sleep(900);
    await send('Runtime.evaluate', { expression: 'document.fonts.ready.then(()=>Promise.all([...document.images].map(i=>i.decode().catch(()=>{}))))', awaitPromise: true });
    await sleep(250);
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(FRAMES, name + '.png'), Buffer.from(data, 'base64'));
    fs.rmSync(file);
    console.log('frame', name);
  }
}
await send('Target.closeTarget', { targetId: target.id }); ws.close();
