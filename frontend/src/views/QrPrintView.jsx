import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Printer, FileDown, ImageDown, FileCode2, Upload, Trash2, RefreshCw, AlertTriangle, Info, Wifi, Circle, Square } from 'lucide-react';
import api from '../services/api';
import { useDineSync } from '../context/DineSyncContext';
import { Notice } from '../components/Ui';
import PrintTabs from '../components/PrintTabs';
import { STYLES, FORMATS, SheetPage, SingleCard, planPages, cardSize } from '../components/QrCardArt';
import { downloadPdf, downloadPng, downloadSvg, printPages } from '../utils/qrExport';
import { defaultQrHost, isThisComputerOnly, isLocalNetwork, tableLink } from '../utils/qrLink';
import './qrprint.css';

const EMPTY = { logo: '', wifi_name: '', wifi_password: '', note: '', note_ur: '', style: 'forest' };
const remember = (key, fallback) => { try { return JSON.parse(localStorage.getItem(`dinesync_qrprint_${key}`)) ?? fallback; } catch { return fallback; } };
const keep = (key, value) => { try { localStorage.setItem(`dinesync_qrprint_${key}`, JSON.stringify(value)); } catch { /* optional */ } };

// Shrinks an uploaded logo so it stays small enough to save and quick to print.
async function logoDataUrl(file) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Choose a PNG, JPEG or WebP picture.');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = () => reject(new Error('That picture could not be opened.')); img.src = url; });
    const scale = Math.min(1, 600 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    let data = canvas.toDataURL('image/png');
    if (data.length > 380000) data = canvas.toDataURL('image/webp', 0.9);
    if (data.length > 380000) throw new Error('That logo is too detailed. Try a simpler or smaller picture.');
    return data;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function QrPrintView() {
  const { state, showToast } = useDineSync();
  const tables = useMemo(() => [...(state.tables || [])].sort((a, b) => a.table_number - b.table_number), [state.tables]);
  const restaurant = state.config?.restaurant_name || 'Our restaurant';

  const [format, setFormat] = useState(() => remember('format', 'tent'));
  const [round, setRound] = useState(() => remember('round', true));
  const [chosen, setChosen] = useState(null); // null means every table
  const [host, setHost] = useState(defaultQrHost);
  const [settings, setSettings] = useState(EMPTY);
  const [saved, setSaved] = useState(EMPTY);
  const [tokens, setTokens] = useState({});
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [singleTable, setSingleTable] = useState(null);
  const [replaceTable, setReplaceTable] = useState('');
  const pagesRef = useRef(null);
  const singleRef = useRef(null);

  useEffect(() => { keep('format', format); }, [format]);
  useEffect(() => { keep('round', round); }, [round]);

  useEffect(() => {
    let cancelled = false;
    api.get('/print-settings').then(({ data }) => { if (!cancelled) { setSettings({ ...EMPTY, ...data }); setSaved({ ...EMPTY, ...data }); } })
      .catch(e => { if (!cancelled) setLoadError(e.message); });
    return () => { cancelled = true; };
  }, []);

  const tableKey = tables.map(t => t.table_number).join(',');
  useEffect(() => {
    let cancelled = false;
    Promise.all(tables.map(t => api.get(`/tables/${t.table_number}/qr-token`).then(({ data }) => [t.table_number, data.qr_token])))
      .then(pairs => { if (!cancelled) setTokens(Object.fromEntries(pairs)); })
      .catch(e => { if (!cancelled) setLoadError(e.message); });
    return () => { cancelled = true; };
  }, [tableKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const selected = chosen === null ? tables : tables.filter(t => chosen.includes(t.table_number));
  const style = STYLES[settings.style] || STYLES.forest;
  const blocked = !host.trim() || isThisComputerOnly(host);
  const ready = selected.length > 0 && selected.every(t => tokens[t.table_number]) && !blocked;
  const unsaved = JSON.stringify(settings) !== JSON.stringify(saved);

  const cardData = t => ({
    restaurant, tableNumber: t.table_number, section: t.section || '', url: tableLink(host, t.table_number, tokens[t.table_number] || ''),
    logo: settings.logo, wifiName: settings.wifi_name, wifiPassword: settings.wifi_password, note: settings.note, noteUr: settings.note_ur,
  });
  const pages = planPages(format, selected.map(cardData));
  const single = tables.find(t => t.table_number === singleTable) || selected[0] || tables[0];

  const toggleTable = n => {
    const current = chosen === null ? tables.map(t => t.table_number) : chosen;
    const next = current.includes(n) ? current.filter(x => x !== n) : [...current, n];
    setChosen(next.length === tables.length ? null : next);
  };
  const set = (field, value) => setSettings(current => ({ ...current, [field]: value }));

  const run = async (label, task) => {
    setBusy(label); setError(''); setMessage('');
    try { await task(); } catch (e) { setError(e.message || 'Something went wrong. Please try again.'); } finally { setBusy(''); }
  };
  const pageNodes = () => [...pagesRef.current.querySelectorAll('svg.qp-page')];
  const fileBase = `${restaurant.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'table'}-qr`;

  const save = () => run('save', async () => {
    const { data } = await api.put('/print-settings', settings);
    setSettings({ ...EMPTY, ...data }); setSaved({ ...EMPTY, ...data });
    showToast('Card details saved.', 'success');
  });
  const uploadLogo = file => file && run('logo', async () => { set('logo', await logoDataUrl(file)); });
  const replaceQr = () => {
    const n = Number(replaceTable);
    if (!n) return;
    if (!window.confirm(`Replace the QR code for Table ${n}?\n\nCards already printed for Table ${n} will stop working. Print a new card for it right after.`)) return;
    run('replace', async () => {
      const { data } = await api.post(`/tables/${n}/qr-token/replace`);
      setTokens(current => ({ ...current, [n]: data.qr_token }));
      setChosen([n]);
      setReplaceTable('');
      setMessage(`Table ${n} has a new QR code. Its old cards no longer work. Only Table ${n} is selected now, so you can print its new card.`);
    });
  };

  return <div className="ds-page qp">
    <header className="ds-page-heading">
      <div><p className="ds-eyebrow">PRINT AND DOWNLOAD</p><h1>Table QR cards</h1><p className="ds-description">Choose a format, see exactly what will print, then print or download.</p></div>
    </header>
    <PrintTabs />

    {loadError && <Notice>{loadError}</Notice>}
    {error && <Notice>{error}</Notice>}
    {message && <Notice success>{message}</Notice>}

    <div className="qp-layout">
      <aside className="qp-controls" aria-label="Card options">
        <section className="qp-section">
          <h2>Format</h2>
          <div className="qp-choices" role="radiogroup" aria-label="Format">
            {Object.entries(FORMATS).map(([key, f]) => <button key={key} type="button" role="radio" aria-checked={format === key} aria-label={`${f.label}: ${f.size}`} className={`qp-choice ${format === key ? 'is-on' : ''}`} onClick={() => setFormat(key)}>
              <strong>{f.label}</strong><span>{f.size}</span><small>{f.note}</small>
            </button>)}
          </div>
          {format === 'sticker' && <div className="qp-segment" role="radiogroup" aria-label="Sticker shape">
            <button type="button" role="radio" aria-checked={round} className={round ? 'is-on' : ''} onClick={() => setRound(true)}><Circle size={15} />Round</button>
            <button type="button" role="radio" aria-checked={!round} className={!round ? 'is-on' : ''} onClick={() => setRound(false)}><Square size={15} />Square</button>
          </div>}
        </section>

        <section className="qp-section">
          <h2>Style</h2>
          <div className="qp-styles" role="radiogroup" aria-label="Style">
            {Object.entries(STYLES).map(([key, st]) => <button key={key} type="button" role="radio" aria-checked={settings.style === key} className={`qp-style ${settings.style === key ? 'is-on' : ''}`} onClick={() => set('style', key)}>
              <span className="qp-swatch" style={{ background: st.bg, borderColor: st.edge === 'none' ? st.bg : st.edge }}><i style={{ background: st.accent }} /></span>{st.label}
            </button>)}
          </div>
          {settings.style === 'mono' && <p className="ds-helper">Uses the least ink, and prints well on any printer.</p>}
        </section>

        <section className="qp-section">
          <div className="qp-section-head"><h2>Tables</h2><span>{selected.length} of {tables.length}</span></div>
          <div className="qp-tables">
            <button type="button" aria-pressed={chosen === null} className={`qp-chip ${chosen === null ? 'is-on' : ''}`} onClick={() => setChosen(chosen === null ? [] : null)}>All tables</button>
            {tables.map(t => { const on = chosen === null || chosen.includes(t.table_number); return <button key={t.table_number} type="button" aria-pressed={on} aria-label={`Table ${t.table_number}`} className={`qp-chip ${on ? 'is-on' : ''}`} onClick={() => toggleTable(t.table_number)}>{t.table_number}</button>; })}
          </div>
          {!tables.length && <p className="ds-helper">Add tables in Cashier &gt; Tables first.</p>}
        </section>

        <section className="qp-section">
          <div className="qp-section-head"><h2>On every card</h2>{unsaved ? <span className="qp-unsaved">Not saved</span> : <span>Saved</span>}</div>
          <div className="qp-logo">
            {settings.logo ? <img src={settings.logo} alt="Restaurant logo" /> : <span className="qp-logo-empty">No logo</span>}
            <div>
              <label className="ds-button ds-button-secondary ds-button-small qp-upload"><Upload size={15} />{settings.logo ? 'Change logo' : 'Upload logo'}
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { uploadLogo(e.target.files?.[0]); e.target.value = ''; }} /></label>
              {settings.logo && <button type="button" className="ds-button ds-button-quiet ds-button-small" onClick={() => set('logo', '')}><Trash2 size={15} />Remove</button>}
              <p className="ds-helper">PNG, JPEG or WebP. A logo with a transparent background looks best.</p>
            </div>
          </div>
          <label className="ds-label">Custom line (optional)<input className="ds-input" maxLength={120} value={settings.note} onChange={e => set('note', e.target.value)} placeholder="For example: Free refills on soft drinks" /></label>
          <label className="ds-label">Custom line in Urdu (optional)<input className="ds-input font-urdu" dir="rtl" maxLength={120} value={settings.note_ur} onChange={e => set('note_ur', e.target.value)} /></label>
          <div className="qp-two">
            <label className="ds-label"><span className="qp-label-icon"><Wifi size={14} />Wi-Fi name</span><input className="ds-input" maxLength={64} value={settings.wifi_name} onChange={e => set('wifi_name', e.target.value)} placeholder="Optional" /></label>
            <label className="ds-label">Wi-Fi password<input className="ds-input" maxLength={64} value={settings.wifi_password} onChange={e => set('wifi_password', e.target.value)} placeholder="Optional" /></label>
          </div>
          {settings.wifi_password && <p className="ds-helper">The password will be printed for every guest to see. Use your guest network, not the one your till uses.</p>}
          <button type="button" className="ds-button ds-button-full" disabled={!unsaved || busy === 'save'} onClick={save}>{busy === 'save' ? 'Saving...' : 'Save card details'}</button>
        </section>

        <section className="qp-section">
          <h2>Link address</h2>
          <label className="ds-label">Website address on the QR<input className="ds-input" value={host} onChange={e => setHost(e.target.value)} placeholder="dinesyncapp.store" spellCheck={false} /></label>
          {isThisComputerOnly(host)
            ? <p role="alert" className="qp-warn is-stop"><AlertTriangle size={16} />Phones cannot open “localhost”. Print from your live website address instead.</p>
            : isLocalNetwork(host)
            ? <p className="qp-warn"><AlertTriangle size={16} />This is a Wi-Fi address. These cards only work on your restaurant Wi-Fi, and stop working if this computer’s address changes. Print from your live website address if you have one.</p>
            : <p className="ds-helper">Guests’ phones open this address when they scan.</p>}
          <p className="qp-info"><Info size={16} />Table codes are not printed: they change with each new group of guests.</p>
        </section>

        <section className="qp-section">
          <h2>Lost or copied card?</h2>
          <p className="ds-helper">Replacing a table’s QR code stops its old cards from working.</p>
          <div className="qp-replace">
            <select className="ds-input" aria-label="Table to replace" value={replaceTable} onChange={e => setReplaceTable(e.target.value)}>
              <option value="">Choose a table</option>
              {tables.map(t => <option key={t.table_number} value={t.table_number}>Table {t.table_number}</option>)}
            </select>
            <button type="button" className="ds-button ds-button-secondary" disabled={!replaceTable || busy === 'replace'} onClick={replaceQr}><RefreshCw size={15} />Replace QR</button>
          </div>
        </section>
      </aside>

      <section className="qp-preview" aria-label="Print preview">
        <div className="qp-actions">
          <button type="button" className="ds-button" disabled={!ready || !!busy} onClick={() => run('print', () => printPages(pageNodes()))}><Printer size={17} />{busy === 'print' ? 'Preparing...' : 'Print'}</button>
          <button type="button" className="ds-button ds-button-secondary" disabled={!ready || !!busy} onClick={() => run('pdf', () => downloadPdf(pageNodes(), `${fileBase}-${format}.pdf`, (i, n) => setBusy(`pdf ${i}/${n}`)))}><FileDown size={17} />{busy.startsWith('pdf') ? `Making PDF ${busy.slice(4)}` : 'Download PDF'}</button>
          <span className="qp-summary">{pages.length} {pages.length === 1 ? 'page' : 'pages'} · {selected.length} {selected.length === 1 ? 'table' : 'tables'}</span>
        </div>
        {unsaved && <p className="qp-info"><Info size={16} />The preview shows your changes. Save card details to keep them for next time.</p>}

        <div className="qp-single">
          <label className="ds-label">One card as a picture
            <select className="ds-input" value={single?.table_number || ''} onChange={e => setSingleTable(Number(e.target.value))}>
              {tables.map(t => <option key={t.table_number} value={t.table_number}>Table {t.table_number}</option>)}
            </select>
          </label>
          <button type="button" className="ds-button ds-button-secondary ds-button-small" disabled={!single || !tokens[single?.table_number] || blocked || !!busy} onClick={() => run('png', () => { const { w, h } = cardSize(format); return downloadPng(singleRef.current.querySelector('svg'), w, h, `${fileBase}-table-${single.table_number}.png`); })}><ImageDown size={15} />PNG</button>
          <button type="button" className="ds-button ds-button-secondary ds-button-small" disabled={!single || !tokens[single?.table_number] || blocked || !!busy} onClick={() => run('svg', () => downloadSvg(singleRef.current.querySelector('svg'), `${fileBase}-table-${single.table_number}.svg`))}><FileCode2 size={15} />SVG</button>
          <span className="ds-helper">PNG for WhatsApp or Canva, SVG for a print shop.</span>
        </div>

        <div ref={singleRef} className="qp-hidden" aria-hidden="true">{single && <SingleCard format={format} d={cardData(single)} s={style} round={round} />}</div>

        {!selected.length
          ? <div className="ds-empty"><h2>No tables selected</h2><p>Choose at least one table to see its card.</p></div>
          : <div ref={pagesRef} className="qp-pages">
            {pages.map((cards, i) => <figure key={i} className="qp-page-wrap">
              <SheetPage className="qp-page" format={format} cards={cards} s={style} round={round} role="img" aria-label={`Page ${i + 1}: ${cards.map(c => `Table ${c.tableNumber}`).join(', ')}`} />
              <figcaption>Page {i + 1} of {pages.length}</figcaption>
            </figure>)}
          </div>}
      </section>
    </div>
  </div>;
}
