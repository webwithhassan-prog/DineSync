import React from 'react';
import { QRCodeSVG } from 'qrcode.react';

// Printed table QR cards. Everything is drawn in millimetres on A4 pages, so the screen preview,
// the printout and every download come from the same drawing.

export const A4 = { w: 210, h: 297 };
export const SERIF = "Fraunces, Georgia, 'Times New Roman', serif";
export const SANS = "'Plus Jakarta Sans', Inter, 'Segoe UI', Arial, sans-serif";
export const URDU = "'Noto Nastaliq Urdu', 'Urdu Typesetting', 'Jameel Noori Nastaleeq', serif";

export const STYLES = {
  forest: { label: 'Forest green', bg: '#193b32', ink: '#faf8f1', muted: '#b9cbbd', accent: '#e08a55', qr: '#193b32', tile: '#ffffff', edge: 'none', chip: '#faf8f1', cut: '#cfd4c8' },
  classic: { label: 'Classic white', bg: '#faf8f1', ink: '#193b32', muted: '#53665d', accent: '#a55f3a', qr: '#193b32', tile: '#ffffff', edge: '#d9dccf', chip: 'none', cut: '#cfd4c8' },
  mono: { label: 'Black and white', bg: '#ffffff', ink: '#000000', muted: '#3a3a3a', accent: '#000000', qr: '#000000', tile: '#ffffff', edge: '#000000', chip: 'none', cut: '#9a9a9a' },
};

export const FORMATS = {
  tent: { label: 'Table tent', size: 'A4, folds in half to stand up', perPage: 1, note: 'QR on both sides' },
  card: { label: 'Table card', size: 'A6 (10.5 x 14.8 cm), 4 per page', perPage: 4, note: 'For acrylic stands' },
  sticker: { label: 'Sticker', size: '6 x 6 cm, 12 per page', perPage: 12, note: 'Round or square' },
  poster: { label: 'Poster', size: 'A4, one per page', perPage: 1, note: 'For a wall or counter' },
};

export const TEXT = {
  scan: 'Scan to order',
  scanUr: 'آرڈر کے لیے اسکین کریں',
  steps: 'Scan  ·  Choose  ·  Enjoy',
  stepsUr: 'اسکین کریں  ·  منتخب کریں  ·  لطف اٹھائیں',
};

// Shrinks a line so a long restaurant name still fits its space.
const fit = (text, width, size, perChar = 0.56) => Math.min(size, width / Math.max(1, (text || '').length * perChar));

// The small lines at the bottom: Wi-Fi, then the restaurant's own note (English, then Urdu).
const extraLines = (d, max) => [wifiLine(d) && { text: wifiLine(d) }, d.note && { text: d.note }, d.noteUr && { text: d.noteUr, urdu: true }].filter(Boolean).slice(0, max);
const wifiLine = d => d.wifiName ? `Wi-Fi: ${d.wifiName}${d.wifiPassword ? `   Password: ${d.wifiPassword}` : ''}` : '';

function Qr({ value, x, y, size, color }) {
  return <QRCodeSVG value={value || 'https://example.invalid'} x={x} y={y} size={size} level="M" marginSize={0} fgColor={color} bgColor="#ffffff" title="" />;
}

function Logo({ src, x, y, w, h, s, align = 'xMidYMid' }) {
  if (!src) return null;
  return <g>
    {s.chip !== 'none' && <rect x={x - 2} y={y - 1.5} width={w + 4} height={h + 3} rx={2.5} fill={s.chip} />}
    <image href={src} x={x} y={y} width={w} height={h} preserveAspectRatio={`${align} meet`} />
  </g>;
}

// Portrait card: 100 x 141.4 units (the A-paper ratio). Used for table cards and posters.
function Portrait({ d, s }) {
  const W = 100, H = 141.4, c = W / 2;
  const nameY = d.logo ? 25 : 17;
  const lines = extraLines(d, 2);
  return <g>
    <rect x={0} y={0} width={W} height={H} rx={4} fill={s.bg} stroke={s.edge} strokeWidth={s.edge === 'none' ? 0 : 0.35} />
    <Logo src={d.logo} x={c - 14} y={6.5} w={28} h={11} s={s} />
    <text x={c} y={nameY} textAnchor="middle" fontFamily={SERIF} fontWeight="600" fontSize={fit(d.restaurant, 84, d.logo ? 4.6 : 6)} fill={s.ink}>{d.restaurant}</text>
    <rect x={c - 5} y={nameY + 3.2} width={10} height={0.7} rx={0.35} fill={s.accent} />
    <text x={c} y={35} textAnchor="middle" fontFamily={SANS} fontWeight="700" fontSize={2.8} letterSpacing={0.9} fill={s.muted}>TABLE</text>
    <text x={c} y={49} textAnchor="middle" fontFamily={SERIF} fontWeight="600" fontSize={14} fill={s.ink}>{d.tableNumber}</text>
    {d.section && <text x={c} y={54.6} textAnchor="middle" fontFamily={SANS} fontWeight="500" fontSize={2.9} fill={s.muted}>{d.section}</text>}
    <rect x={25} y={58.5} width={50} height={50} rx={3} fill={s.tile} stroke={s.edge === 'none' ? 'none' : s.edge} strokeWidth={0.3} />
    <Qr value={d.url} x={28} y={61.5} size={44} color={s.qr} />
    <text x={c} y={116.5} textAnchor="middle" fontFamily={SANS} fontWeight="700" fontSize={5} fill={s.ink}>{TEXT.scan}</text>
    <text x={c} y={125.2} textAnchor="middle" direction="rtl" fontFamily={URDU} fontWeight="600" fontSize={3.9} fill={s.ink}>{TEXT.scanUr}</text>
    <text x={c} y={131} textAnchor="middle" fontFamily={SANS} fontWeight="500" fontSize={2.6} fill={s.muted} style={{ whiteSpace: 'pre' }}>{TEXT.steps}</text>
    {lines.map((line, i) => <text key={i} x={c} y={135.6 + i * 3.6} textAnchor="middle" direction={line.urdu ? 'rtl' : undefined} fontFamily={line.urdu ? URDU : SANS} fontWeight="500" fontSize={fit(line.text, 86, 2.6, 0.5)} fill={s.muted} style={{ whiteSpace: 'pre' }}>{line.text}</text>)}
  </g>;
}

// Landscape panel: 141.4 x 100 units. Used for both sides of the table tent.
function Landscape({ d, s }) {
  const W = 141.4, H = 100, x = 10;
  const nameY = d.logo ? 26 : 18;
  const lines = extraLines(d, 3);
  return <g>
    <rect x={0} y={0} width={W} height={H} rx={4} fill={s.bg} stroke={s.edge} strokeWidth={s.edge === 'none' ? 0 : 0.35} />
    <Logo src={d.logo} x={x} y={8} w={30} h={10} s={s} align="xMin" />
    <text x={x} y={nameY} fontFamily={SERIF} fontWeight="600" fontSize={fit(d.restaurant, 66, d.logo ? 4.8 : 6)} fill={s.ink}>{d.restaurant}</text>
    <rect x={x} y={nameY + 3.2} width={10} height={0.7} rx={0.35} fill={s.accent} />
    <text x={x} y={39} fontFamily={SANS} fontWeight="700" fontSize={2.9} letterSpacing={0.9} fill={s.muted}>TABLE</text>
    <text x={x - 0.6} y={55} fontFamily={SERIF} fontWeight="600" fontSize={16} fill={s.ink}>{d.tableNumber}</text>
    {d.section && <text x={x} y={61} fontFamily={SANS} fontWeight="500" fontSize={3} fill={s.muted}>{d.section}</text>}
    <text x={x} y={73} fontFamily={SANS} fontWeight="700" fontSize={5.4} fill={s.ink}>{TEXT.scan}</text>
    <text x={x} y={82.5} textAnchor="end" direction="rtl" fontFamily={URDU} fontWeight="600" fontSize={4.1} fill={s.ink}>{TEXT.scanUr}</text>
    <text x={x} y={89.5} fontFamily={SANS} fontWeight="500" fontSize={2.8} fill={s.muted} style={{ whiteSpace: 'pre' }}>{TEXT.steps}</text>
    <rect x={82} y={18} width={50} height={50} rx={3} fill={s.tile} stroke={s.edge === 'none' ? 'none' : s.edge} strokeWidth={0.3} />
    <Qr value={d.url} x={85} y={21} size={44} color={s.qr} />
    {lines.map((line, i) => <text key={i} x={107} y={76 + i * 4.4} textAnchor="middle" direction={line.urdu ? 'rtl' : undefined} fontFamily={line.urdu ? URDU : SANS} fontWeight="500" fontSize={fit(line.text, 54, 2.7, 0.5)} fill={s.muted} style={{ whiteSpace: 'pre' }}>{line.text}</text>)}
  </g>;
}

// Sticker: 100 x 100 units, round or square. Only what fits: table, QR and the call to scan.
function Sticker({ d, s, round }) {
  const c = 50;
  return <g>
    {round
      ? <circle cx={c} cy={c} r={49.6} fill={s.bg} stroke={s.edge} strokeWidth={s.edge === 'none' ? 0 : 0.6} />
      : <rect x={0.3} y={0.3} width={99.4} height={99.4} rx={7} fill={s.bg} stroke={s.edge} strokeWidth={s.edge === 'none' ? 0 : 0.6} />}
    <text x={c} y={18} textAnchor="middle" fontFamily={SERIF} fontWeight="600" fontSize={8} fill={s.ink}>Table {d.tableNumber}</text>
    <rect x={24} y={23} width={52} height={52} rx={3.5} fill={s.tile} />
    <Qr value={d.url} x={27} y={26} size={46} color={s.qr} />
    <text x={c} y={84} textAnchor="middle" fontFamily={SANS} fontWeight="700" fontSize={round ? 5.6 : 6} fill={s.ink}>{TEXT.scan}</text>
    <text x={c} y={round ? 92 : 93.5} textAnchor="middle" direction="rtl" fontFamily={URDU} fontWeight="600" fontSize={round ? 3.9 : 4.4} fill={s.ink}>{TEXT.scanUr}</text>
  </g>;
}

const LAYOUT = { portrait: { w: 100, h: 141.4, Art: Portrait }, landscape: { w: 141.4, h: 100, Art: Landscape }, sticker: { w: 100, h: 100, Art: Sticker } };

// One card placed in a box of w x h millimetres, optionally turned upside down (tent back).
export function PlacedCard({ kind, d, s, x, y, w, round, flip }) {
  const { w: lw, Art } = LAYOUT[kind];
  const k = w / lw;
  const turn = flip ? ` rotate(180 ${lw / 2} ${LAYOUT[kind].h / 2})` : '';
  return <g transform={`translate(${x} ${y}) scale(${k})${turn}`}><Art d={d} s={s} round={round} /></g>;
}

// Splits the cards into A4 pages: one per page for tents and posters, 4 cards or 12 stickers otherwise.
export function planPages(format, cards) {
  const pages = [];
  const chunk = (n) => { for (let i = 0; i < cards.length; i += n) pages.push(cards.slice(i, i + n)); };
  if (format === 'tent' || format === 'poster') chunk(1);
  else if (format === 'card') chunk(4);
  else chunk(12);
  return pages;
}

// Size of a single card on paper, in millimetres, for single-card downloads.
export function cardSize(format) {
  if (format === 'tent') return { kind: 'landscape', w: 187.4, h: 132.5 };
  if (format === 'card') return { kind: 'portrait', w: 97, h: 137.2 };
  if (format === 'sticker') return { kind: 'sticker', w: 60, h: 60 };
  return { kind: 'portrait', w: 190, h: 268.7 };
}

export function SheetPage({ format, cards, s, round, ...rest }) {
  const items = [];
  const guides = [];
  if (format === 'tent') {
    // Top half is upside down so both sides read the right way up once folded.
    const box = cardSize('tent');
    const x = (A4.w - box.w) / 2, pad = (A4.h / 2 - box.h) / 2;
    items.push(<PlacedCard key="back" kind="landscape" d={cards[0]} s={s} x={x} y={pad} w={box.w} flip />);
    items.push(<PlacedCard key="front" kind="landscape" d={cards[0]} s={s} x={x} y={A4.h / 2 + pad} w={box.w} />);
    guides.push(<line key="fold" x1={0} x2={A4.w} y1={A4.h / 2} y2={A4.h / 2} stroke={s.cut} strokeWidth={0.3} strokeDasharray="2 1.6" />);
    guides.push(<text key="fold-label" x={4} y={A4.h / 2 - 1.2} fontFamily={SANS} fontSize={2.2} fill={s.cut}>Fold here</text>);
  } else if (format === 'card') {
    const box = cardSize('card'), cw = A4.w / 2, ch = A4.h / 2;
    cards.forEach((d, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      items.push(<PlacedCard key={i} kind="portrait" d={d} s={s} x={col * cw + (cw - box.w) / 2} y={row * ch + (ch - box.h) / 2} w={box.w} />);
    });
    guides.push(<line key="v" x1={cw} x2={cw} y1={0} y2={A4.h} stroke={s.cut} strokeWidth={0.25} strokeDasharray="2 1.6" />);
    guides.push(<line key="h" x1={0} x2={A4.w} y1={ch} y2={ch} stroke={s.cut} strokeWidth={0.25} strokeDasharray="2 1.6" />);
  } else if (format === 'sticker') {
    const size = 60, gap = 8, x0 = (A4.w - (3 * size + 2 * gap)) / 2, y0 = (A4.h - (4 * size + 3 * gap)) / 2;
    cards.forEach((d, i) => {
      const col = i % 3, row = Math.floor(i / 3);
      items.push(<PlacedCard key={i} kind="sticker" d={d} s={s} x={x0 + col * (size + gap)} y={y0 + row * (size + gap)} w={size} round={round} />);
    });
  } else {
    const box = cardSize('poster');
    items.push(<PlacedCard key="poster" kind="portrait" d={cards[0]} s={s} x={(A4.w - box.w) / 2} y={(A4.h - box.h) / 2} w={box.w} />);
  }
  return <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${A4.w} ${A4.h}`} width={`${A4.w}mm`} height={`${A4.h}mm`} {...rest}>
    <rect width={A4.w} height={A4.h} fill="#ffffff" />
    {guides}{items}
  </svg>;
}

export function SingleCard({ format, d, s, round, ...rest }) {
  const { kind, w, h } = cardSize(format);
  return <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${w} ${h}`} width={`${w}mm`} height={`${h}mm`} {...rest}>
    <PlacedCard kind={kind} d={d} s={s} x={0} y={0} w={w} round={round} />
  </svg>;
}
