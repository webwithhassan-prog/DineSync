import { SERIF, SANS, URDU, STYLES } from '../components/QrCardArt';

// Lays out printed menus in millimetres: text is measured and wrapped here, then dishes flow
// through columns and pages. MenuArt draws the result, so preview, print and downloads match.

const PT = 25.4 / 72;

export const MENU_FORMATS = {
  full: { label: 'Full menu', size: 'A4, as many pages as needed', note: 'For tables and menu folders' },
  half: { label: 'Takeaway menu', size: 'A5, 2 per A4 sheet', note: 'Cut in half to hand out' },
  board: { label: 'Wall menu', size: 'A4 landscape, one page', note: 'For a counter or wall' },
  specials: { label: 'Specials card', size: 'A6, 4 per A4 sheet', note: 'Up to 4 dishes you pick' },
};

// Pages stay white so they print well; colour goes on the heading band, headings and prices.
export const MENU_STYLES = {
  forest: { label: 'Forest green', band: '#193b32', bandInk: '#faf8f1', bandMuted: '#c3d3c6', chip: '#faf8f1', ink: '#1d2b25', head: '#193b32', muted: '#56655d', accent: '#b0653a', rule: '#cfd5c7', dots: '#8e9a91', frame: null },
  classic: { label: 'Classic white', band: null, bandInk: null, bandMuted: null, chip: null, ink: '#2a2622', head: '#193b32', muted: '#5f5951', accent: '#a55f3a', rule: '#d6ccb9', dots: '#a89a82', frame: '#c9bda6' },
  mono: { label: 'Black and white', band: null, bandInk: null, bandMuted: null, chip: null, ink: '#000000', head: '#000000', muted: '#333333', accent: '#000000', rule: '#8c8c8c', dots: '#666666', frame: null },
};

export const ORDER_LINE = 'Scan the QR code on your table to order from your phone';
export const ORDER_LINE_UR = 'اپنے فون سے آرڈر کے لیے میز پر موجود کیو آر کوڈ اسکین کریں';
const SHORT_ORDER = 'Scan the QR on your table to order';
const SHORT_ORDER_UR = 'آرڈر کے لیے میز کا کیو آر کوڈ اسکین کریں';

export const DEFAULT_MENU_SETTINGS = {
  format: 'full', style: 'forest', columns: 2, text_size: 'normal', price_prefix: 'PKR',
  title: '', subtitle: 'Menu', footer: '', footer_ur: '', specials_heading: "Today's specials",
  show_descriptions: true, show_urdu: true, show_details: true, show_order_line: true, hide_sold_out: false,
  hidden_categories: [], hidden_items: [], specials: [],
};

const SIZE = { small: 0.88, normal: 1, large: 1.15 };

// ---- Measuring and wrapping text ----

let ctx;
const widths = new Map();
export function clearMeasureCache() { widths.clear(); }

export function measure(text, size, font, weight = 500) {
  if (!text) return 0;
  const key = `${weight}|${font}|${text}`;
  let w = widths.get(key);
  if (w === undefined) {
    if (ctx === undefined) ctx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
    if (ctx) { ctx.font = `${weight} 100px ${font}`; w = ctx.measureText(text).width; } else w = text.length * 55;
    widths.set(key, w);
  }
  return w * size / 100;
}

const fitSize = (text, width, size, font, weight) => Math.min(size, size * width / Math.max(0.01, measure(text, size, font, weight)));

function breakWord(word, width, size, font, weight) {
  const parts = [];
  let part = '';
  for (const ch of word) {
    if (part && measure(part + ch, size, font, weight) > width) { parts.push(part); part = ch; } else part += ch;
  }
  if (part) parts.push(part);
  return parts;
}

export function wrap(text, width, size, font, weight, maxLines = Infinity) {
  const words = String(text || '').split(/\s+/).filter(Boolean)
    .flatMap(word => measure(word, size, font, weight) > width ? breakWord(word, width, size, font, weight) : [word]);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next, size, font, weight) > width) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last.length > 1 && measure(`${last}…`, size, font, weight) > width) last = last.slice(0, -1).trimEnd();
  kept[maxLines - 1] = `${last}…`;
  return kept;
}

export function priceText(value, prefix) {
  const n = Math.round(Number(value || 0) * 100) / 100;
  const d = Number.isInteger(n) ? 0 : 2;
  const num = n.toLocaleString('en-PK', { minimumFractionDigits: d, maximumFractionDigits: d });
  return prefix === 'none' ? num : `${prefix} ${num}`;
}

// ---- Drawing instructions ----

const txt = (x, y, text, size, font, weight, fill, anchor = 'start', spacing = 0) => ({ t: 'text', x, y, text, size, font, weight, fill, anchor, spacing });
const rct = (x, y, w, h, rx, fill, stroke = null, sw = 0) => ({ t: 'rect', x, y, w, h, rx, fill, stroke, sw });
const ln = (x1, y1, x2, y2, stroke, sw, dash = null) => ({ t: 'line', x1, y1, x2, y2, stroke, sw, dash });
const img = (href, x, y, w, h, align = 'xMidYMid') => ({ t: 'image', href, x, y, w, h, align });
const grp = (x, y, ops) => ({ t: 'g', x, y, ops });

// ---- Which dishes are printed ----

export function menuSections(items, o) {
  const order = [];
  const byCategory = new Map();
  for (const it of items) {
    if (!byCategory.has(it.category)) { byCategory.set(it.category, []); order.push(it.category); }
    if (o.hidden_categories.includes(it.category) || o.hidden_items.includes(it.id) || (o.hide_sold_out && !it.is_available)) continue;
    byCategory.get(it.category).push(it);
  }
  return order.map(name => ({ name, items: byCategory.get(name) })).filter(s => s.items.length);
}

// ---- Blocks ----

function categoryBlock(name, cw, k, st) {
  const s = 13.5 * PT * k;
  const ry = s * 1.1 + 1.3 * k;
  return {
    h: ry + 0.7 * k + 3.4 * k,
    ops: [
      txt(0, s * 0.8, name, fitSize(name, cw, s, SERIF, 600), SERIF, 600, st.head),
      rct(0, ry, 9 * k, 0.75 * k, 0.37 * k, st.accent),
      ln(10.5 * k, ry + 0.37 * k, cw, ry + 0.37 * k, st.rule, 0.25),
    ],
  };
}

function itemBlock(it, cw, k, o, st, descLines = 3, compact = false) {
  const ops = [];
  const ns = 10.5 * PT * k, us = 10 * PT * k, ds = 8.2 * PT * k, ms = 7.2 * PT * k;
  const price = priceText(it.price, o.price_prefix);
  const pw = measure(price, ns, SANS, 700);
  const names = wrap(it.name, cw - pw - 6 * k, ns, SANS, 700, 3);
  names.forEach((line, i) => ops.push(txt(0, ns * 0.8 + i * ns * 1.3, line, ns, SANS, 700, st.ink)));
  ops.push(txt(cw, ns * 0.8, price, ns, SANS, 700, st.accent, 'end'));
  // On compact menus the Urdu name shares the dish's line when there is room.
  const nameW = measure(names[0], ns, SANS, 700);
  const urW = o.show_urdu && it.name_ur ? measure(it.name_ur, us * 0.92, URDU, 600) : 0;
  const inline = compact && names.length === 1 && urW > 0 && nameW + urW + 12 * k < cw - pw;
  if (inline) ops.push(txt(nameW + 3 * k, ns * 0.8, it.name_ur, us * 0.92, URDU, 600, st.muted));
  // Dotted leader from the dish name to its price.
  const lx1 = nameW + (inline ? urW + 5 * k : 2.2 * k), lx2 = cw - pw - 2.2 * k;
  if (lx2 - lx1 > 5) ops.push(ln(lx1, ns * 0.76, lx2, ns * 0.76, st.dots, 0.42 * k, `0.01 ${1.3 * k}`));
  let y = names.length * ns * 1.3 + (inline ? 0.9 * k : 0);
  if (o.show_urdu && it.name_ur && !inline) {
    for (const line of wrap(it.name_ur, cw * 0.9, us, URDU, 600, 2)) { ops.push(txt(cw, y + us * 1.45, line, us, URDU, 600, st.muted, 'end')); y += us * 2.05; }
  }
  if (o.show_descriptions && it.description) {
    y += 0.5 * k;
    for (const line of wrap(it.description, cw - 4 * k, ds, SANS, 500, descLines)) { ops.push(txt(0, y + ds * 0.8, line, ds, SANS, 500, st.muted)); y += ds * 1.4; }
  }
  const details = o.show_details ? [it.portion, ...(it.dietary_tags || [])].filter(Boolean) : [];
  if (details.length) {
    y += 0.7 * k;
    for (const line of wrap(details.join('  ·  '), cw, ms, SANS, 700, 2)) { ops.push(txt(0, y + ms * 0.8, line, ms, SANS, 700, st.accent)); y += ms * 1.45; }
  }
  return { h: y, ops };
}

// Pours categories and dishes into columns, starting new pages as needed.
// A category heading always stays with its first dish.
function flow(sections, { k, cols, cw, colX, area, o, st, descLines = 3, compact = false }) {
  const pages = [];
  let col = 0, y = 0, box;
  const newPage = () => { box = area(pages.length); pages.push([]); col = 0; y = box.top; };
  const nextColumn = () => { col += 1; if (col >= cols) newPage(); else y = box.top; };
  const put = b => { pages[pages.length - 1].push(grp(colX(col), y, b.ops)); y += b.h; };
  newPage();
  const space = 5.5 * k, gap = 3.4 * k;
  for (const section of sections) {
    const head = categoryBlock(section.name, cw, k, st);
    section.items.forEach((it, i) => {
      const block = itemBlock(it, cw, k, o, st, descLines, compact);
      if (i === 0) {
        const lead = y > box.top ? space : 0;
        if (y > box.top && y + lead + head.h + block.h > box.bottom) nextColumn(); else y += lead;
        put(head);
      } else if (y > box.top && y + block.h > box.bottom) {
        nextColumn();
        put(categoryBlock(`${section.name} (continued)`, cw, k, st));
      }
      put(block);
      y += gap;
    });
  }
  return pages;
}

const footerOps = (o, st, W, H, M, index, count) => {
  const ops = [];
  const s = 7.4 * PT;
  const hasUr = !!o.footer_ur;
  const top = H - (hasUr ? 19 : 14);
  if (!o.footer && !hasUr && count < 2) return ops;
  ops.push(ln(M, top, W - M, top, st.rule, 0.25));
  const pageLabel = count > 1 ? `${index + 1} / ${count}` : '';
  const room = W - 2 * M - (pageLabel ? 30 : 0);
  if (o.footer) ops.push(txt(W / 2, top + 5.2, o.footer, fitSize(o.footer, room, s, SANS, 500), SANS, 500, st.muted, 'middle'));
  if (hasUr) ops.push(txt(W / 2, top + (o.footer ? 11.6 : 7), o.footer_ur, fitSize(o.footer_ur, room, s * 1.05, URDU, 600), URDU, 600, st.muted, 'middle'));
  if (pageLabel) ops.push(txt(W - M, top + 5.2, pageLabel, s, SANS, 700, st.muted, 'end'));
  return ops;
};
const footerSpace = (o, multi) => (o.footer_ur ? 23 : (o.footer || multi) ? 18 : 10);

// ---- Full menu: A4 portrait ----

function fullHeader(d, o, st, W, M) {
  const band = st.band;
  const ink = band ? st.bandInk : st.head, muted = band ? st.bandMuted : st.muted;
  const ops = [];
  let y = band ? 20 : 16;
  if (d.logo) {
    if (band && st.chip) ops.push(rct(W / 2 - 19, y - 2, 38, 17, 3, st.chip));
    ops.push(img(d.logo, W / 2 - 17, y, 34, 13));
    y += 19;
  }
  const title = o.title || d.restaurant;
  const ts = fitSize(title, W - 2 * M - 16, 30 * PT, SERIF, 600);
  ops.push(txt(W / 2, y + ts * 0.78, title, ts, SERIF, 600, ink, 'middle'));
  y += ts * 1.08 + 2;
  ops.push(rct(W / 2 - 6, y, 12, 0.8, 0.4, st.accent));
  y += 4.5;
  if (o.subtitle) {
    const ss = 9 * PT;
    ops.push(txt(W / 2, y + ss * 0.8, o.subtitle.toUpperCase(), ss, SANS, 700, muted, 'middle', 0.6));
    y += ss * 1.2 + 2.5;
  }
  if (o.show_order_line) {
    const s1 = 8.4 * PT;
    ops.push(txt(W / 2, y + s1 * 0.8, ORDER_LINE, s1, SANS, 500, muted, 'middle'));
    y += s1 * 1.3 + 1;
    if (o.show_urdu) { ops.push(txt(W / 2, y + s1 * 1.4, ORDER_LINE_UR, s1, URDU, 600, muted, 'middle')); y += s1 * 2.15; }
  }
  y += band ? 7 : 5;
  if (band) ops.unshift(rct(10, 10, W - 20, y - 10, 4, band));
  else ops.push(ln(M, y, W - M, y, st.rule, 0.3));
  return { ops, h: y };
}

function frameOps(st, W, H) {
  return st.frame ? [rct(7, 7, W - 14, H - 14, 2, 'none', st.frame, 0.35), rct(8.6, 8.6, W - 17.2, H - 17.2, 1.4, 'none', st.frame, 0.2)] : [];
}

function fullSheets(sections, d, o, st) {
  const W = 210, H = 297, M = st.frame ? 18 : 16, gap = 9;
  const k = SIZE[o.text_size] || 1;
  const cols = o.columns === 1 ? 1 : 2;
  const cw = cols === 1 ? Math.min(130, W - 2 * M) : (W - 2 * M - gap) / 2;
  const x0 = cols === 1 ? (W - cw) / 2 : M;
  const head = fullHeader(d, o, st, W, M);
  const layout = multi => flow(sections, {
    k, cols, cw, colX: c => x0 + c * (cw + gap), o, st,
    area: i => ({ top: i === 0 ? head.h + 8 : 29, bottom: H - footerSpace(o, multi) - 4 }),
  });
  let pages = layout(false);
  if (pages.length > 1) pages = layout(true);
  const title = o.title || d.restaurant;
  return pages.map((ops, i) => ({
    w: W, h: H,
    ops: [
      ...frameOps(st, W, H),
      ...(i === 0 ? head.ops : [
        txt(M, 18, title, fitSize(title, 110, 11 * PT, SERIF, 600), SERIF, 600, st.head),
        o.subtitle ? txt(W - M, 18, o.subtitle.toUpperCase(), 7.4 * PT, SANS, 700, st.muted, 'end', 0.5) : null,
        ln(M, 21.5, W - M, 21.5, st.rule, 0.3),
      ].filter(Boolean)),
      ...ops,
      ...footerOps(o, st, W, H, M, i, pages.length),
    ],
  }));
}

// ---- Wall menu (A4 landscape) and takeaway menu (A5): one compact page, text shrinks to fit ----

function compactPages(sections, d, o, st, k, { W, H, cols, M, gap, hs, descLines }) {
  const band = st.band;
  const ink = band ? st.bandInk : st.head, muted = band ? st.bandMuted : st.muted;
  const ops = [];
  const inset = band ? M - 4 : 0;
  let x = M + (band ? 4 : 0);
  const top = M + (band ? 3 : 0);
  if (d.logo) {
    if (band && st.chip) ops.push(rct(x - 1.5, top - 1.5, 31 * hs + 3, 13 * hs + 3, 2.5, st.chip));
    ops.push(img(d.logo, x, top, 31 * hs, 13 * hs, 'xMinYMid'));
    x += 31 * hs + 6;
  }
  const right = W - M - (band ? 4 : 0);
  const orderW = o.show_order_line ? Math.min(110 * hs, (right - x) * 0.48) : 0;
  const title = o.title || d.restaurant;
  const ts = fitSize(title, right - x - orderW - 8, 22 * PT * hs, SERIF, 600);
  ops.push(txt(x, top + ts * 0.82, title, ts, SERIF, 600, ink));
  if (o.subtitle) ops.push(txt(x, top + ts * 0.82 + 6.2 * hs, o.subtitle.toUpperCase(), 8 * PT * hs, SANS, 700, muted, 'start', 0.5 * hs));
  if (o.show_order_line) {
    const s1 = fitSize(SHORT_ORDER, orderW, 8.4 * PT * hs, SANS, 500);
    ops.push(txt(right, top + 4.5 * hs, SHORT_ORDER, s1, SANS, 500, muted, 'end'));
    if (o.show_urdu) ops.push(txt(right, top + 12 * hs, SHORT_ORDER_UR, fitSize(SHORT_ORDER_UR, orderW, 8.4 * PT * hs, URDU, 600), URDU, 600, muted, 'end'));
  }
  const headH = top + Math.max(15 * hs, d.logo ? 13 * hs : 0) + (band ? 4 : 3);
  if (band) ops.unshift(rct(inset, inset, W - 2 * inset, headH - inset, 3.5, band));
  else ops.push(ln(M, headH, W - M, headH, st.rule, 0.3));
  const cw = (W - 2 * M - (cols - 1) * gap) / cols;
  const footH = o.footer_ur ? 15 : o.footer ? 10 : 2;
  const pages = flow(sections, { k, cols, cw, descLines, compact: true, colX: c => M + c * (cw + gap), o, st, area: () => ({ top: headH + 6, bottom: H - M - footH + 4 }) });
  const s = 7.2 * PT * hs;
  const foot = [];
  if (o.footer) foot.push(txt(W / 2, H - M + 1 - (o.footer_ur ? 5.5 : 0), o.footer, fitSize(o.footer, W - 2 * M, s, SANS, 500), SANS, 500, st.muted, 'middle'));
  if (o.footer_ur) foot.push(txt(W / 2, H - M + 1.5, o.footer_ur, fitSize(o.footer_ur, W - 2 * M, s * 1.05, URDU, 600), URDU, 600, st.muted, 'middle'));
  return pages.map(page => ({ w: W, h: H, ops: [...frameOps(st, W, H), ...ops, ...page, ...foot] }));
}

// Tries the chosen text size first, then shrinks it until the menu fits in maxPages (down to a floor).
// If shrinking was needed, it then grows the text back to the largest size that still fits.
function fitPages(build, start, floor, maxPages = 1) {
  let k = start;
  let pages = build(k);
  while (pages.length > maxPages && k * 0.94 >= floor) { k *= 0.94; pages = build(k); }
  if (pages.length > maxPages || k === start) return { pages, k };
  let low = k, high = Math.min(start, k / 0.94), best = pages;
  for (let i = 0; i < 6; i++) {
    const mid = (low + high) / 2;
    const tried = build(mid);
    if (tried.length <= maxPages) { low = mid; best = tried; } else high = mid;
  }
  return { pages: best, k: low };
}

function boardSheets(sections, d, o, st) {
  const start = 1.3 * (SIZE[o.text_size] || 1);
  const { pages, k } = fitPages(k => compactPages(sections, d, o, st, k, { W: 297, H: 210, cols: 3, M: 13, gap: 9, hs: 1, descLines: 2 }), start, 0.72);
  return { sheets: pages, shrunk: k < start * 0.85 };
}

function halfSheets(sections, d, o, st) {
  const start = 0.95 * (SIZE[o.text_size] || 1);
  const build = k => compactPages(sections, d, o, st, k, { W: 210, H: 148.5, cols: 2, M: 11, gap: 8, hs: 0.8, descLines: 1 });
  // One side if it fits with readable text, otherwise front and back.
  let fit = fitPages(build, start, 0.8, 1);
  if (fit.pages.length > 1) fit = fitPages(build, start, 0.7, 2);
  const { pages, k } = fit;
  // Two copies of each A5 page on one A4 sheet, with a cut line between them.
  // Printed double-sided, each half gets page 1 on the front and page 2 on the back.
  const sheets = pages.map(p => ({
    w: 210, h: 297,
    ops: [grp(0, 0, p.ops), grp(0, 148.5, p.ops), ln(0, 148.5, 210, 148.5, '#c9cdc2', 0.25, '2 1.6'), txt(4, 147.2, 'Cut here', 2.2, SANS, 500, '#a9ada2')],
  }));
  return { sheets, shrunk: k < start * 0.85, pageCount: pages.length };
}

// ---- Specials card: A6, four of the same card per A4 sheet ----

function specialsCard(dishes, d, o, cs) {
  const W = 105, H = 148.5, inner = 82;
  const ops = [rct(3.5, 3.5, W - 7, H - 7, 4, cs.bg, cs.edge === 'none' ? null : cs.edge, 0.35)];
  let y = 14;
  if (d.logo) {
    if (cs.chip !== 'none') ops.push(rct(W / 2 - 15, y - 1.5, 30, 12, 2.5, cs.chip));
    ops.push(img(d.logo, W / 2 - 13, y, 26, 9));
    y += 13.5;
  }
  const name = o.title || d.restaurant;
  ops.push(txt(W / 2, y + 2.4, name.toUpperCase(), fitSize(name.toUpperCase(), inner, 7 * PT, SANS, 700), SANS, 700, cs.muted, 'middle', 0.4));
  y += 7;
  const hs = 19 * PT;
  for (const line of wrap(o.specials_heading || "Today's specials", inner, hs, SERIF, 600, 2)) { ops.push(txt(W / 2, y + hs * 0.8, line, hs, SERIF, 600, cs.ink, 'middle')); y += hs * 1.12; }
  y += 1.6;
  ops.push(rct(W / 2 - 5, y, 10, 0.7, 0.35, cs.accent));
  y += 5;
  const bottom = H - (o.show_order_line ? (o.show_urdu ? 21 : 15) : 9);
  const build = k => dishes.map(it => {
    const b = [];
    let h = 0;
    const ns = 11 * PT * k, us = 9.5 * PT * k, ds = 7.6 * PT * k, ps = 12.5 * PT * k;
    for (const line of wrap(it.name, inner, ns, SANS, 700, 2)) { b.push(txt(W / 2, h + ns * 0.8, line, ns, SANS, 700, cs.ink, 'middle')); h += ns * 1.28; }
    if (o.show_urdu && it.name_ur) { b.push(txt(W / 2, h + us * 1.4, it.name_ur, fitSize(it.name_ur, inner, us, URDU, 600), URDU, 600, cs.ink, 'middle')); h += us * 2; }
    if (o.show_descriptions && it.description) for (const line of wrap(it.description, inner, ds, SANS, 500, 2)) { b.push(txt(W / 2, h + ds * 0.85, line, ds, SANS, 500, cs.muted, 'middle')); h += ds * 1.4; }
    h += 1;
    b.push(txt(W / 2, h + ps * 0.8, priceText(it.price, o.price_prefix), ps, SERIF, 600, cs.accent, 'middle'));
    h += ps * 1.05;
    return { h, ops: b };
  });
  let k = 1, blocks = build(k);
  const total = () => blocks.reduce((sum, b) => sum + b.h, 0);
  const minGap = 5;
  while (k > 0.6 && total() + minGap * (blocks.length - 1) > bottom - y) { k *= 0.93; blocks = build(k); }
  const free = bottom - y - total();
  const gapY = blocks.length > 1 ? Math.min(12, free / (blocks.length - 1)) : 0;
  const startY = y + Math.max(0, (free - gapY * (blocks.length - 1)) / 2.4);
  let by = startY;
  blocks.forEach((b, i) => {
    if (i > 0) ops.push(ln(W / 2 - 6, by - gapY / 2, W / 2 + 6, by - gapY / 2, cs.muted, 0.25));
    ops.push(grp(0, by, b.ops));
    by += b.h + gapY;
  });
  if (o.show_order_line) {
    ops.push(txt(W / 2, H - (o.show_urdu ? 15 : 10.5), SHORT_ORDER, fitSize(SHORT_ORDER, inner, 7 * PT, SANS, 500), SANS, 500, cs.muted, 'middle'));
    if (o.show_urdu) ops.push(txt(W / 2, H - 8.6, SHORT_ORDER_UR, fitSize(SHORT_ORDER_UR, inner, 7.2 * PT, URDU, 600), URDU, 600, cs.muted, 'middle'));
  }
  return ops;
}

function specialsSheets(items, d, o) {
  const dishes = o.specials.map(id => items.find(it => it.id === id)).filter(Boolean).slice(0, 4);
  if (!dishes.length) return { sheets: [], single: null };
  const card = specialsCard(dishes, d, o, STYLES[o.style] || STYLES.forest);
  const cut = STYLES[o.style]?.cut || '#cfd4c8';
  const single = { w: 105, h: 148.5, ops: card };
  return { single, sheets: [{
    w: 210, h: 297,
    ops: [
      ln(105, 0, 105, 297, cut, 0.25, '2 1.6'), ln(0, 148.5, 210, 148.5, cut, 0.25, '2 1.6'),
      grp(0, 0, card), grp(105, 0, card), grp(0, 148.5, card), grp(105, 148.5, card),
    ],
  }] };
}

// ---- Entry point ----

export function layoutMenu(items, d, settings) {
  const o = { ...DEFAULT_MENU_SETTINGS, ...settings };
  const st = MENU_STYLES[o.style] || MENU_STYLES.forest;
  const sections = menuSections(items, o);
  const dishes = sections.reduce((n, s) => n + s.items.length, 0);
  if (o.format === 'specials') {
    const { sheets, single } = specialsSheets(items, d, o);
    return { sheets, single, dishes: Math.min(4, o.specials.length), pages: sheets.length, shrunk: false };
  }
  if (!dishes) return { sheets: [], dishes: 0, pages: 0, shrunk: false };
  if (o.format === 'board') { const r = boardSheets(sections, d, o, st); return { ...r, dishes, pages: r.sheets.length }; }
  if (o.format === 'half') { const r = halfSheets(sections, d, o, st); return { sheets: r.sheets, shrunk: r.shrunk, dishes, pages: r.pageCount }; }
  const sheets = fullSheets(sections, d, o, st);
  return { sheets, dishes, pages: sheets.length, shrunk: false };
}
