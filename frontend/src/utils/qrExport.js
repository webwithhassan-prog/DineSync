// Turns the card drawings into files: SVG, PNG and a multi-page A4 PDF, plus a print window.
// No extra library: the PDF holds one lossless picture per page.

const FONT_FAMILIES = [
  ['Fraunces', 'Fraunces:wght@600'],
  ['Plus Jakarta Sans', 'Plus+Jakarta+Sans:wght@500;700'],
  ['Noto Nastaliq Urdu', 'Noto+Nastaliq+Urdu:wght@600'],
];
const fontCache = new Map();

const toDataUrl = blob => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = reject;
  reader.readAsDataURL(blob);
});

// Pictures drawn from an SVG cannot load web fonts, so the few letters used are fetched once and embedded.
// If the fonts cannot be fetched (no internet), the files still work with the computer's own fonts.
export async function embeddedFontCss(text) {
  const letters = [...new Set(text.replace(/\s/g, ''))].sort().join('') + ' ';
  if (fontCache.has(letters)) return fontCache.get(letters);
  const blocks = await Promise.all(FONT_FAMILIES.map(async ([, family]) => {
    try {
      const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family}&text=${encodeURIComponent(letters)}&display=block`)).text();
      const urls = [...new Set([...css.matchAll(/url\((https:[^)]+)\)/g)].map(m => m[1]))];
      let out = css;
      for (const url of urls) out = out.split(url).join(await toDataUrl(await (await fetch(url)).blob()));
      return out;
    } catch {
      return '';
    }
  }));
  const css = blocks.join('\n');
  fontCache.set(letters, css);
  return css;
}

export async function svgMarkup(svgElement) {
  const copy = svgElement.cloneNode(true);
  copy.removeAttribute('class');
  copy.removeAttribute('style');
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const css = await embeddedFontCss(svgElement.textContent || '');
  if (css) {
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = css;
    copy.insertBefore(style, copy.firstChild);
  }
  return new XMLSerializer().serializeToString(copy);
}

const mmToPx = (mm, dpi) => Math.round(mm / 25.4 * dpi);

async function drawToCanvas(markup, widthMm, heightMm, dpi) {
  const canvas = document.createElement('canvas');
  canvas.width = mmToPx(widthMm, dpi);
  canvas.height = mmToPx(heightMm, dpi);
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.decoding = 'sync';
    await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = () => reject(new Error('The card picture could not be drawn.')); img.src = url; });
    if (img.decode) await img.decode().catch(() => {});
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function downloadSvg(svgElement, name) {
  downloadBlob(new Blob([await svgMarkup(svgElement)], { type: 'image/svg+xml' }), name);
}

export async function downloadPng(svgElement, widthMm, heightMm, name, dpi = 300) {
  const canvas = await drawToCanvas(await svgMarkup(svgElement), widthMm, heightMm, dpi);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  downloadBlob(blob, name);
}

async function deflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function pageImage(canvas) {
  const { width, height } = canvas;
  if (typeof CompressionStream === 'function') {
    const rgba = canvas.getContext('2d').getImageData(0, 0, width, height).data;
    const rgb = new Uint8Array(width * height * 3);
    for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) { rgb[j] = rgba[i]; rgb[j + 1] = rgba[i + 1]; rgb[j + 2] = rgba[i + 2]; }
    return { width, height, filter: 'FlateDecode', data: await deflate(rgb) };
  }
  // Older browsers: a high-quality JPEG instead.
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.95));
  return { width, height, filter: 'DCTDecode', data: new Uint8Array(await blob.arrayBuffer()) };
}

// Page size in millimetres, read from the drawing itself (A4 portrait or landscape).
const pageSize = svg => { const [, , w, h] = (svg.getAttribute('viewBox') || '0 0 210 297').split(/\s+/).map(Number); return { w, h }; };
const mmToPt = mm => Math.round(mm / 25.4 * 72 * 100) / 100;

// A minimal PDF: one page per picture.
function buildPdf(images) {
  const enc = new TextEncoder();
  const parts = [];
  const offsets = [];
  let length = 0;
  const push = chunk => { const bytes = typeof chunk === 'string' ? enc.encode(chunk) : chunk; parts.push(bytes); length += bytes.length; };
  const object = (id, body) => { offsets[id] = length; push(`${id} 0 obj\n`); body(); push('\nendobj\n'); };
  const pageIds = images.map((_, i) => 3 + i * 3);
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  object(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
  object(2, () => push(`<< /Type /Pages /Count ${images.length} /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] >>`));
  images.forEach((img, i) => {
    const page = pageIds[i], content = page + 1, picture = page + 2;
    const pageW = mmToPt(img.mm.w), pageH = mmToPt(img.mm.h);
    object(page, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im${i} ${picture} 0 R >> >> /Contents ${content} 0 R >>`));
    const draw = `q ${pageW} 0 0 ${pageH} 0 0 cm /Im${i} Do Q`;
    object(content, () => push(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
    object(picture, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /${img.filter} /Length ${img.data.length} >>\nstream\n`);
      push(img.data);
      push('\nendstream');
    });
  });
  const count = 3 + images.length * 3;
  const xref = length;
  push(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let id = 1; id < count; id++) push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}

export async function downloadPdf(pageElements, name, onProgress = () => {}, dpi = 240) {
  const images = [];
  for (let i = 0; i < pageElements.length; i++) {
    onProgress(i + 1, pageElements.length);
    const mm = pageSize(pageElements[i]);
    const canvas = await drawToCanvas(await svgMarkup(pageElements[i]), mm.w, mm.h, dpi);
    images.push({ ...(await pageImage(canvas)), mm });
  }
  downloadBlob(buildPdf(images), name);
}

// Prints the pages at their real size through a hidden frame, so the app itself is not printed.
export async function printPages(pageElements, title = 'Table QR cards') {
  const markup = await Promise.all(pageElements.map(svgMarkup));
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const { w, h } = pageSize(pageElements[0]);
  doc.open();
  doc.write(`<!doctype html><html><head><title>${title}</title><style>@page{size:${w}mm ${h}mm;margin:0}html,body{margin:0;padding:0}.page{width:${w}mm;height:${h}mm;page-break-after:always;break-after:page;overflow:hidden}.page:last-child{page-break-after:auto;break-after:auto}.page svg{display:block;width:${w}mm;height:${h}mm}</style></head><body>${markup.map(m => `<div class="page">${m}</div>`).join('')}</body></html>`);
  doc.close();
  await doc.fonts?.ready;
  await new Promise(resolve => setTimeout(resolve, 300));
  frame.contentWindow.focus();
  frame.contentWindow.print();
  setTimeout(() => frame.remove(), 60000);
}
