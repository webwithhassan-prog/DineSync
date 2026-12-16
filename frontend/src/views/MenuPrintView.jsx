import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Printer, FileDown, ImageDown, Info, AlertTriangle, RotateCcw, ChevronDown } from 'lucide-react';
import api from '../services/api';
import { useDineSync } from '../context/DineSyncContext';
import { Notice } from '../components/Ui';
import { MenuSheet } from '../components/MenuArt';
import PrintTabs from '../components/PrintTabs';
import { MENU_FORMATS, MENU_STYLES, DEFAULT_MENU_SETTINGS, layoutMenu, clearMeasureCache, priceText } from '../utils/menuLayout';
import { downloadPdf, downloadPng, printPages } from '../utils/qrExport';
import './qrprint.css';

const FONTS = ['600 20px Fraunces', '500 20px "Plus Jakarta Sans"', '700 20px "Plus Jakarta Sans"', '600 20px "Noto Nastaliq Urdu"'];
const SHOW = [
  ['show_descriptions', 'Dish descriptions'],
  ['show_urdu', 'Urdu names'],
  ['show_details', 'Portions and labels (like Spicy or Vegetarian)'],
  ['show_order_line', '“Scan the QR on your table to order” line'],
  ['hide_sold_out', 'Leave out dishes that are switched off'],
];

export default function MenuPrintView() {
  const { state, showToast } = useDineSync();
  const items = useMemo(() => state.menu_items || [], [state.menu_items]);
  const restaurant = state.config?.restaurant_name || 'Our restaurant';
  const [settings, setSettings] = useState(DEFAULT_MENU_SETTINGS);
  const [saved, setSaved] = useState(DEFAULT_MENU_SETTINGS);
  const [logo, setLogo] = useState('');
  const [fontsReady, setFontsReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [pngPage, setPngPage] = useState(0);
  const pagesRef = useRef(null);
  const singleRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.get('/menu-print-settings'), api.get('/print-settings')])
      .then(([menu, cards]) => {
        if (cancelled) return;
        const next = { ...DEFAULT_MENU_SETTINGS, ...menu.data };
        setSettings(next); setSaved(next); setLogo(cards.data.logo || '');
      })
      .catch(e => { if (!cancelled) setLoadError(e.message); });
    return () => { cancelled = true; };
  }, []);

  // Text is measured to wrap it, so the fonts must be loaded first.
  useEffect(() => {
    let cancelled = false;
    Promise.all(FONTS.map(f => document.fonts?.load(f, f.includes('Nastaliq') ? 'اردو' : 'Aa'))).catch(() => {})
      .finally(() => { if (!cancelled) { clearMeasureCache(); setFontsReady(true); } });
    return () => { cancelled = true; };
  }, []);

  const set = (field, value) => setSettings(current => ({ ...current, [field]: value }));
  const toggleIn = (field, value) => setSettings(current => ({ ...current, [field]: current[field].includes(value) ? current[field].filter(v => v !== value) : [...current[field], value] }));
  const unsaved = JSON.stringify(settings) !== JSON.stringify(saved);
  const o = settings;

  const categories = useMemo(() => {
    const map = new Map();
    for (const it of items) { if (!map.has(it.category)) map.set(it.category, []); map.get(it.category).push(it); }
    return [...map.entries()];
  }, [items]);

  const result = useMemo(() => fontsReady ? layoutMenu(items, { restaurant, logo }, settings) : { sheets: [], dishes: 0, pages: 0 },
    [fontsReady, items, restaurant, logo, settings]);
  const { sheets } = result;
  const landscape = sheets[0] && sheets[0].w > sheets[0].h;
  const page = Math.min(pngPage, Math.max(0, sheets.length - 1));

  const run = async (label, task) => {
    setBusy(label); setError('');
    try { await task(); } catch (e) { setError(e.message || 'Something went wrong. Please try again.'); } finally { setBusy(''); }
  };
  const pageNodes = () => [...pagesRef.current.querySelectorAll('svg.qp-page')];
  const fileBase = `${restaurant.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'restaurant'}-${o.format === 'specials' ? 'specials' : 'menu'}`;
  const save = () => run('save', async () => {
    const { data } = await api.put('/menu-print-settings', settings);
    const next = { ...DEFAULT_MENU_SETTINGS, ...data };
    setSettings(next); setSaved(next);
    showToast('Menu settings saved.', 'success');
  });

  const ready = fontsReady && sheets.length > 0 && !busy;
  const shownCount = id => categories.find(([name]) => name === id)?.[1].filter(it => !o.hidden_items.includes(it.id)).length || 0;
  const pickSpecial = id => setSettings(current => {
    if (current.specials.includes(id)) return { ...current, specials: current.specials.filter(v => v !== id) };
    return current.specials.length >= 4 ? current : { ...current, specials: [...current.specials, id] };
  });

  return <div className="ds-page qp">
    <header className="ds-page-heading">
      <div><p className="ds-eyebrow">PRINT AND DOWNLOAD</p><h1>Printed menu</h1><p className="ds-description">Choose a format and what to show. The menu fills itself in from your dishes and prices.</p></div>
    </header>
    <PrintTabs />

    {loadError && <Notice>{loadError}</Notice>}
    {error && <Notice>{error}</Notice>}

    <div className="qp-layout">
      <aside className="qp-controls" aria-label="Menu options">
        <section className="qp-section">
          <h2>Format</h2>
          <div className="qp-choices" role="radiogroup" aria-label="Format">
            {Object.entries(MENU_FORMATS).map(([key, f]) => <button key={key} type="button" role="radio" aria-checked={o.format === key} aria-label={`${f.label}: ${f.size}`} className={`qp-choice ${o.format === key ? 'is-on' : ''}`} onClick={() => set('format', key)}>
              <strong>{f.label}</strong><span>{f.size}</span><small>{f.note}</small>
            </button>)}
          </div>
        </section>

        <section className="qp-section">
          <h2>Style</h2>
          <div className="qp-styles" role="radiogroup" aria-label="Style">
            {Object.entries(MENU_STYLES).map(([key, st]) => <button key={key} type="button" role="radio" aria-checked={o.style === key} className={`qp-style ${o.style === key ? 'is-on' : ''}`} onClick={() => set('style', key)}>
              <span className="qp-swatch" style={{ background: st.band || '#ffffff', borderColor: st.band || st.rule }}><i style={{ background: st.accent }} /></span>{st.label}
            </button>)}
          </div>
          <p className="ds-helper">{logo ? 'Your logo from Table QR cards is used.' : <>Add a logo in <Link to="/qr-print">Table QR cards</Link> and it shows here too.</>}</p>
        </section>

        {o.format === 'specials' ? <section className="qp-section">
          <div className="qp-section-head"><h2>Dishes on the card</h2><span>{o.specials.length} of 4</span></div>
          <label className="ds-label">Heading<input className="ds-input" maxLength={40} value={o.specials_heading} onChange={e => set('specials_heading', e.target.value)} placeholder="Today's specials" /></label>
          <p className="ds-helper">Pick up to 4 dishes, for example a deal of the day or a new dish.</p>
          <div className="mp-dish-list">
            {categories.map(([name, list]) => <div key={name} className="mp-group">
              <p className="mp-group-name">{name}</p>
              {list.map(it => { const on = o.specials.includes(it.id); return <label key={it.id} className={`ds-checkbox mp-dish ${!on && o.specials.length >= 4 ? 'is-off' : ''}`}>
                <input type="checkbox" checked={on} disabled={!on && o.specials.length >= 4} onChange={() => pickSpecial(it.id)} />
                <span>{it.name}</span><small>{priceText(it.price, o.price_prefix)}</small>
              </label>; })}
            </div>)}
          </div>
        </section> : <section className="qp-section">
          <div className="qp-section-head"><h2>Sections and dishes</h2><span>{result.dishes} of {items.length} dishes</span></div>
          <p className="ds-helper">Untick a section or a dish to leave it off this menu. Your online menu does not change.</p>
          <div className="mp-dish-list">
            {categories.map(([name, list]) => { const on = !o.hidden_categories.includes(name); return <details key={name} className="mp-cat">
              <summary>
                <label className="ds-checkbox" onClick={e => e.stopPropagation()}><input type="checkbox" checked={on} onChange={() => toggleIn('hidden_categories', name)} /><strong>{name}</strong></label>
                <span>{on ? `${shownCount(name)} of ${list.length}` : 'Hidden'}</span><ChevronDown size={16} aria-hidden="true" />
              </summary>
              {list.map(it => <label key={it.id} className={`ds-checkbox mp-dish ${on ? '' : 'is-off'}`}>
                <input type="checkbox" disabled={!on} checked={!o.hidden_items.includes(it.id)} onChange={() => toggleIn('hidden_items', it.id)} />
                <span>{it.name}{!it.is_available && <em> (switched off)</em>}</span><small>{priceText(it.price, o.price_prefix)}</small>
              </label>)}
            </details>; })}
          </div>
          {(o.hidden_categories.length > 0 || o.hidden_items.length > 0) && <button type="button" className="ds-button ds-button-quiet ds-button-small mp-reset" onClick={() => setSettings(c => ({ ...c, hidden_categories: [], hidden_items: [] }))}><RotateCcw size={14} />Show every dish again</button>}
          {!items.length && <p className="ds-helper">Add dishes in Manage &gt; Menu first.</p>}
        </section>}

        <section className="qp-section">
          <h2>Wording</h2>
          <div className="qp-two">
            <label className="ds-label">Title<input className="ds-input" maxLength={60} value={o.title} onChange={e => set('title', e.target.value)} placeholder={restaurant} /></label>
            <label className="ds-label">Under the title<input className="ds-input" maxLength={80} value={o.subtitle} onChange={e => set('subtitle', e.target.value)} placeholder="Menu" /></label>
          </div>
          <div className="ds-label" id="mp-price-label">Prices</div>
          <div className="qp-segment" role="radiogroup" aria-labelledby="mp-price-label">
            {['PKR', 'Rs', 'none'].map(p => <button key={p} type="button" role="radio" aria-checked={o.price_prefix === p} className={o.price_prefix === p ? 'is-on' : ''} onClick={() => set('price_prefix', p)}>{priceText(1180, p)}</button>)}
          </div>
          <label className="ds-label">Bottom line (optional)<input className="ds-input" maxLength={160} value={o.footer} onChange={e => set('footer', e.target.value)} placeholder="Address, phone or opening hours" /></label>
          <label className="ds-label">Bottom line in Urdu (optional)<input className="ds-input font-urdu" dir="rtl" maxLength={160} value={o.footer_ur} onChange={e => set('footer_ur', e.target.value)} /></label>
        </section>

        <section className="qp-section">
          <h2>Show on the menu</h2>
          <div className="mp-checks">
            {SHOW.map(([field, label]) => (o.format !== 'specials' || (field !== 'hide_sold_out' && field !== 'show_details')) && <label key={field} className="ds-checkbox"><input type="checkbox" checked={o[field]} onChange={e => set(field, e.target.checked)} /><span>{label}</span></label>)}
          </div>
          {o.format !== 'specials' && <>
            {o.format === 'full' && <><div className="ds-label" id="mp-cols-label">Columns</div>
              <div className="qp-segment" role="radiogroup" aria-labelledby="mp-cols-label">
                {[[1, 'One column'], [2, 'Two columns']].map(([n, label]) => <button key={n} type="button" role="radio" aria-checked={o.columns === n} className={o.columns === n ? 'is-on' : ''} onClick={() => set('columns', n)}>{label}</button>)}
              </div></>}
            <div className="ds-label" id="mp-size-label">Text size</div>
            <div className="qp-segment" role="radiogroup" aria-labelledby="mp-size-label">
              {[['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']].map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={o.text_size === key} className={o.text_size === key ? 'is-on' : ''} onClick={() => set('text_size', key)}>{label}</button>)}
            </div>
          </>}
        </section>

        <section className="qp-section">
          <div className="qp-section-head"><h2>Keep these settings</h2>{unsaved ? <span className="qp-unsaved">Not saved</span> : <span>Saved</span>}</div>
          <button type="button" className="ds-button ds-button-full" disabled={!unsaved || busy === 'save'} onClick={save}>{busy === 'save' ? 'Saving...' : 'Save menu settings'}</button>
        </section>
      </aside>

      <section className="qp-preview" aria-label="Print preview">
        <div className="qp-actions">
          <button type="button" className="ds-button" disabled={!ready} onClick={() => run('print', () => printPages(pageNodes(), 'Menu'))}><Printer size={17} />{busy === 'print' ? 'Preparing...' : 'Print'}</button>
          <button type="button" className="ds-button ds-button-secondary" disabled={!ready} onClick={() => run('pdf', () => downloadPdf(pageNodes(), `${fileBase}-${o.format}.pdf`, (i, n) => setBusy(`pdf ${i}/${n}`)))}><FileDown size={17} />{busy.startsWith('pdf') ? `Making PDF ${busy.slice(4)}` : 'Download PDF'}</button>
          <span className="qp-summary">{o.format === 'specials' ? `${result.dishes} ${result.dishes === 1 ? 'dish' : 'dishes'} · 4 cards per sheet` : `${result.pages} ${result.pages === 1 ? 'page' : 'pages'} · ${result.dishes} dishes`}</span>
        </div>
        {unsaved && <p className="qp-info"><Info size={16} />The preview shows your changes. Save menu settings to keep them for next time.</p>}
        {o.format === 'half' && result.pages === 1 && <p className="qp-info"><Info size={16} />Each sheet prints the same menu twice. Cut along the line to get two A5 menus.</p>}
        {o.format === 'half' && result.pages === 2 && <p className="qp-info"><Info size={16} />Your menu uses both sides. Print double-sided (flip on long edge), then cut along the line: each half has page 1 on the front and page 2 on the back.</p>}
        {result.shrunk && result.pages <= (o.format === 'half' ? 2 : 1) && <p className="qp-info"><Info size={16} />The text was made smaller so everything fits. For bigger text, hide some dishes or descriptions.</p>}
        {((o.format === 'board' && result.pages > 1) || (o.format === 'half' && result.pages > 2)) && <p className="qp-warn"><AlertTriangle size={16} />Even at the smallest text this needs {result.pages} pages. Hide some sections, dishes or descriptions, or use the Full menu.</p>}

        {sheets.length > 1 && o.format !== 'specials' && <div className="qp-single">
          <label className="ds-label">One page as a picture
            <select className="ds-input" value={page} onChange={e => setPngPage(Number(e.target.value))}>
              {sheets.map((_, i) => <option key={i} value={i}>Page {i + 1}</option>)}
            </select>
          </label>
          <button type="button" className="ds-button ds-button-secondary ds-button-small" disabled={!ready} onClick={() => run('png', () => downloadPng(pageNodes()[page], sheets[page].w, sheets[page].h, `${fileBase}-page-${page + 1}.png`))}><ImageDown size={15} />PNG</button>
          <span className="ds-helper">For WhatsApp, Instagram or Canva.</span>
        </div>}
        {sheets.length === 1 && <div className="qp-single">
          {result.single
            ? <button type="button" className="ds-button ds-button-secondary ds-button-small" disabled={!ready} onClick={() => run('png', () => downloadPng(singleRef.current.querySelector('svg'), result.single.w, result.single.h, `${fileBase}-card.png`))}><ImageDown size={15} />One card as PNG</button>
            : <button type="button" className="ds-button ds-button-secondary ds-button-small" disabled={!ready} onClick={() => run('png', () => downloadPng(pageNodes()[0], sheets[0].w, sheets[0].h, `${fileBase}-${o.format}.png`))}><ImageDown size={15} />Download as PNG</button>}
          <span className="ds-helper">For WhatsApp, Instagram or Canva.</span>
        </div>}

        <div ref={singleRef} className="qp-hidden" aria-hidden="true">{result.single && <MenuSheet sheet={result.single} />}</div>

        {!fontsReady ? <div className="ds-empty"><p>Preparing the preview...</p></div>
          : !sheets.length ? <div className="ds-empty">
            <h2>{o.format === 'specials' ? 'Pick dishes for the card' : 'Nothing to print yet'}</h2>
            <p>{o.format === 'specials' ? 'Choose up to 4 dishes on the left.' : items.length ? 'Every dish is hidden. Tick at least one section or dish.' : 'Add dishes in Manage > Menu first.'}</p>
          </div>
          : <div ref={pagesRef} className={`qp-pages ${landscape ? 'is-landscape' : ''}`}>
            {sheets.map((sheet, i) => <figure key={i} className="qp-page-wrap">
              <MenuSheet className={`qp-page ${landscape ? 'is-landscape' : ''}`} sheet={sheet} role="img" aria-label={`Menu page ${i + 1} of ${sheets.length}`} />
              <figcaption>{o.format === 'half' ? `Sheet ${i + 1} of ${sheets.length} (2 copies)` : `Page ${i + 1} of ${sheets.length}`}</figcaption>
            </figure>)}
          </div>}
      </section>
    </div>
  </div>;
}
