import {useEffect, useState} from 'react';
import {useLocation} from 'react-router-dom';
import {ArrowRight, ArrowUpRight, BarChart3, Bell, BookOpen, Building2, Check, ChefHat, DatabaseBackup, Download, Gift, Languages, Laptop, MessageCircle, MessageSquareText, Plus, Printer, QrCode, ReceiptText, RefreshCw, ShieldCheck, Smartphone, Tablet, Timer, UserRound, Wifi} from 'lucide-react';
import {LogoMark} from '../components/Ui';
import guideText from '../content/DineSync-Owner-Guide.md?raw';
import guideFile from '../content/DineSync-Owner-Guide.md?url&no-inline';
import './owner.css';

const chapters = guideText.trim().split(/^## /m).slice(1).map(part => {
  const [title, ...lines] = part.trim().split(/\r?\n/);
  return {title, id: title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, ''), blocks: lines.join('\n').trim().split(/\n\s*\n/)};
});

// One package. Yearly is 12 x 15,000 less 10%.
const prices = [
  {name: 'Monthly', price: '15,000', per: 'month', text: 'Pay month by month.'},
  {name: 'Yearly', price: '162,000', per: 'year', text: 'One payment for 12 months. You save PKR 18,000, so it works out at PKR 13,500 a month.', save: 'Save 10%'},
];
const included = [
  'QR menu for guests in English and Urdu', 'Menu designs and printed menus', 'Waiter ordering and live floor plan',
  'Kitchen screen with station filters', 'Cashier, receipts and refunds', 'Table QR code printing',
  'Protection from spam orders', 'Guest feedback and reward stamps', 'Daily insights and activity history',
  'Separate sign-ins for your team', 'Automatic backups', 'Works on phones, tablets and computers',
];

// Sales contact on the public pages (wa.me needs the number without + or 0).
const CONTACT = {name: 'Creative Sites', display: '0325-4794440', whatsapp: '923254794440'};
const whatsappLink = `https://wa.me/${CONTACT.whatsapp}?text=${encodeURIComponent('Hi, I would like a DineSync demo for my restaurant.')}`;
const priceLink = name => `https://wa.me/${CONTACT.whatsapp}?text=${encodeURIComponent(`Hi, I would like DineSync for my restaurant (${name.toLowerCase()} payment).`)}`;

const mealSteps = [
  {Icon: UserRound, who: 'Waiter', title: 'Open the table', text: 'When guests sit down, the waiter taps “Open table” on the Floor screen. Its QR code now accepts orders.'},
  {Icon: QrCode, who: 'Guest', title: 'Scan and browse', text: 'Guests point their phone camera at the table QR. The menu opens in the browser, in English or Urdu. Nothing to install.'},
  {Icon: MessageSquareText, who: 'Guest', title: 'Order with notes', text: 'They pick dishes and options, add a note such as “no onions”, and send. The waiter can also take the order on their own phone.'},
  {Icon: ChefHat, who: 'Kitchen', title: 'Cook and mark ready', text: 'The ticket appears on the kitchen screen at once. The cook taps Start cooking, then Ready; the waiter and the guest both see it.'},
  {Icon: ReceiptText, who: 'Cashier', title: 'Settle and keep the receipt', text: 'The cashier takes cash or uses the card machine, records the payment and closes the table. The receipt is saved to print or share.'},
];

const roles = [
  {Icon: Smartphone, title: 'Guests', text: 'Menu with photos, prices, portions and allergens; favourites; kitchen notes; order tracking; call the waiter, ask for water or the bill; receipt and private feedback.'},
  {Icon: UserRound, title: 'Waiters', text: 'Live floor of every table, open tables, take orders at the table, see food that is ready, answer guest requests, give out rewards.'},
  {Icon: ChefHat, title: 'Kitchen', text: 'Tickets in order of arrival with options and notes, a timer on each, station filters, sold-out switch and restock.'},
  {Icon: ReceiptText, title: 'Cashier', text: 'One clear bill per table with tax and service charge, cash or card machine, printable 80 mm receipt, WhatsApp share, refunds.'},
  {Icon: BarChart3, title: 'Owner', text: 'Guided setup, menu and staff management, daily insights on preparation and response times, feedback, activity history, backups.'},
  {Icon: Building2, title: 'Several branches', text: 'One sign-in manages many restaurants. Each has its own menu, team and records, and nothing is shared between them.'},
];

const features = [
  {Icon: Languages, title: 'English and Urdu', text: 'Guests switch language with one tap. Urdu reads right to left with your own Urdu dish names.'},
  {Icon: RefreshCw, title: 'Live on every screen', text: 'Orders, ready food and requests update by themselves. Nobody needs to refresh.'},
  {Icon: ShieldCheck, title: 'Prices you control', text: 'Prices, stock and options are checked by the server, so a phone cannot change a bill.'},
  {Icon: Wifi, title: 'Safe when Wi-Fi drops', text: 'An interrupted order is kept and retried, never sent twice to the kitchen.'},
  {Icon: Gift, title: 'Optional rewards', text: 'Stamp cards for returning guests, with a reward your team chooses. Off until you switch it on.'},
  {Icon: DatabaseBackup, title: 'Automatic backups', text: 'A checked copy of each restaurant about every six hours, with a one-click restore test.'},
];

const setupSteps = [
  ['Sign in', 'Use the workspace link and the account your administrator gives you.'],
  ['Add your restaurant details', 'Name, owner, tax and service charge, in Manage → Setup.'],
  ['Add your dishes', 'Name, category, price and portions. Add a photo, options and Urdu names.'],
  ['Add your tables', 'Use the same numbers as the signs on your real tables.'],
  ['Give each person a sign-in', 'Separate accounts for admin, waiters and kitchen.'],
  ['Print the table QR codes', 'From the Table QR button. Put the right code on each table.'],
  ['Run one practice meal', 'Order from a phone, cook it, settle it and print the receipt before real guests arrive.'],
];

const needs = [
  {Icon: Laptop, title: 'One computer or a hosted server', text: 'Runs DineSync. On restaurant Wi-Fi, keep it switched on and awake during service.'},
  {Icon: Wifi, title: 'Wi-Fi or internet', text: 'Phones and tablets must reach that computer, or the hosted address.'},
  {Icon: Smartphone, title: 'Staff phones', text: 'Any recent phone with a browser for waiters. No app to install.'},
  {Icon: Tablet, title: 'Kitchen screen (recommended)', text: 'A tablet or spare phone mounted in the kitchen, with sound on.'},
  {Icon: Printer, title: 'Receipt printer (optional)', text: 'An 80 mm thermal printer connected to the cashier computer.'},
];

const faqs = [
  ['Do guests need to download an app?', 'No. The table QR opens the menu in the phone’s normal browser.'],
  ['Does DineSync take card payments?', 'It records cash and card-machine payments. Cards are charged on your own card machine; DineSync does not charge cards itself.'],
  ['Does it need the internet?', 'It needs a network. It can run on your restaurant Wi-Fi from one computer, or online from a hosted server.'],
  ['What happens if the Wi-Fi drops while a guest is ordering?', 'The guest sees a warning and the cart is kept. When they try again the same order is sent once, never twice.'],
  ['Do guests need a table code?', 'Not by default: once a waiter opens the table, its QR is enough. You can switch on “Guests need a table code” in Manage → Settings, or let guests open a free table themselves by scanning.'],
  ['Can guests change prices or order to another table?', 'No. The server checks every price, and a guest can only join a table that staff have opened.'],
  ['Can a waiter see sales or change the menu?', 'No. Each person signs in with their own account and sees only the screens for their role.'],
  ['What if the computer breaks?', 'Automatic backups are kept on that computer. For real protection, ask your administrator to set up a copy on a separate drive or online storage.'],
  ['Which languages are supported?', 'Guest screens in English and Urdu. Staff screens are in English.'],
  ['Can I manage more than one branch?', 'Yes. One administrator account manages many restaurants, each with its own records.'],
  ['What do I need to start?', 'A computer or hosted server, Wi-Fi, a phone for each waiter, and ideally a kitchen tablet and receipt printer.'],
];

const facts = [
  {Icon: Smartphone, text: 'No app for guests to install'},
  {Icon: Languages, text: 'Menu in English and Urdu'},
  {Icon: Wifi, text: 'Runs on your restaurant Wi-Fi'},
  {Icon: ReceiptText, text: 'PKR 15,000 a month, everything included'},
];

// Small drawings of the staff screens (not live data).
function KitchenPreview() {
  const tickets = [['Table 1', 'Cooking', '6 min', ['2 × Chicken Biryani', '1 × Raita']], ['Table 3', 'New', '1 min', ['1 × Mutton Karahi', '4 × Naan']], ['Table 4', 'Ready', '12 min', ['1 × Tikka Boti']]];
  return <div className="op-mini op-mini-kitchen" aria-hidden="true">{tickets.map(([table, state, time, lines]) => <div key={table} data-state={state.toLowerCase()}>
    <header><strong>{table}</strong><span>{time}</span></header><ul>{lines.map(l => <li key={l}>{l}</li>)}</ul><em>{state}</em></div>)}</div>;
}

function FloorPreview() {
  const tables = [['1', 'cooking'], ['2', 'free'], ['3', 'new'], ['4', 'ready'], ['5', 'free'], ['6', 'bill'], ['7', 'water'], ['8', 'free']];
  const legend = [['ready', 'Food ready'], ['bill', 'Bill requested'], ['water', 'Needs water']];
  return <div className="op-mini op-mini-floor" aria-hidden="true"><div className="op-mini-tables">{tables.map(([n, state]) => <span key={n} data-state={state}>{n}</span>)}</div>
    <p>{legend.map(([state, label]) => <span key={state} data-legend={state}><i/>{label}</span>)}</p></div>;
}

function formatText(line) {
  return line.split(/(\*\*[^*]+\*\*)/g).map((part, i) => part.startsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : part);
}

function GuideBlock({text}) {
  const lines = text.split('\n');
  const numbered = /^\d+\. /.test(lines[0]);
  if (numbered || lines[0].startsWith('- ')) {
    const List = numbered ? 'ol' : 'ul';
    return <List>{lines.map(line => <li key={line}>{formatText(line.replace(/^(?:\d+\.|-) /, ''))}</li>)}</List>;
  }
  return <p>{formatText(text)}</p>;
}

const photo = id => `https://images.unsplash.com/photo-${id}?w=160&h=160&auto=format&fit=crop&q=70`;
// The same dishes and prices as the demo restaurant menu.
const sceneDishes = [
  {name: 'Chicken Biryani', note: 'Mains · serves 1', price: 890, qty: 2, img: photo('1589302168068-964664d93dc0')},
  {name: 'Chicken Tikka Boti', note: 'BBQ · 8 pieces', price: 980, qty: 1, img: photo('1599487488170-d11ec9c172f0')},
  {name: 'Mutton Karahi', note: 'Mains · half kg', price: 2650, qty: 0, img: photo('1565557623262-b51c2513a641')},
];
const sceneTotal = sceneDishes.reduce((sum, d) => sum + d.price * d.qty, 0);
const pkr = n => 'PKR ' + n.toLocaleString('en-US');
const sceneStages = [
  {name: 'Table', who: 'Guest orders from the table QR', bar: 'Send to kitchen', ticket: 'New order', note: null},
  {name: 'Kitchen', who: 'Kitchen cooks and marks it ready', bar: 'Sent · being cooked', ticket: 'Ready to serve', note: 'Table 4 · Food is ready'},
  {name: 'Cashier', who: 'Cashier settles one clear bill', bar: 'Bill paid · thank you', ticket: 'Paid in cash', note: 'Table 4 · Receipt saved'},
];

function HeroScene() {
  const [step, setStep] = useState(0);
  const [held, setHeld] = useState(false);
  const [chosen, setChosen] = useState(false);
  useEffect(() => {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (still || held || chosen) return undefined;
    const timer = setInterval(() => setStep(s => (s + 1) % sceneStages.length), 4200);
    return () => clearInterval(timer);
  }, [held, chosen]);
  const stage = sceneStages[step];
  const items = sceneDishes.reduce((sum, d) => sum + d.qty, 0);
  return <section className="op-scene" data-step={step} aria-label="Example order from table to checkout"
    onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
    <div className="op-scene-stage">
      <div className="op-phone">
        <div className="op-phone-top"><span className="op-phone-mark"><LogoMark size={14} accent="#e08a55"/></span><div><strong>DineSync Grill &amp; Café</strong><small>Table 4 · English | اردو</small></div></div>
        <div className="op-phone-chips" aria-hidden="true"><span className="is-on">Mains</span><span>BBQ</span><span>Drinks</span><span>Desserts</span></div>
        <ul className="op-phone-menu">{sceneDishes.map(d => <li key={d.name}>
          <img src={d.img} alt="" width="56" height="56" loading="eager" decoding="async"/>
          <div><strong>{d.name}</strong><small>{d.note}</small><b>{pkr(d.price)}</b></div>
          {d.qty ? <span className="op-qty" aria-label={`${d.qty} in order`}>{d.qty}</span> : <span className="op-add" aria-hidden="true"><Plus size={14}/></span>}
        </li>)}</ul>
        <div className="op-phone-bar" aria-live="polite"><span>{items} items · {pkr(sceneTotal)}</span><b>{stage.bar}</b></div>
      </div>
      <div className="op-ticket" aria-hidden="true">
        <div className="op-ticket-type">{step === 2 ? <ReceiptText size={15}/> : <ChefHat size={15}/>}<span>{step === 2 ? 'Receipt' : 'Kitchen ticket #014'}</span></div>
        <div className="op-ticket-title"><strong>Table 04</strong><span className="op-ticket-status">{stage.ticket}</span></div>
        <ul>{sceneDishes.filter(d => d.qty).map(d => <li key={d.name}><span>{d.qty} × {d.name}</span><b>{step === 2 ? pkr(d.price * d.qty) : 'Grill'}</b></li>)}</ul>
        <div className="op-ticket-foot"><span>{step === 2 ? 'Total' : <><Timer size={12}/> 6 min</>}</span><b>{step === 2 ? pkr(sceneTotal) : `${items} items`}</b></div>
      </div>
      {stage.note && <div className="op-scene-note" key={stage.note}><Bell size={15}/>{stage.note}</div>}
    </div>
    <div className="op-scene-controls">
      <p aria-live="polite"><span>{step + 1}/3</span>{stage.who}</p>
      <div className="op-example-tabs" role="group" aria-label="Show a service stage">{sceneStages.map((s, index) => <button type="button" key={s.name} aria-pressed={index === step} onClick={() => { setStep(index); setChosen(true); }}>{s.name}</button>)}</div>
    </div>
  </section>;
}

function ContactButton({light = false}) {
  return <a className={`op-button op-button-whatsapp${light ? ' op-button-light' : ''}`} href={whatsappLink} target="_blank" rel="noopener noreferrer"><MessageCircle size={17}/>WhatsApp {CONTACT.display}</a>;
}

function OwnerHome({url}) {
  return <>
    <section className="op-hero">
      <div className="op-intro"><p className="op-kicker">QR ordering for restaurants in Pakistan</p><h1>From table<br/><em>to kitchen.</em></h1><p className="op-lede">Guests order from their own phone, the kitchen sees the ticket at once, and the cashier closes the table with one clear bill. Your whole team works from the same live screen.</p>
        <div className="op-actions"><ContactButton/><a className="op-text-link" href="#how-it-works">See how it works <ArrowRight size={16}/></a></div>
      </div>
      <HeroScene/>
    </section>
    <ul className="op-facts" aria-label="At a glance">{facts.map(({Icon, text}) => <li key={text}><Icon size={18}/>{text}</li>)}</ul>

    <section className="op-section" id="how-it-works" aria-labelledby="how-title">
      <div className="op-section-heading"><p className="op-kicker">How it works</p><h2 id="how-title">One meal, five steps.</h2><p>This is what happens at every table, from the moment guests sit down to the moment they pay.</p></div>
      <ol className="op-timeline">{mealSteps.map(({Icon, who, title, text}, index) => <li key={title} data-who={who.toLowerCase()}><span className="op-step-number" aria-hidden="true">{index + 1}</span><p className="op-step-who"><Icon size={14}/>{who}</p><h3>{title}</h3><p>{text}</p></li>)}</ol>
    </section>

    <section className="op-band" id="benefits" aria-labelledby="benefit-title">
      <div className="op-section-heading"><p className="op-kicker">A screen for every role</p><h2 id="benefit-title">Everyone in the restaurant, on the same live service.</h2><p>Each person signs in with their own account and sees only what their job needs.</p></div>
      <div className="op-bento">
        <article className="op-bento-wide"><div><ChefHat/><h3>Kitchen</h3><p>{roles[2].text}</p></div><KitchenPreview/></article>
        <article className="op-bento-wide"><div><UserRound/><h3>Waiters</h3><p>{roles[1].text}</p></div><FloorPreview/></article>
        {[roles[0], roles[3], roles[4], roles[5]].map(({Icon, title, text}) => <article key={title}><Icon/><h3>{title}</h3><p>{text}</p></article>)}
      </div>
    </section>

    <section className="op-section" id="features" aria-labelledby="features-title">
      <div className="op-section-heading"><p className="op-kicker">Built for real service</p><h2 id="features-title">The details that matter on a busy night.</h2></div>
      <div className="op-feature-grid">{features.map(({Icon, title, text}) => <article key={title}><Icon/><div><h3>{title}</h3><p>{text}</p></div></article>)}</div>
    </section>

    <section className="op-section" id="get-started" aria-labelledby="start-title">
      <div className="op-start">
        <div className="op-section-heading"><p className="op-kicker">Getting started</p><h2 id="start-title">Ready for service in an afternoon.</h2><p>Manage → Setup walks you through the first five steps on screen. The owner’s guide explains every one in detail.</p>
          <div className="op-actions"><a className="op-button" href={url('/guide')}><BookOpen size={17}/>Read the owner’s guide</a><a className="op-text-link" href={url('/manage', {section: 'Setup'})}>Open guided setup <ArrowUpRight size={16}/></a></div></div>
        <ol className="op-checklist">{setupSteps.map(([title, text]) => <li key={title}><strong>{title}</strong><span>{text}</span></li>)}</ol>
      </div>
    </section>

    <section className="op-section" id="what-you-need" aria-labelledby="need-title">
      <div className="op-section-heading"><p className="op-kicker">Equipment</p><h2 id="need-title">What you need.</h2><p>Most restaurants already have everything except, perhaps, a kitchen tablet.</p></div>
      <div className="op-need-grid">{needs.map(({Icon, title, text}) => <article key={title}><Icon/><h3>{title}</h3><p>{text}</p></article>)}</div>
    </section>

    <section className="op-section op-pricing" id="pricing" aria-labelledby="pricing-title"><div className="op-section-heading"><p className="op-kicker">Pricing</p><h2 id="pricing-title">One package. Everything included.</h2><p>The price is per restaurant, in Pakistani rupees. Pay by the month, or pay for a year and save 10%.</p></div>
      <div className="op-plan-grid">{prices.map(({name, price, per, text, save}) => <article className="op-plan" key={name}><h3>{name}{save && <span className="op-save">{save}</span>}</h3><div className="op-price"><span>PKR</span> {price}<small> / {per}</small></div><p>{text}</p><a className={`op-button op-plan-button${save ? ' op-button-light' : ''}`} href={priceLink(name)} target="_blank" rel="noopener noreferrer" aria-label={`Ask about ${name.toLowerCase()} payment on WhatsApp`}><MessageCircle size={17}/>Ask about {name.toLowerCase()}</a></article>)}</div>
      <div className="op-included"><h3>Included with both</h3><ul>{included.map(item => <li key={item}><Check size={16}/>{item}</li>)}</ul></div>
    </section>

    <section className="op-section op-faq-wrap" id="faq" aria-labelledby="faq-title">
      <div className="op-section-heading"><p className="op-kicker">Questions</p><h2 id="faq-title">Frequently asked questions.</h2><p>Something else on your mind? Ask on WhatsApp and you will get a straight answer.</p></div>
      <div className="op-faq">{faqs.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div>
    </section>

    <section className="op-cta" id="contact" aria-labelledby="contact-title"><span className="op-cta-mark" aria-hidden="true"><LogoMark size={280} accent="#e08a55"/></span>
      <div><p className="op-kicker">Free demo</p><h2 id="contact-title">See it in your restaurant.</h2><p>Ask {CONTACT.name} for a free demo on your own phone, or read the owner’s guide first.</p></div>
      <div className="op-band-actions"><ContactButton light/><a className="op-text-link" href={url('/guide')}>Open the guide <ArrowRight size={16}/></a></div></section>
  </>;
}

function OwnerGuide({url}) {
  return <>
    <div className="op-guide-intro"><p className="op-kicker">Restaurant handbook</p><h1>The owner’s <em>guide.</em></h1><p className="op-lede">Set up your restaurant and team and take your first table from QR scan to receipt.</p><div className="op-actions"><a className="op-button" href={url('/manage', {section:'Setup'})}>Open guided setup <ArrowUpRight size={17}/></a><a className="op-text-link" href={guideFile} download="DineSync-Owner-Guide.md"><Download size={16}/>Download guide</a></div></div>
    <div className="op-guide-layout"><nav className="op-contents" aria-label="Guide contents"><h2>In this guide</h2>{chapters.map(chapter => <a key={chapter.id} href={'#'+chapter.id}>{chapter.title}</a>)}</nav>
      <div className="op-chapters">{chapters.map(chapter => <section id={chapter.id} key={chapter.id}><h2>{chapter.title}</h2>{chapter.blocks.map(block => <GuideBlock key={block} text={block}/>)}</section>)}</div>
    </div>
  </>;
}

export default function OwnerPages({guide = false}) {
  const {search, hash} = useLocation();
  const restaurant = new URLSearchParams(search).get('restaurant');
  const url = (path, params = {}, anchor = '') => {
    const query = new URLSearchParams(params);
    if (restaurant) query.set('restaurant', restaurant);
    return path + (query.size ? '?' + query.toString() : '') + anchor;
  };
  useEffect(() => {
    const previousTitle = document.title;
    document.title = guide ? 'Owner’s guide | DineSync' : 'DineSync | Restaurant management, pricing and guide';
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
    return () => { document.title = previousTitle; };
  }, [guide, hash]);
  return <div className="op"><a className="ds-skip-link" href="#owner-main">Skip to content</a>
    <header className="op-header"><div className="op-wrap op-header-inner"><a className="op-brand" aria-label="DineSync home" href={url('/')}><span><LogoMark size={22}/></span><b>Dine<em>Sync</em></b></a><nav aria-label="Public navigation"><a href={url('/', {}, '#how-it-works')}>How it works</a><a href={url('/', {}, '#pricing')}>Pricing</a><a href={url('/', {}, '#faq')}>FAQ</a><a aria-current={guide ? 'page' : undefined} href={url('/guide')}>Guide</a></nav><a className="op-login" href={url('/staff')}>Staff sign in <ArrowUpRight size={15}/></a></div></header>
    <main className="op-wrap" id="owner-main" tabIndex={-1}>{guide ? <OwnerGuide url={url}/> : <OwnerHome url={url}/>}</main>
    <footer className="op-footer"><div className="op-wrap"><span className="op-footer-brand"><LogoMark size={18} accent="#b2643c"/>DineSync</span><div className="op-footer-links"><a href={whatsappLink} target="_blank" rel="noopener noreferrer"><MessageCircle size={14}/>{CONTACT.name} · {CONTACT.display}</a><a href={url('/guide', {}, '#table-qr-codes-and-guest-ordering')}>Guest ordering guide <ArrowUpRight size={14}/></a><a href={url('/staff')}>Staff sign in <ArrowUpRight size={14}/></a></div></div></footer>
  </div>;
}
