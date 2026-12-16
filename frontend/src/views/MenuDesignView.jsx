import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, ArrowDown, ExternalLink, RotateCcw, Smartphone, Info } from 'lucide-react';
import api, { getRestaurant } from '../services/api';
import { useDineSync } from '../context/DineSyncContext';
import { Notice } from '../components/Ui';
import PrintTabs from '../components/PrintTabs';
import { DEFAULT_DESIGN, THEMES, LAYOUTS, FONTS, BADGES, orderedCategories } from '../utils/menuDesign';
import './qrprint.css';

const price = value => `PKR ${Math.round(Number(value || 0)).toLocaleString('en-PK')}`;

export default function MenuDesignView() {
  const { state, showToast } = useDineSync();
  const items = useMemo(() => state.menu_items || [], [state.menu_items]);
  const firstTable = useMemo(() => [...(state.tables || [])].sort((a, b) => a.table_number - b.table_number)[0]?.table_number, [state.tables]);
  const [design, setDesign] = useState(DEFAULT_DESIGN);
  const [saved, setSaved] = useState(DEFAULT_DESIGN);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const frameRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    api.get('/menu-design').then(({ data }) => { if (!cancelled) { const next = { ...DEFAULT_DESIGN, ...data }; setDesign(next); setSaved(next); } })
      .catch(e => { if (!cancelled) setLoadError(e.message); });
    return () => { cancelled = true; };
  }, []);

  // Sends the unsaved design to the guest page inside the preview frame.
  const send = useCallback(() => {
    frameRef.current?.contentWindow?.postMessage({ type: 'dinesync-design', design }, window.location.origin);
  }, [design]);
  useEffect(() => { send(); }, [send]);
  useEffect(() => {
    const onReady = e => { if (e.origin === window.location.origin && e.data?.type === 'dinesync-design-ready') send(); };
    window.addEventListener('message', onReady);
    return () => window.removeEventListener('message', onReady);
  }, [send]);

  const set = (field, value) => setDesign(current => ({ ...current, [field]: value }));
  const unsaved = JSON.stringify(design) !== JSON.stringify(saved);
  const sections = orderedCategories(items, design.category_order);
  const byCategory = sections.map(name => [name, items.filter(it => it.category === name)]);
  const badgeOf = id => design.badges?.[id] || design.badges?.[String(id)] || '';
  const setBadge = (id, kind) => setDesign(current => {
    const badges = Object.fromEntries(Object.entries(current.badges || {}).filter(([key]) => Number(key) !== id));
    return { ...current, badges: kind ? { ...badges, [id]: kind } : badges };
  });
  const togglePick = id => setDesign(current => current.featured.includes(id)
    ? { ...current, featured: current.featured.filter(v => v !== id) }
    : current.featured.length >= 6 ? current : { ...current, featured: [...current.featured, id] });
  const move = (index, step) => {
    const next = [...sections];
    const [name] = next.splice(index, 1);
    next.splice(index + step, 0, name);
    set('category_order', next);
  };
  const save = async () => {
    setBusy(true); setError('');
    try {
      const { data } = await api.put('/menu-design', design);
      const next = { ...DEFAULT_DESIGN, ...data };
      setDesign(next); setSaved(next);
      showToast('Menu design saved. Guests see it the next time their menu refreshes.', 'success');
    } catch (e) { setError(e.message || 'The design could not be saved. Please try again.'); } finally { setBusy(false); }
  };

  const restaurant = getRestaurant();
  const guestUrl = firstTable ? `/table/${firstTable}?restaurant=${encodeURIComponent(restaurant)}` : '';

  return <div className="ds-page qp">
    <header className="ds-page-heading">
      <div><p className="ds-eyebrow">GUEST MENU</p><h1>Menu design</h1><p className="ds-description">Choose how your menu looks when guests scan the table QR. The phone on the right shows your changes as you make them.</p></div>
    </header>
    <PrintTabs />

    {loadError && <Notice>{loadError}</Notice>}
    {error && <Notice>{error}</Notice>}

    <div className="qp-layout md-layout">
      <aside className="qp-controls" aria-label="Design options">
        <section className="qp-section">
          <h2>Colour theme</h2>
          <div className="md-themes" role="radiogroup" aria-label="Colour theme">
            {Object.entries(THEMES).map(([key, th]) => <button key={key} type="button" role="radio" aria-checked={design.theme === key} className={`md-theme ${design.theme === key ? 'is-on' : ''}`} onClick={() => set('theme', key)}>
              <span className="md-theme-swatch" aria-hidden="true">{th.colors.map(c => <i key={c} style={{ background: c }} />)}</span>
              <strong>{th.label}</strong><small>{th.note}</small>
            </button>)}
          </div>
        </section>

        <section className="qp-section">
          <h2>Dish layout</h2>
          <div className="qp-choices" role="radiogroup" aria-label="Dish layout">
            {Object.entries(LAYOUTS).map(([key, l]) => <button key={key} type="button" role="radio" aria-checked={design.layout === key} aria-label={`${l.label}: ${l.note}`} className={`qp-choice md-layout-choice ${design.layout === key ? 'is-on' : ''}`} onClick={() => set('layout', key)}>
              <span className={`md-sketch is-${key}`} aria-hidden="true"><i /><i /><i /><i /></span>
              <strong>{l.label}</strong><small>{l.note}</small>
            </button>)}
          </div>
          <label className="ds-checkbox"><input type="checkbox" checked={design.show_descriptions} onChange={e => set('show_descriptions', e.target.checked)} /><span>Show dish descriptions</span></label>
        </section>

        <section className="qp-section">
          <h2>Heading font</h2>
          <div className="md-fonts" role="radiogroup" aria-label="Heading font">
            {Object.entries(FONTS).map(([key, f]) => <button key={key} type="button" role="radio" aria-checked={design.font === key} className={`md-font ${design.font === key ? 'is-on' : ''}`} onClick={() => set('font', key)}>
              <span style={{ fontFamily: f.sample }}>Good food</span><small>{f.label}</small>
            </button>)}
          </div>
        </section>

        <section className="qp-section">
          <h2>Welcome</h2>
          <div className="ds-label" id="md-hero-label">Top of the menu</div>
          <div className="qp-segment" role="radiogroup" aria-labelledby="md-hero-label">
            {[['full', 'Big welcome with a photo'], ['compact', 'Short, menu first']].map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={design.hero === key} className={design.hero === key ? 'is-on' : ''} onClick={() => set('hero', key)}>{label}</button>)}
          </div>
          <div className="qp-two">
            <label className="ds-label">Headline<input className="ds-input" maxLength={60} value={design.headline} onChange={e => set('headline', e.target.value)} placeholder="Good food. Great company." /></label>
            <label className="ds-label">Headline in Urdu<input className="ds-input font-urdu" dir="rtl" maxLength={60} value={design.headline_ur} onChange={e => set('headline_ur', e.target.value)} /></label>
          </div>
          <label className="ds-label">Welcome line<input className="ds-input" maxLength={140} value={design.tagline} onChange={e => set('tagline', e.target.value)} placeholder="Settle in, find something you love, and let us take care of the rest." /></label>
          <label className="ds-label">Welcome line in Urdu<input className="ds-input font-urdu" dir="rtl" maxLength={140} value={design.tagline_ur} onChange={e => set('tagline_ur', e.target.value)} /></label>
          <p className="ds-helper">Leave these empty to keep the standard welcome. Urdu guests see the English text if the Urdu one is empty.</p>
        </section>

        <section className="qp-section">
          <div className="qp-section-head"><h2>Chef’s picks</h2><span>{design.featured.length} of 6</span></div>
          <p className="ds-helper">Up to 6 dishes shown in a row at the top of the menu. Sold-out dishes hide themselves.</p>
          <label className="ds-label">Row title<input className="ds-input" maxLength={40} value={design.featured_title} onChange={e => set('featured_title', e.target.value)} placeholder="Chef’s picks" /></label>
          <div className="mp-dish-list">
            {byCategory.map(([name, list]) => <div key={name} className="mp-group">
              <p className="mp-group-name">{name}</p>
              {list.map(it => { const on = design.featured.includes(it.id); return <label key={it.id} className={`ds-checkbox mp-dish ${!on && design.featured.length >= 6 ? 'is-off' : ''}`}>
                <input type="checkbox" checked={on} disabled={!on && design.featured.length >= 6} onChange={() => togglePick(it.id)} />
                <span>{it.name}</span><small>{on ? `#${design.featured.indexOf(it.id) + 1}` : price(it.price)}</small>
              </label>; })}
            </div>)}
          </div>
        </section>

        <section className="qp-section">
          <h2>Dish badges</h2>
          <p className="ds-helper">Put a small label on dishes you want guests to notice.</p>
          <div className="mp-dish-list">
            {byCategory.map(([name, list]) => <div key={name} className="mp-group">
              <p className="mp-group-name">{name}</p>
              {list.map(it => <label key={it.id} className="md-badge-row">
                <span>{it.name}</span>
                <select className="ds-input" value={badgeOf(it.id)} onChange={e => setBadge(it.id, e.target.value)} aria-label={`Badge for ${it.name}`}>
                  <option value="">No badge</option>
                  {Object.entries(BADGES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>)}
            </div>)}
          </div>
        </section>

        <section className="qp-section">
          <h2>Sections</h2>
          <label className="ds-checkbox"><input type="checkbox" checked={design.sections} onChange={e => set('sections', e.target.checked)} /><span>Show a heading for each section when guests browse the whole menu</span></label>
          <p className="ds-helper">The order below is used for the section buttons and the menu.</p>
          <ol className="md-order">
            {sections.map((name, i) => <li key={name}>
              <span>{name}</span>
              <button type="button" className="ds-icon-button" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${name} up`}><ArrowUp size={16} /></button>
              <button type="button" className="ds-icon-button" disabled={i === sections.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${name} down`}><ArrowDown size={16} /></button>
            </li>)}
          </ol>
        </section>

        <section className="qp-section md-save">
          <div className="qp-section-head"><h2>Publish</h2>{unsaved ? <span className="qp-unsaved">Not saved</span> : <span>Live for guests</span>}</div>
          <button type="button" className="ds-button ds-button-full" disabled={!unsaved || busy} onClick={save}>{busy ? 'Saving...' : 'Save and show to guests'}</button>
          <button type="button" className="ds-button ds-button-quiet ds-button-small" onClick={() => setDesign({ ...DEFAULT_DESIGN })}><RotateCcw size={14} />Back to the original look</button>
        </section>
      </aside>

      <section className="md-preview" aria-label="Phone preview">
        <div className="md-preview-head">
          <span><Smartphone size={16} />Preview{unsaved ? ' (not saved yet)' : ''}</span>
          {guestUrl && <a className="ds-button ds-button-secondary ds-button-small" href={guestUrl} target="_blank" rel="noreferrer"><ExternalLink size={14} />Open guest page</a>}
        </div>
        {guestUrl
          ? <div className="md-phone"><iframe ref={frameRef} title="Guest menu preview" src={`${guestUrl}&design-preview=1`} onLoad={send} /></div>
          : <div className="ds-empty"><h2>Add a table first</h2><p>The preview shows the menu for your first table.</p></div>}
        <p className="qp-info"><Info size={16} />The preview is the real guest page. Orders placed from it are real, so use it only to look.</p>
      </section>
    </div>
  </div>;
}
