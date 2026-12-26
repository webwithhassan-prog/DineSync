import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Heart, Plus, Minus, Search, ShoppingBag, Bell, CheckCircle2, ArrowRight, ArrowUpRight, UtensilsCrossed, RotateCcw, ChefHat, X, Leaf, Sparkles } from 'lucide-react';
import { useDineSync } from '../context/DineSyncContext';
import api, { createOrder, verifyPin, triggerAlert, scopedKey, getRestaurant } from '../services/api';
import { getTranslatedItemName } from '../i18n/translations';
import Dialog from '../components/Dialog';
import GuestRewards from '../components/GuestRewards';
import {translateGuest,translateGuestError} from '../i18n/guestText';
import {getTranslatedModifier} from '../i18n/translations';
import { Notice, EmptyState, Brand } from '../components/Ui';
import {cartKey,normalizeCart,restoreCart,NOTE_LIMIT} from '../utils/cart';
import NoteChips from '../components/NoteChips';
import { DEFAULT_DESIGN, BADGES, designOf, orderedCategories } from '../utils/menuDesign';
import '../guest-design.css';
const EMPTY_MENU = [];

const read = (key, fallback) => { try { const value = JSON.parse(localStorage.getItem(scopedKey(key))); return value ?? fallback; } catch { return fallback; } };
const save = (key, value) => { try { localStorage.setItem(scopedKey(key), JSON.stringify(value)); } catch { /* Device storage may be disabled. */ } };
// Whole rupees stay whole; otherwise show two decimals.
const currency = value => { const n = Math.round(Number(value || 0) * 100) / 100; const d = Number.isInteger(n) ? 0 : 2; return `PKR ${n.toLocaleString('en-PK', { minimumFractionDigits: d, maximumFractionDigits: d })}`; };
const label = { NEEDS_APPROVAL: 'Waiting for your waiter to confirm', CANCELLED: 'Cancelled by the restaurant', PENDING: 'Received by kitchen', COOKING: 'Being prepared', READY: 'Ready to serve', SERVED: 'Served. Enjoy!' };

const LIMIT_TEXT = 'This is the most you can order from your phone at once. Ask your waiter for more.';
export default function CustomerView() {
  const { tableNumber } = useParams(); const table = Number(tableNumber);
  const { state, loading, waking, connectionError, refreshState, showToast, toast, lang, toggleLang } = useDineSync();
  const t=(text,params)=>translateGuest(text,lang,params);
  // Menu design preview: the owner's design page shows this page in a frame and sends unsaved changes.
  const [isPreview]=useState(()=>new URLSearchParams(window.location.search).has('design-preview'));
  const [previewDesign,setPreviewDesign]=useState(null);
  useEffect(()=>{if(!isPreview)return;const on=e=>{if(e.origin===window.location.origin&&e.data?.type==='dinesync-design')setPreviewDesign(e.data.design);};window.addEventListener('message',on);window.parent?.postMessage({type:'dinesync-design-ready'},window.location.origin);return()=>window.removeEventListener('message',on);},[isPreview]);
  const displayName=item=>lang==='ur'?(item?.name_ur||getTranslatedItemName(item?.name||'',lang)):(item?.name||'');
  const [search, setSearch] = useState(''), [category, setCategory] = useState('All');
  const [favorites, setFavorites] = useState(() => { const saved = read('favorites', []); return Array.isArray(saved) ? saved : []; });
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [cart, setCart] = useState(() => restoreCart(read(`cart_${table}`, null)));
  const [dialog, setDialog] = useState(null), [selected, setSelected] = useState(null), [modifiers, setModifiers] = useState([]);
  const [pin, setPin] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [note, setNote] = useState(''), [dishQty, setDishQty] = useState(1); // free-text request typed in the dish options dialog
  const [rating, setRating] = useState(5), [comment, setComment] = useState(''), [feedbackSent, setFeedbackSent] = useState(false);
  const [diners, setDiners] = useState(2);
  const [analyticsConsent,setAnalyticsConsent]=useState(()=>read('usage_consent',false)===true);
  const [journeyId]=useState(()=>{try {const key=scopedKey(`journey_${table}`),previous=JSON.parse(sessionStorage.getItem(key));if(previous&&Date.now()-previous.at<14400000)return previous.id;const id=Array.from(crypto.getRandomValues(new Uint8Array(20)),n=>n.toString(16).padStart(2,'0')).join('');sessionStorage.setItem(key,JSON.stringify({id,at:Date.now()}));return id;}catch{return null;}});
  useEffect(()=>{if(!analyticsConsent||!journeyId||isPreview)return;api.post('/public/journey',{journey_id:journeyId,table_number:table,event:cart.length?'cart':'view',consent:true}).catch(()=>{});},[analyticsConsent,journeyId,table,cart,isPreview]);
  const close = useCallback(() => { setDialog(null); setError(''); }, []);
  const menu = state.menu_items || EMPTY_MENU;
  const config = state.config || {};
  const verified = !!state.guest_verified;
  const orders = [...(state.active_orders || [])].sort((a,b) => b.id - a.id);
  const receipt = state.receipt;
  const design = previewDesign ? { ...DEFAULT_DESIGN, ...previewDesign } : designOf(config);
  const sectionOrder = orderedCategories(menu, design.category_order);
  const categories = ['All', ...sectionOrder];
  const filtered = menu.filter(item => (category === 'All' || item.category === category) && (!favoritesOnly || favorites.includes(item.id)) && `${item.name} ${item.name_ur||''} ${item.category} ${item.description||''} ${item.description_ur||''}`.toLowerCase().includes(search.toLowerCase().trim()));
  const lines = useMemo(() => cart.map(line => ({ ...line, item: menu.find(item => item.id === line.itemId) })), [cart, menu]);
  const subtotal = lines.reduce((sum, line) => sum + (line.item?.price || 0) * line.qty, 0);
  const qtyByItem = cart.reduce((counts, line) => ({ ...counts, [line.itemId]: (counts[line.itemId] || 0) + line.qty }), {});
  const invalidCart = lines.some(line => !line.item || !line.item.is_available || qtyByItem[line.itemId] > line.item.stock_count || line.modifiers.some(choice => !line.item.modifiers?.includes(choice)));
  // Most a phone can order: of one dish, and in one order. The server checks the same limits.
  const perDish = config.guest_max_per_dish ?? 10, perOrder = config.guest_max_items ?? 30;
  const count = cart.reduce((total,line) => total + line.qty, 0);
  const allowed = item => Math.min(perDish - (qtyByItem[item?.id] || 0), perOrder - count);
  const tooMany = count > perOrder || Object.values(qtyByItem).some(qty => qty > perDish);
  const paused = !!state.tables?.find(x => x.table_number === table)?.guest_orders_blocked;
  const billSubtotal = orders.filter(order => order.status !== 'CANCELLED').reduce((sum, order) => sum + order.round_total, 0);
  const service = billSubtotal * (config.service_charge_rate || 0) / 100;
  const cashTotal = billSubtotal + service + billSubtotal * (config.cash_tax_rate || 0) / 100;
  const cardTotal = billSubtotal + service + billSubtotal * (config.card_tax_rate || 0) / 100;
  const savedOrder = read('last_order', []);
  const lastOrder = normalizeCart(savedOrder);

  useEffect(() => { save(`cart_${table}`, { at: Date.now(), items: cart }); }, [cart, table]);
  const favorite = id => { const next = favorites.includes(id) ? favorites.filter(x => x !== id) : [...favorites, id]; setFavorites(next); save('favorites', next); };
  const add = (item, choices = [], request = '', wanted = 1) => {
    const left = item.stock_count - (qtyByItem[item.id] || 0);
    if (left <= 0) { showToast(t('You have added all available portions.'), 'alert'); return; }
    if (allowed(item) <= 0) { showToast(t(LIMIT_TEXT), 'alert'); return; }
    const qty = Math.max(1, Math.min(wanted, left, allowed(item)));
    const key = cartKey(item.id, choices), wish = request.trim().slice(0, NOTE_LIMIT);
    setCart(current => current.some(line => line.key === key) ? current.map(line => line.key === key ? { ...line, qty: line.qty + qty, note: wish || line.note || '' } : line) : [...current, { key, itemId: item.id, qty, modifiers: choices, note: wish }]);
    showToast(t('Added to your cart'));
  };
  const setLineNote = (key, value) => setCart(current => current.map(line => line.key === key ? { ...line, note: value.slice(0, NOTE_LIMIT) } : line));
  const adjust = (key, delta) => setCart(current => current.map(line => line.key === key ? { ...line, qty: line.qty + delta } : line).filter(line => line.qty > 0));
  const join = async () => {
    setBusy(true); setError('');
    try { await verifyPin(table, pin, new URLSearchParams(window.location.search).get('qr') || ''); await refreshState(); setPin(''); showToast(t('You are connected to your table')); return true; }
    catch (e) { setError(translateGuestError(e.message,lang)); return false; } finally { setBusy(false); }
  };
  // Skip the code dialog when the QR alone is enough; it still shows if refused.
  const liteQr = (config.subscription_tier === 'LITE' || config.require_table_code === false) && !!new URLSearchParams(window.location.search).get('qr');
  const connect = async () => { if (liteQr && !busy && await join()) return; setDialog('join'); };
  const submit = async () => {
    if (busy || !cart.length || invalidCart || tooMany || paused) return;
    if (!verified) { setError(t('Connect to your table before sending the order.')); return; }
    setBusy(true); setError('');
    try {
      const { order } = await createOrder(table, { ordered_by: 'GUEST', journey_id:analyticsConsent?journeyId:undefined, items: lines.map(line => ({ item_id: line.itemId, name: line.item.name, price: line.item.price, qty: line.qty, modifiers: line.modifiers, note: (line.note || '').trim() })) });
      save('last_order', cart.map(line => ({ ...line, note: '' }))); setCart([]); setDialog('status'); await refreshState(); showToast(t(order.status === 'NEEDS_APPROVAL' ? 'This is a large order, so your waiter will confirm it first.' : 'Order received. Follow its progress here.'));
    } catch (e) {
      if (e.pending_order) setCart(normalizeCart(e.pending_order.items.map(item=>({itemId:item.item_id,qty:item.qty,modifiers:item.modifiers,note:item.note}))));
      setError(translateGuestError(e.message,lang)); await refreshState();
    } finally { setBusy(false); }
  };
  const requestHelp = async type => {
    if (!verified) { connect(); return; }
    if (busy) return;
    setBusy(true);
    try { await triggerAlert(table, type); showToast(t('Your waiter has been notified')); }
    catch (e) { showToast(translateGuestError(e.message,lang), 'alert'); } finally { setBusy(false); }
  };
  const reorder = () => {
    if (cart.length && !window.confirm(t('Replace the current cart with your last order?'))) return;
    const available = lastOrder.map(line => { const item = menu.find(x => x.id === line.itemId && x.is_available && x.stock_count > 0); return item ? { ...line, qty: Math.min(line.qty, item.stock_count, perDish), modifiers: (line.modifiers || []).filter(x => item.modifiers.includes(x)) } : null; }).filter(Boolean);
    setCart(normalizeCart(available)); setDialog('cart'); showToast(t('Review current prices and availability before ordering.'));
  };


  const featured = menu.find(item => item.is_available && item.stock_count > 0 && item.image_url);
  // Tapping a dish shows everything about it; Add puts a dish with no options straight in the cart.
  const showDish = item => {setSelected(item);setModifiers([]);setNote('');setDishQty(1);setDialog('modifiers');};
  const openDish = item => item.modifiers?.length ? showDish(item) : add(item);
  const nameButton = item => <button type="button" className="guest-dish-open" onClick={()=>showDish(item)} aria-haspopup="dialog">{displayName(item)}</button>;
  const badge=(item,extra='')=>{const kind=design.badges?.[item.id]||design.badges?.[String(item.id)];return kind&&BADGES[kind]?<span className={`guest-badge is-${kind} ${extra}`}>{t(BADGES[kind])}</span>:null;};
  const control=(item,unavailable)=>!item.modifiers?.length&&qtyByItem[item.id]>0&&!unavailable?<div className="guest-stepper" role="group" aria-label={t('Quantity of {name}',{name:displayName(item)})}><button onClick={()=>adjust(cartKey(item.id,[]),-1)} aria-label={t('Remove one {name}',{name:displayName(item)})}><Minus size={16}/></button><output aria-live="polite">{qtyByItem[item.id]}</output><button disabled={qtyByItem[item.id]>=item.stock_count||config.subscription_status==='SUSPENDED'} onClick={()=>add(item)} aria-label={t('Add one {name}',{name:displayName(item)})}><Plus size={16}/></button></div>:<button className="guest-add" disabled={unavailable||config.subscription_status==='SUSPENDED'} onClick={()=>openDish(item)} aria-label={t('Add {name}',{name:displayName(item)})}><Plus size={16}/>{qtyByItem[item.id]?t('Add ({count})',{count:qtyByItem[item.id]}):t('Add')}</button>;
  const card=(item,index)=>{
          const unavailable=!item.is_available||!item.stock_count;
          return <article className={`guest-dish ${unavailable?'is-unavailable':''}`} key={item.id}><div className="guest-dish-photo"><DishImage item={item} eager={index<2}/>{badge(item,'guest-badge-photo')}<button className={`guest-heart ${favorites.includes(item.id)?'is-saved':''}`} onClick={()=>favorite(item.id)} aria-label={t(favorites.includes(item.id)?'Remove {name} as favorite':'Save {name} as favorite',{name:displayName(item)})} aria-pressed={favorites.includes(item.id)}><Heart size={17} fill={favorites.includes(item.id)?'currentColor':'none'}/></button>{unavailable?<span className="guest-stock-badge">{t('Sold out for now')}</span>:item.stock_count<=5&&<span className="guest-stock-badge">{t('Only {count} left',{count:item.stock_count})}</span>}</div><div className="guest-dish-content"><h3 className={lang==='ur'?'font-urdu':''} dir="auto">{nameButton(item)}</h3>{(item.description||item.description_ur)&&<p className="guest-dish-description">{lang==='ur'?(item.description_ur||item.description):item.description}</p>}{(item.portion||item.portion_ur)&&<p className="guest-dish-note">{t('Portion')}: {lang==='ur'?(item.portion_ur||item.portion):item.portion}</p>}{item.dietary_tags?.length>0&&<div className="guest-dietary">{item.dietary_tags.map(tag=><span key={tag}>{t(tag)}</span>)}</div>}{item.allergens?.filter(a=>a.trim()).length>0&&<p className="guest-allergens">{t('Contains')}: {item.allergens.map(a=>t(a)).join(', ')}</p>}<div className="guest-dish-bottom"><strong>{currency(item.price)}</strong>{control(item,unavailable)}</div></div></article>;
  };
  // Quick list and classic menu: one row per dish; the quick list adds a small photo.
  const row=(item,index)=>{
    const unavailable=!item.is_available||!item.stock_count;
    const description=lang==='ur'?(item.description_ur||item.description):item.description;
    return <article className={`guest-row ${unavailable?'is-unavailable':''}`} key={item.id}>
      <div className="guest-row-main">
        <div className="guest-row-title"><h3 className={lang==='ur'?'font-urdu':''} dir="auto">{nameButton(item)}</h3>{design.layout==='classic'&&<span className="guest-row-dots" aria-hidden="true"/>}<strong>{currency(item.price)}</strong></div>
        {(badge(item)||unavailable||item.stock_count<=5)&&<div className="guest-row-tags">{badge(item)}{unavailable?<span className="guest-row-stock">{t('Sold out for now')}</span>:item.stock_count<=5&&<span className="guest-row-stock">{t('Only {count} left',{count:item.stock_count})}</span>}</div>}
        {description&&<p className="guest-dish-description">{description}</p>}
        {item.dietary_tags?.length>0&&<div className="guest-dietary">{item.dietary_tags.map(tag=><span key={tag}>{t(tag)}</span>)}</div>}
        <div className="guest-row-actions"><button className={`guest-heart ${favorites.includes(item.id)?'is-saved':''}`} onClick={()=>favorite(item.id)} aria-label={t(favorites.includes(item.id)?'Remove {name} as favorite':'Save {name} as favorite',{name:displayName(item)})} aria-pressed={favorites.includes(item.id)}><Heart size={17} fill={favorites.includes(item.id)?'currentColor':'none'}/></button>{control(item,unavailable)}</div>
      </div>
      {design.layout==='list'&&<div className="guest-row-photo"><DishImage item={item} eager={index<3}/></div>}
    </article>;
  };
  const renderDish=design.layout==='list'||design.layout==='classic'?row:card;
  const listClass=`guest-menu-grid is-${design.layout}`;
  const browsingAll=category==='All'&&!search.trim()&&!favoritesOnly;
  const sectionIndex=Object.fromEntries(sectionOrder.map((name,i)=>[name,i]));
  const shown=[...filtered].sort((a,b)=>(sectionIndex[a.category]??999)-(sectionIndex[b.category]??999));
  const menuBody=design.sections&&browsingAll
    ?sectionOrder.map(name=>{const list=shown.filter(item=>item.category===name);return list.length?<section key={name} className="guest-menu-section" aria-label={t(name)}><h3 className="guest-section-title">{t(name)}<small>{list.length===1?t('1 dish'):t('{count} dishes',{count:list.length})}</small></h3><div className={listClass}>{list.map(renderDish)}</div></section>:null;})
    :<div className={listClass}>{shown.map(renderDish)}</div>;
  const picks=browsingAll?design.featured.map(id=>menu.find(item=>item.id===id)).filter(item=>item&&item.is_available&&item.stock_count>0):[];
  const headline=lang==='ur'?(design.headline_ur||design.headline):design.headline;
  const tagline=lang==='ur'?(design.tagline_ur||design.tagline):design.tagline;
  if (loading) return <div className="guest-page" lang={lang} dir={lang==='ur'?'rtl':'ltr'}><div className="guest-container guest-loading" role="status"><Brand/><p>{t('Setting the table for you...')}</p>{waking&&<p className="guest-waking">{t('Waking up the restaurant system. This can take up to a minute the first time.')}</p>}<div className="guest-loading-grid">{[1,2,3,4].map(n=><div key={n} className="ds-skeleton guest-loading-card"/>)}</div></div></div>;
  if (!state.tables?.some(x => x.table_number === table)) return <div className="guest-page guest-unavailable"><Brand/><EmptyState icon={UtensilsCrossed} title={connectionError ? t('We could not load your table') : t('Let us find your table')} action={<button className="ds-button" onClick={refreshState}><RotateCcw size={16}/>{t('Try again')}</button>}>{t('Please try again, or ask your waiter for the current table QR code.')}</EmptyState></div>;
  return <div className={`guest-page ${design.theme!=='garden'?'is-themed':''}`} lang={lang} dir={lang==='ur'?'rtl':'ltr'} data-theme={design.theme} data-font={design.font} data-layout={design.layout} data-desc={design.show_descriptions?'on':'off'}>
    <header className="guest-header"><div className="guest-container guest-header-inner"><div className="guest-restaurant-brand"><span className="guest-wordmark-icon"><UtensilsCrossed size={22} strokeWidth={1.5}/></span><div><strong>{config.restaurant_name || t('Welcome to DineSync')}</strong><small>{t('AT YOUR TABLE. AT YOUR PACE.')}</small></div></div><div className="guest-header-actions"><button className="guest-header-bell" disabled={busy} onClick={()=>requestHelp('NEEDS_WAITER')} aria-label={t('Call your waiter')}><Bell size={19}/></button><span className="guest-table-tag">{t('Table')}<strong>{table}</strong></span><button className="guest-language" onClick={toggleLang} aria-label={lang==='en'?'Switch to Urdu':'Switch to English'}>{lang==='en'?'\u0627\u0631\u062f\u0648':'English'}</button></div></div></header>
    <div className="guest-container">
      <section className={`guest-hero ${design.hero==='compact'?'is-compact':''} ${headline?'has-headline':''}`}><div className="guest-hero-copy"><p className="ds-eyebrow"><span/>{t('A WARM WELCOME TO TABLE {table}',{table})}</p><h1>{headline||<>{t('Good food.')}<br/><em>{t('Great company.')}</em></>}</h1><p>{tagline||t('Settle in, find something you love, and let us take care of the rest.')}</p><div className="guest-hero-actions"><button className="ds-button" onClick={()=>document.getElementById('guest-menu')?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'})}>{t('Explore the menu')}<ArrowRight size={17}/></button><button className="ds-button ds-button-secondary guest-mobile-connect" onClick={()=>verified?setDialog('status'):connect()}>{verified?t('Your orders & bill'):t('Connect to your table')}<ArrowRight size={15}/></button><button className="guest-help-button" disabled={busy} onClick={()=>requestHelp('NEEDS_WAITER')}><Bell size={17}/>{t('Call your waiter')}</button></div><div className="guest-hero-note"><Leaf size={15}/>{t('Made to order, enjoyed together.')}</div></div><div className="guest-hero-visual" aria-hidden="true">{featured ? <><div className="guest-hero-loading"><UtensilsCrossed size={44} strokeWidth={1}/></div><DishImage item={featured} eager/><div className="guest-featured-caption"><span>{t('FROM OUR MENU')}</span><strong>{displayName(featured)}</strong><ArrowUpRight size={18}/></div></> : <div className="guest-hero-placeholder"><UtensilsCrossed size={72} strokeWidth={.7}/><span>{t('Pull up a chair.')}</span></div>}</div></section>
      {toast && <div role="status" className={`guest-toast ${toast.type==='alert'?'guest-toast-alert':''}`}><CheckCircle2 size={17}/>{toast.message}</div>}
      {config.subscription_status==='SUSPENDED' && <Notice>{t('Online ordering is paused. Please speak with your waiter.')}</Notice>}
      {paused && config.subscription_status!=='SUSPENDED' && <Notice>{t('Ordering from this table is paused. Please ask your waiter.')}</Notice>}
      {receipt && <section className="guest-visit-complete"><CheckCircle2 size={27}/><div><h2>{t('Thank you for sharing your table with us.')}</h2><p>{t('Your bill of {amount} is settled. See you again soon.',{amount:currency(receipt.total_amount)})}</p></div><div><button className="ds-button ds-button-secondary" onClick={()=>setDialog('receipt')}>{t('View receipt')}</button>{!state.feedback_submitted&&!feedbackSent&&<button className="ds-button ds-button-quiet" onClick={()=>setDialog('feedback')}>{t('Share your experience')}<ArrowRight size={15}/></button>}</div></section>}
      {verified && orders.length>0 && <button onClick={()=>setDialog('status')} className="guest-order-update"><ChefHat size={23}/><div><strong>{t(label[orders[0].status])}</strong><p>{t('Order #{id} / Your kitchen updates are here.',{id:orders[0].id})}</p></div><span className="guest-update-link">{t('View order')}<ArrowRight size={18}/></span></button>}
      <div className="guest-layout" id="guest-menu"><main className="guest-menu">
        <div className="guest-menu-heading"><div><p className="ds-eyebrow">{t('FIND YOUR NEXT FAVORITE')}</p><h2>{t('On the menu')}<span>.</span></h2></div></div>
        {picks.length>0&&<section className="guest-picks" aria-label={design.featured_title||t("Chef's picks")}><div className="guest-picks-head"><Sparkles size={16} aria-hidden="true"/><h3>{design.featured_title||t("Chef's picks")}</h3></div><div className="guest-picks-row">{picks.map(item=><article key={item.id} className="guest-pick"><div className="guest-pick-photo"><DishImage item={item} eager/>{badge(item,'guest-badge-photo')}</div><div className="guest-pick-body"><strong dir="auto">{displayName(item)}</strong><span>{currency(item.price)}</span></div><div className="guest-pick-action">{control(item,false)}</div></article>)}</div></section>}
        <div className="guest-menu-tools"><label className="guest-search"><Search size={20}/><span className="sr-only">{t('Search dishes')}</span><input aria-label={t('Search dishes')} placeholder={t('What are you craving?')} value={search} onChange={e=>setSearch(e.target.value)}/>{search&&<button aria-label={t('Clear search')} className="ds-icon-button" onClick={()=>setSearch('')}><X size={16}/></button>}</label>
        <nav aria-label={t('Menu categories')} className="guest-categories">{categories.map(value=><button key={value} aria-pressed={category===value} className={category===value?'is-active':''} onClick={()=>setCategory(value)}>{t(value)}</button>)}<button className={`guest-favorites-toggle ${favoritesOnly?'is-active':''}`} aria-pressed={favoritesOnly} onClick={()=>setFavoritesOnly(!favoritesOnly)}><Heart size={15} fill={favoritesOnly?'currentColor':'none'}/>{t('Favorites')}{favorites.length>0&&<span>{favorites.length}</span>}</button></nav></div>
        <div className="guest-menu-caption"><span>{favoritesOnly?t('Your saved favorites'):t('Tap a dish for details')}</span><small>{filtered.length===1?t('1 dish'):t('{count} dishes',{count:filtered.length})}</small></div>
        {!filtered.length?<EmptyState icon={favoritesOnly?Heart:Search} title={favoritesOnly&&!favorites.length?t('Keep your favorites close'):t('Nothing matches just yet')} action={<button className="ds-button ds-button-secondary" onClick={()=>{setSearch('');setCategory('All');setFavoritesOnly(false);}}>{t('Explore all dishes')}</button>}>{favoritesOnly&&!favorites.length?t('Tap the heart on a dish to save it for your next visit.'):t('Try another search or explore a different category.')}</EmptyState>:menuBody}
        <div className="guest-allergy-note"><Leaf size={17}/><p>{t('Food allergies or dietary needs? Please speak with your waiter before ordering.')}</p></div>
      </main><aside className="guest-order-sidebar" aria-label={t('Your order')}><div className="guest-order-panel"><div className="guest-order-panel-heading"><div><p className="ds-eyebrow">{t('A LITTLE SOMETHING FOR YOU')}</p><h2>{t('Your order')}</h2></div><span className="guest-order-count">{count}</span></div><div className="guest-table-status"><span className={`ds-status-dot ${verified?'':'is-offline'}`}/><span>{t('Table {table}',{table})}</span><strong>{verified?t('Connected'):t('Not connected yet')}</strong></div>
        {cart.length?<><div className="guest-mini-cart">{lines.map(line=><div className="guest-mini-cart-line" key={line.key}><span>{line.qty}x</span><div><strong>{displayName(line.item)||t('Unavailable dish')}</strong>{line.modifiers?.length>0&&<small>{line.modifiers.map(m=>getTranslatedModifier(m,lang)).join(', ')}</small>}</div><b>{currency((line.item?.price||0)*line.qty)}</b></div>)}</div><div className="guest-mini-total"><span>{t('Items subtotal')}</span><strong>{currency(subtotal)}</strong></div><button className="ds-button ds-button-full" onClick={()=>setDialog('cart')}>{t('Review your order')}<ArrowRight size={17}/></button><p className="guest-order-smallprint">{t('Taxes and service are shown before you order.')}</p></>:<div className="guest-empty-cart"><ShoppingBag size={34} strokeWidth={1.2}/><h3>{t('Good things start here.')}</h3><p>{t('Add a dish that catches your eye.')}<br/>{t('We will take it from there.')}</p></div>}
        {!verified&&!cart.length&&<button className="ds-button ds-button-secondary ds-button-full" onClick={connect}>{t('Connect to your table')}<ArrowRight size={16}/></button>}{verified&&<button className="guest-panel-link" onClick={()=>setDialog('status')}>{t('Your orders & bill')}<ArrowUpRight size={16}/></button>}</div>
        {lastOrder.length>0&&<button className="guest-reorder" onClick={reorder}><RotateCcw size={21}/><span><strong>{t('The usual?')}</strong><small>{t('Bring back your last order.')}</small></span><ArrowRight size={17}/></button>}<p className="guest-device-note"><Heart size={12}/>{t('Your favorites stay on this device.')}</p></aside></div>
      <div className="guest-mobile-table-actions"><button className="ds-button ds-button-secondary" onClick={()=>verified?setDialog('status'):connect()}>{verified?t('Your orders & bill'):t('Connect to your table')}<ArrowRight size={16}/></button>{lastOrder.length>0&&<button className="ds-button ds-button-quiet" onClick={reorder}><RotateCcw size={16}/>{t('Order my usual')}</button>}</div>
      <GuestRewards onConnect={connect}/><div className="guest-analytics"><label className="guest-consent"><input type="checkbox" checked={analyticsConsent} onChange={e=>{setAnalyticsConsent(e.target.checked);save('usage_consent',e.target.checked);}}/><span>{t('Help us improve with anonymous usage counts')}</span></label><p className="ds-helper">{t('Optional. No name, phone number or cross-site tracking. Records expire after 30 days.')}</p></div><footer className="guest-footer"><Brand/><p>{t('Good food. Good company. See you again soon.')}</p><a href={`/admin?restaurant=${encodeURIComponent(getRestaurant())}`}>{t('Staff sign in')}<ArrowUpRight size={12}/></a></footer>
    </div>
    {cart.length>0&&<div className="guest-mobile-cart"><button onClick={()=>setDialog('cart')}><span className="guest-mobile-cart-count">{count}</span><span>{t('Review your order')}</span><strong>{currency(subtotal)}</strong><ArrowRight size={18}/></button></div>}
    {dialog && <Dialog closeLabel={t('Close dialog')} title={{cart:t('Your cart'),join:t('Connect to your table'),status:t('Your orders & bill'),modifiers:displayName(selected),receipt:t('Your receipt'),feedback:t('How was your visit?')}[dialog]} onClose={close}>
      {error && <p role="alert" className="bg-amber-100 p-3 rounded-lg mb-4">{error}</p>}
      {(dialog === 'join' || dialog === 'cart' && !verified) && <form className="bg-[#f1f5e8] rounded-xl p-4 mb-4" onSubmit={async e => {e.preventDefault(); const ok = await join(); if (ok && dialog === 'join') close();}}>{liteQr && !error ? <p className="text-sm">{t('Your table QR connects you directly. No code is needed.')}</p> : <><p className="text-sm mb-3">{t('Enter the table code from your waiter. Cafe QR codes can connect directly.')}</p><label className="block text-sm font-semibold">{t('Table code')}<input inputMode="numeric" autoComplete="off" maxLength={6} className="border rounded-lg p-3 block w-full mt-1 bg-white" value={pin} onChange={e => setPin(e.target.value.replace(/\D/g,''))} /></label></>}<button disabled={busy} className="mt-3 bg-[#214f40] text-white rounded-lg p-3 w-full">{busy ? t('Connecting...') : liteQr && !error && dialog === 'cart' ? t('Connect to send your order') : t('Connect')}</button></form>}
      {dialog === 'modifiers' && selected && <><DishDetails item={selected} saved={favorites.includes(selected.id)} onSave={()=>favorite(selected.id)} name={displayName(selected)}/>{selected.modifiers?.length>0&&<p className="text-sm text-slate-500 mb-1 mt-4">{t('Customize your dish')}</p>}{(selected.modifiers||[]).map(choice => <label className="flex gap-3 py-3 border-b" key={choice}><input type="checkbox" checked={modifiers.includes(choice)} onChange={() => setModifiers(current => current.includes(choice) ? current.filter(x => x !== choice) : [...current,choice])} />{getTranslatedModifier(choice,lang)}</label>)}<label className="block text-sm font-semibold mt-4">{t('Anything else for the kitchen? (optional)')}<textarea rows={2} maxLength={NOTE_LIMIT} dir="auto" className="border rounded-lg p-3 block w-full mt-1 bg-white font-normal text-base" placeholder={t('For example: no onions, less spicy')} value={note} onChange={e => setNote(e.target.value)} /></label><NoteChips value={note} onChange={setNote} limit={NOTE_LIMIT} label={t('Quick notes')} translate={t} exclude={selected.modifiers||[]}/><div className="guest-dialog-qty"><span>{t('Quantity')}</span><div className="guest-stepper" role="group" aria-label={t('Quantity')}><button type="button" disabled={dishQty<=1} onClick={()=>setDishQty(q=>Math.max(1,q-1))} aria-label={t('Fewer')}><Minus size={16}/></button><output aria-live="polite">{dishQty}</output><button type="button" disabled={dishQty>=Math.min(selected.stock_count-(qtyByItem[selected.id]||0),allowed(selected))} onClick={()=>setDishQty(q=>q+1)} aria-label={t('More')}><Plus size={16}/></button></div></div>{dishQty>=allowed(selected)&&<p className="guest-limit">{t(LIMIT_TEXT)}</p>}<button disabled={config.subscription_status==='SUSPENDED'||!selected.is_available||selected.stock_count-(qtyByItem[selected.id]||0)<=0} className="bg-[#214f40] text-white rounded-xl p-3 min-h-12 w-full mt-4 font-semibold disabled:bg-slate-300" onClick={() => {add(selected,modifiers,note,dishQty);close();}}>{dishQty>1?t('Add {count} for {price}',{count:dishQty,price:currency(selected.price*dishQty)}):t('Add for {price}',{price:currency(selected.price)})}</button></>}
      {dialog === 'cart' && <>{!lines.length && <p className="py-4 text-slate-600">{t('Your cart is empty. Add a dish from the menu to get started.')}</p>}{lines.map(line => <div key={line.key} className="py-4 border-b"><div className="flex justify-between gap-3"><div><strong>{displayName(line.item)||t('Unavailable dish')}</strong><p className="text-xs text-slate-500">{line.modifiers.map(m=>getTranslatedModifier(m,lang)).join(', ')}</p><p className="text-sm">{currency((line.item?.price || 0)*line.qty)}</p></div><div className="flex gap-3 items-center"><button aria-label={t('Remove one {name}',{name:displayName(line.item)})} className="p-2 border rounded-lg" onClick={() => adjust(line.key,-1)}><Minus className="h-4 w-4" /></button><span>{line.qty}</span><button aria-label={t('Add one {name}',{name:displayName(line.item)})} disabled={!line.item?.is_available || qtyByItem[line.itemId] >= line.item.stock_count || allowed(line.item) <= 0} className="p-2 border rounded-lg disabled:opacity-30" onClick={() => adjust(line.key,1)}><Plus className="h-4 w-4" /></button></div></div><input aria-label={t('Note for the kitchen for {name}',{name:displayName(line.item)})} dir="auto" maxLength={NOTE_LIMIT} className="border rounded-lg px-3 py-2 block w-full mt-3 bg-white text-base" placeholder={t('Note for the kitchen (optional)')} value={line.note || ''} onChange={e => setLineNote(line.key, e.target.value)} /><NoteChips value={line.note || ''} onChange={value => setLineNote(line.key, value)} limit={NOTE_LIMIT} label={t('Quick notes')} translate={t} exclude={line.item?.modifiers||[]}/>{line.item&&line.modifiers.some(choice=>!line.item.modifiers?.includes(choice))&&<p className="text-red-700 text-sm mt-2">{t('Dish options changed. Refresh the menu before ordering.')}</p>}{(!line.item?.is_available || qtyByItem[line.itemId] > line.item?.stock_count) && <p className="text-red-700 text-sm mt-2">{t('Availability changed. Reduce or remove this dish.')}</p>}</div>)}<p className="flex justify-between font-bold text-lg mt-5"><span>{t('Items subtotal')}</span><span>{currency(subtotal)}</span></p><p className="text-xs text-slate-500 my-3">{t('Tax: cash {cash}%, card {card}%. Service charge: {service}%. Final bill is shown at checkout.',{cash:config.cash_tax_rate||0,card:config.card_tax_rate||0,service:config.service_charge_rate||0})}</p>{lines.some(line=>line.item&&allowed(line.item)<=0)&&<p className="guest-limit">{t(LIMIT_TEXT)}</p>}{paused&&<p className="guest-limit">{t('Ordering from this table is paused. Please ask your waiter.')}</p>}<button disabled={busy || invalidCart || tooMany || paused || !cart.length || !verified || connectionError || config.subscription_status === 'SUSPENDED'} onClick={submit} className="bg-[#214f40] text-white rounded-xl p-4 w-full disabled:bg-slate-300">{busy ? t('Sending your order...') : t('Send order to kitchen')}</button></>}
      {dialog === 'status' && <>{orders.length === 0 && <p>{t('No orders yet. Browse the menu to get started.')}</p>}{orders.map(order => <article key={order.id} className="mb-4 p-4 bg-slate-50 rounded-xl"><div className="flex justify-between"><strong>{t('Round #{id}',{id:order.id})}</strong><span className="text-sm text-orange-700">{t(label[order.status])}</span></div><ul className={`mt-3 ${order.status==='CANCELLED'?'line-through text-slate-500':''} text-sm space-y-1`}>{order.items.map((item,index) => <li key={index}>{item.qty} × {item.name}{item.note && <small className="block text-slate-500" dir="auto">{t('Note')}: {item.note}</small>}</li>)}</ul></article>)}{orders.length > 0 && <div className="border-t pt-4 space-y-2"><p className="flex justify-between"><span>{t('Subtotal')}</span><strong>{currency(billSubtotal)}</strong></p><p className="flex justify-between"><span>{t('Service charge ({rate}%)',{rate:config.service_charge_rate||0})}</span><span>{currency(service)}</span></p><p className="flex justify-between gap-3"><span>{t('Estimated cash total:')}</span><strong>{currency(cashTotal)}</strong></p><p className="flex justify-between gap-3"><span>{t('Estimated card total:')}</span><strong>{currency(cardTotal)}</strong></p><label className="block pt-3">{t('Split estimate between')}<input aria-label={t('Number of diners')} type="number" min="1" max="100" value={diners} onChange={e => setDiners(Math.min(100,Math.max(1,Number(e.target.value)||1)))} className="border rounded p-2 mx-2 w-20" />{t('people')}</label><p className="text-sm text-slate-500">{t('{amount} each using the cash estimate. Ask your cashier to arrange payment.',{amount:currency(cashTotal/diners)})}</p></div>}<div className="flex gap-2 mt-5"><button disabled={busy} className="p-3 min-h-12 rounded-lg border flex-1 disabled:opacity-60" onClick={() => requestHelp('NEEDS_WATER')}>{t('Water, please')}</button><button disabled={busy} className="p-3 min-h-12 rounded-lg bg-[#214f40] text-white font-semibold flex-1 disabled:opacity-60" onClick={() => requestHelp('BILL_REQUESTED')}>{t('Request bill')}</button></div></>}
      {dialog === 'receipt' && receipt && <><h3 className="font-bold text-xl">{receipt.restaurant_name}</h3><p className="text-xs text-slate-500 mt-1">{receipt.receipt_id}</p>{receipt.orders.flatMap(order => order.items).map((item,index) => <p className="flex justify-between py-2 border-b text-sm" key={index}><span>{item.qty} × {item.name}</span><span>{currency(item.price*item.qty)}</span></p>)}<p className="mt-4">{t('Tax:')} {currency(receipt.tax_amount)}</p><p>{t('Service:')} {currency(receipt.service_charge_amount)}</p><p className="font-bold text-xl mt-3">{t('Paid {amount} / {method}',{amount:currency(receipt.total_amount),method:t(receipt.payment_method)})}</p><p className="text-sm text-slate-500 mt-3">{t('Thank you. We hope to see you again soon.')}</p></>}
      {dialog === 'feedback' && <form onSubmit={async e => {e.preventDefault();setBusy(true);try {await api.post('/public/feedback',{rating,comment});setFeedbackSent(true);close();showToast(t('Thank you. Your feedback helps the restaurant improve.'));await refreshState();}catch(e){setError(translateGuestError(e.message,lang));}finally{setBusy(false);}}}><label className="block">{t('Your experience')}<select className="block border rounded-lg p-3 w-full mt-2" value={rating} onChange={e => setRating(Number(e.target.value))}>{[5,4,3,2,1].map(n => <option key={n} value={n}>{n} / 5 {n === 5 ? t('Wonderful') : n === 1 ? t('Needs improvement') : ''}</option>)}</select></label><label className="block mt-4">{t('Anything we could do better?')}<textarea maxLength={1000} rows={3} className="block border rounded-lg p-3 w-full mt-2" value={comment} onChange={e => setComment(e.target.value)} /></label><p className="text-xs text-slate-500 my-3">{t('Shared privately with the restaurant team.')}</p><button disabled={busy} className="bg-[#214f40] text-white p-3 w-full rounded-lg">{t('Send feedback')}</button></form>}
    </Dialog>}
  </div>;
}
// Photo, description, portion, diet and allergens, shown when a guest taps a dish.
function DishDetails({item,name,saved,onSave}) {
  const {lang}=useDineSync();
  const t=(text,params)=>translateGuest(text,lang,params);
  const description=lang==='ur'?(item.description_ur||item.description):item.description;
  const portion=lang==='ur'?(item.portion_ur||item.portion):item.portion;
  const allergens=(item.allergens||[]).filter(a=>a.trim());
  return <div className="guest-details">
    {item.image_url&&<div className="guest-details-photo"><DishImage item={item} eager/></div>}
    <div className="guest-details-price"><strong>{currency(item.price)}</strong><button type="button" className={`guest-details-save ${saved?'is-saved':''}`} onClick={onSave} aria-pressed={saved} aria-label={t(saved?'Remove {name} as favorite':'Save {name} as favorite',{name})}><Heart size={19} fill={saved?'currentColor':'none'}/></button></div>
    {(!item.is_available||!item.stock_count)&&<p className="guest-allergens">{t('Sold out for now')}</p>}
    {description&&<p dir="auto">{description}</p>}
    {portion&&<p className="guest-dish-note">{t('Portion')}: {portion}</p>}
    {item.dietary_tags?.length>0&&<div className="guest-dietary">{item.dietary_tags.map(tag=><span key={tag}>{t(tag)}</span>)}</div>}
    {allergens.length>0&&<p className="guest-allergens">{t('Contains')}: {allergens.map(a=>t(a)).join(', ')}</p>}
  </div>;
}
function DishImage({item,eager=false}) {
  const {lang}=useDineSync();
  const t=text=>translateGuest(text,lang);
  const [failed,setFailed]=useState(false);
  if (!item?.image_url||failed) return <div className="guest-image-fallback"><ChefHat size={36} strokeWidth={1}/><span>{t('Something delicious')}</span></div>;
  return <img src={item.image_url} alt={item.name} loading={eager?'eager':'lazy'} decoding="async" onError={()=>setFailed(true)}/>;
}
