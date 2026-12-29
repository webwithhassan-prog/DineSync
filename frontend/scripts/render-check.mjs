// Renders real components with sample data (no sockets, no live restaurant).
import assert from 'node:assert/strict';
import path from 'node:path';
import {readFile,readdir,writeFile} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'vite';
import react from '@vitejs/plugin-react';
import {normalizeCart,restoreCart,cartKey} from '../src/utils/cart.js';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
async function snapshot(name,markup,lang='en'){
 if(!process.argv.includes('--snapshots'))return;
 const cssFile=(await readdir(path.join(root,'dist/assets'))).find(f=>f.endsWith('.css'));
 const css=await readFile(path.join(root,'dist/assets',cssFile),'utf8');
 await writeFile(path.join(root,'.render-check',`${name}.html`),`<!doctype html><html lang="${lang}" dir="${lang==='ur'?'rtl':'ltr'}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>DineSync layout test</title><style>${css}</style><body><div style="background:#213e32;color:white;padding:8px;text-align:center;font:12px sans-serif">DineSync layout review — sample data, static controls</div>${markup}</body></html>`);
}
const storage=()=>{const values=new Map();return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key),clear:()=>values.clear()};};
globalThis.localStorage=storage();globalThis.sessionStorage=storage();
globalThis.window={location:new URL('http://localhost:5173/table/1?restaurant=main'),localStorage,sessionStorage};
await build({root,configFile:false,logLevel:'error',plugins:[{name:'test-context',enforce:'pre',resolveId(id){if(id.endsWith('/context/DineSyncContext'))return path.join(root,'scripts/context-fixture.js');}},react()],build:{ssr:path.join(root,'scripts/render-entry.jsx'),outDir:'.render-check',emptyOutDir:false,rollupOptions:{output:{entryFileNames:'entry.mjs'}}}});
const rendered=await import(pathToFileURL(path.join(root,'.render-check/entry.mjs')).href);
const dish={id:1,name:'Test meal',name_ur:'آزمائشی کھانا',category:'Mains',price:150,image_url:'',stock_count:10,is_available:true,modifiers:[],description:'A meal for one',description_ur:'ایک فرد کے لیے کھانا',portion:'One serving',portion_ur:'ایک حصہ',dietary_tags:['Vegetarian'],allergens:['Milk']};
const fixture={lang:'en',loading:false,connectionError:false,showToast(){},refreshState(){},toggleLang(){},toggleSoundMuted(){},setIsQrModalOpen(){},isWsConnected:true,state:{tables:[{id:1,table_number:1,capacity:4,status:'OCCUPIED'}],menu_items:[dish],active_orders:[],guest_verified:false,config:{restaurant_name:'Test Restaurant',owner_name:'Owner',owner_phone:'',cash_tax_rate:0,card_tax_rate:0,service_charge_rate:0,subscription_status:'ACTIVE'},loyalty:{enabled:true,target:5,reward:'Tea',reward_ur:'چائے'}}};
globalThis.__dinesyncFixture=fixture;
let checks=0;
const check=(value,message)=>{assert.ok(value,message);checks++;};
const publicHome=rendered.ownerPage('/?restaurant=restaurant-8&qr=private-example');
check(publicHome.includes('A screen for every role') && publicHome.includes('Example order from table to checkout'),'The public home must explain the service');
check(['15,000','162,000','Save 10%'].every(price=>publicHome.includes(price)),'Show the monthly and yearly price');
check(publicHome.includes('href="/staff?restaurant=restaurant-8"') && !publicHome.includes('private-example'),'Public links keep restaurant scope without carrying table credentials');
check(!publicHome.includes('href="/table/'),'A general visitor must not be assigned a random table');
const ownerGuide=rendered.ownerPage('/guide?restaurant=restaurant-8');
check(ownerGuide.includes('section=Setup&amp;restaurant=restaurant-8'),'Guided setup keeps the selected restaurant');
check(ownerGuide.includes('download="DineSync-Owner-Guide.md"'),'Owners can keep an offline copy of the guide');
check(ownerGuide.includes('id="when-something-goes-wrong"')&&ownerGuide.includes('id="checkout-receipts-and-refunds"'),'The guide must cover checkout and recovery');
const guideTargets=[...ownerGuide.matchAll(/href="#([^"]+)"/g)].map(match=>match[1]);
check(guideTargets.length>=11&&guideTargets.every(id=>ownerGuide.includes(`id="${id}"`)),'Every chapter link must reach an actual guide section');
let html=rendered.guest();
check(html.includes('Test meal')&&html.includes('A meal for one'),'Guest menu must show authored details');
check(html.includes('Join rewards')&&html.includes('anonymous usage counts'),'Optional rewards and analytics must be visible');
check(!html.includes('checked=""'),'New guests must not be opted into consent choices');
localStorage.setItem('main:cart_1',JSON.stringify({at:Date.now(),items:[{key:'1:',itemId:1,qty:2,modifiers:[]}]}));
html=rendered.guest();check(html.includes('PKR 300')&&html.includes('Review your order'),'A restored cart must render the correct total');
await snapshot('guest-en',html);
fixture.lang='ur';html=rendered.guest();
check(html.includes('dir="rtl"')&&html.includes('lang="ur"'),'Urdu must declare its language and direction');
check(!html.includes('>Favorites '),'The favorites control must use the selected language');
check(html.includes('آزمائشی کھانا')&&html.includes('ایک فرد کے لیے کھانا'),'Authored Urdu details must render');
check(html.includes('آرڈر دیکھیں')&&!html.includes('Review your order'),'Urdu controls must be translated');
check(!html.includes('{target}')&&!html.includes('{count}'),'Translated values must be interpolated');
await snapshot('guest-ur',html,'ur');
// Phone order limits, a stopped table and a cancelled order.
fixture.lang='en';fixture.state.tables[0].guest_orders_blocked=true;
check(rendered.guest().includes('Ordering from this table is paused'),'Guests must see that phone orders are stopped');
fixture.state.tables[0].guest_orders_blocked=false;
check(!rendered.guest().includes('Ordering from this table is paused'),'An open table must not show the paused message');
fixture.lang='ur';
for(const text of ['Waiting for your waiter to confirm','Cancelled by the restaurant','This is a large order, so your waiter will confirm it first.','This is the most you can order from your phone at once. Ask your waiter for more.'])check(Object.hasOwn(rendered.ur,text),`Missing Urdu copy: ${text}`);
for(const [text,number] of [['You can order up to 12 of one dish at a time. Please ask your waiter for more.','12'],['You can order up to 30 items at a time. Please ask your waiter for more.','30']]){const said=rendered.translateGuestError(text,'ur');check(said!==text&&said.includes(number)&&!said.includes('{n}'),'Limit messages must be translated with their number');}
fixture.state.receipt={total_amount:300,receipt_id:'TEST-1',restaurant_name:'Test Restaurant',payment_method:'CASH',orders:[]};
html=rendered.guest();check(html.includes('رسید دیکھیں'),'Settled guests must be able to open their receipt');
fixture.state.tables=[];fixture.connectionError=true;html=rendered.guest();
check(html.includes('آپ کی میز نہیں کھل سکی'),'Disconnected guests must get a readable recovery state');
fixture.state.tables=[{id:1,table_number:1,capacity:4}];fixture.lang='en';fixture.connectionError=false;
check(rendered.setup().includes('Save &amp; continue'),'Setup must render its first action');
await snapshot('setup',`<main class="ds-page">${rendered.setup()}</main>`);
check(rendered.details().includes('Portion / serving size'),'Dish details must handle an empty form');
sessionStorage.setItem('dinesync_user',JSON.stringify({username:'owner',name:'Owner',role:'ADMIN'}));
check(rendered.navigation().includes('Change your password'),'Staff must be able to change their own password');
check(rendered.navigation().includes('Restaurant setup'),'Owners must be able to find setup');
sessionStorage.setItem('dinesync_user',JSON.stringify({username:'waiter',name:'Waiter',role:'WAITER'}));
check(rendered.navigation().includes('href="/rewards"'),'Waiters must be able to find guest rewards');
check(rendered.access('/rewards').includes('Workspace permitted'),'Waiters must be allowed to fulfil rewards');
check(!rendered.access('/manage').includes('Workspace permitted'),'Waiters must not open owner management');
sessionStorage.setItem('dinesync_user',JSON.stringify({username:'kitchen',name:'Kitchen',role:'KITCHEN'}));
check(!rendered.access('/rewards').includes('Workspace permitted'),'Kitchen staff must not open rewards');
localStorage.setItem('main:cart_1',JSON.stringify({at:Date.now(),items:[null,{itemId:1,qty:-1},{itemId:1,qty:2,modifiers:null}]}));
check(rendered.guest().includes('PKR 300'),'A malformed stored cart must recover valid lines without crashing');
check(restoreCart({at:0,items:[{itemId:1,qty:1}]}).length===0,'Expired carts must not be restored');
check(restoreCart({at:Date.now()+100000,items:[{itemId:1,qty:1}]}).length===0,'Invalid future-dated carts must not be restored');
check(normalizeCart([{itemId:1,qty:1,modifiers:'bad'}]).length===0,'Malformed customizations must not reach the order form');
check(cartKey(1,['a|b'])!==cartKey(1,['a','b']),'Different customizations must stay separate in the cart');

// Simulate an order that was accepted but whose reply got lost.
const requests=[];
let fail=true;
rendered.api.defaults.adapter=async config=>{
 requests.push(JSON.parse(config.data));
 if(fail)throw new Error('Simulated lost response');
 return {data:{order:{id:7}},status:200,statusText:'OK',headers:{},config};
};
const payload={ordered_by:'GUEST',journey_id:'consented-journey-123456789',items:[{item_id:1,name:'Test meal',price:150,qty:1,modifiers:[]}]};
// A missing reply shows guest-friendly text, not the raw library error.
await assert.rejects(rendered.createOrder(1,payload),/No connection to the restaurant\. Check your Wi-Fi and try again\./);checks++;
check(rendered.ur['No connection to the restaurant. Check your Wi-Fi and try again.']?.includes('وائی فائی'),'The lost-connection warning needs its own Urdu wording');
const changed={...payload,items:[{...payload.items[0],qty:2}]};
await assert.rejects(rendered.createOrder(1,changed),error=>error.pending_order?.items[0].qty===1);checks++;
check(requests.length===1,'An edited unconfirmed order must not send a second order');
fail=false;
await rendered.createOrder(1,{...payload,journey_id:undefined,items:[{...payload.items[0],name:'Renamed meal',price:175}]});
check(requests[0].request_id===requests[1].request_id,'Consent and menu-price changes must preserve the pending order ID');
await rendered.createOrder(1,payload);
check(requests[2].request_id!==requests[1].request_id,'A new order after confirmation must get its own ID');
for(const file of ['src/views/CustomerView.jsx','src/components/GuestRewards.jsx']){
 const source=await readFile(path.join(root,file),'utf8');
 const keys=[...source.matchAll(/\bt\((['"])([^'"\n]+)\1/g)].map(m=>m[2]);
 for(const key of keys)check(Object.hasOwn(rendered.ur,key),`Missing Urdu copy: ${key}`);
}
console.log(`PASS: ${checks} rendering, translation, cart recovery and order retry checks (no live data or browser).`);
