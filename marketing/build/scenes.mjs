// All words shown in the two videos. Edit here, then run compose.mjs and render.mjs again.
// en = English headline, ur = Urdu line under it, note = small English helper line (setup guide only),
// shot = file name in ./captures (without .png), secs = how long the scene stays on screen.

export const CONTACT_EN = 'Ask for a demo today';
export const CONTACT_UR = 'آج ہی ڈیمو کے لیے رابطہ کریں';
// Shown on the closing screen of both videos. Set number to '' to hide the whole block.
export const CONTACT = { label: 'WhatsApp', labelUr: 'واٹس ایپ', number: '0325-4794440', name: 'Creative Sites' };
export const PRICES = [
  { plan: 'Lite', price: '2,500', fit: 'Cafés and counter service', fitUr: 'کیفے اور کاؤنٹر سروس' },
  { plan: 'Pro', price: '5,500', fit: 'Full table service', fitUr: 'مکمل ٹیبل سروس' },
  { plan: 'Enterprise', price: '9,500', fit: 'Large floors, kitchen stations', fitUr: 'بڑے ہال اور کچن اسٹیشن' },
];

export const ad = [
  { card: 'title', en: 'From table to kitchen to cashier.', ur: 'میز سے کچن اور کیشیئر تک، ایک ہی نظام', sub: 'QR ordering  ·  Kitchen screen  ·  Cashier', secs: 3.6 },
  { shot: 'guest-home', en: 'Guests scan the table QR', ur: 'مہمان میز کا QR اسکین کرتے ہیں', secs: 3.4 },
  { shot: 'guest-menu-urdu', en: 'Your menu in English and Urdu', ur: 'آپ کا مینو انگریزی اور اردو میں', secs: 3.4 },
  { shot: 'guest-cart', en: 'They order from their own phone', ur: 'مہمان اپنے فون سے آرڈر کرتے ہیں', secs: 3.4 },
  { shot: 'kitchen', en: 'The kitchen sees it right away', ur: 'آرڈر فوراً کچن کی اسکرین پر', secs: 3.4 },
  { shot: 'guest-ready', en: 'Guests follow their order', ur: 'مہمان اپنے آرڈر کی پیش رفت دیکھتے ہیں', secs: 3.4 },
  { shot: 'cashier-bill', en: 'One clear bill at the cashier', ur: 'کیشیئر پر ایک واضح بل', secs: 3.4 },
  { shot: 'receipt', en: 'A receipt saved for every table', ur: 'ہر میز کی رسید محفوظ', secs: 3.2 },
  { card: 'pricing', en: 'From PKR 2,500 a month', ur: 'ماہانہ 2,500 روپے سے شروع', secs: 4.6 },
  { card: 'end', en: CONTACT_EN, ur: CONTACT_UR, sub: 'QR ordering for your restaurant', secs: 4.2 },
];

export const guide = [
  { card: 'title', en: 'Setup guide', ur: 'سیٹ اپ گائیڈ', sub: 'From your first sign-in to your first order', secs: 4 },
  { shot: 'signin', en: 'Sign in with your own account', ur: 'اپنے اکاؤنٹ سے سائن اِن کریں', note: 'Open your workspace link. Every person has their own username and password.' },
  { shot: 'setup', en: 'Open Manage, then Setup', ur: 'مینیج میں جا کر سیٹ اپ کھولیں', note: 'Five guided steps: Restaurant, Menu, Tables, Team and Start service.' },
  { shot: 'menu-catalog', en: 'Add your dishes', ur: 'اپنے پکوان شامل کریں', note: 'Enter the name, category, price and portions. Add an Urdu name and your own photo.' },
  { shot: 'tables', en: 'Add your tables', ur: 'اپنی میزیں شامل کریں', note: 'Use the same numbers as the signs on your real tables.' },
  { shot: 'staff', en: 'Give each person a sign-in', ur: 'ہر فرد کو الگ سائن اِن دیں', note: 'Admin, Waiter and Kitchen each see only their own screen.' },
  { shot: 'qr', en: 'Print a QR for every table', ur: 'ہر میز کا QR پرنٹ کریں', note: 'On restaurant Wi-Fi, the host is the Wi-Fi address of the computer running DineSync.' },
  { shot: 'floor', en: 'Open the table', ur: 'میز کھولیں', note: 'The waiter opens the table when guests sit down. Its QR then accepts orders.' },
  { shot: 'guest-home', en: 'Guests scan the QR', ur: 'مہمان QR اسکین کرتے ہیں', note: 'The menu opens in the phone browser. There is no app to install.' },
  { shot: 'guest-options', en: 'They pick dishes and options', ur: 'مہمان پکوان اور آپشن چنتے ہیں', note: 'Guests can switch between English and Urdu at any time.' },
  { shot: 'guest-code', en: 'They connect with one tap', ur: 'مہمان ایک ٹیپ سے منسلک ہو جاتے ہیں', note: 'No code to type. If you prefer a code, switch on “Guests need a table code” in Cashier, Tax & Settings.' },
  { shot: 'guest-status', en: 'The order goes to the kitchen', ur: 'آرڈر کچن کو چلا جاتا ہے', note: 'Guests see the order, the estimated bill and a button to ask for water or the bill.' },
  { shot: 'kitchen-cooking', en: 'Kitchen cooks, then marks it ready', ur: 'کچن پکاتا ہے، پھر تیار کا نشان لگاتا ہے', note: 'Tap Start Cooking, then Mark Food Ready. The waiter is told when it is ready.' },
  { shot: 'guest-ready', en: 'Guests see when food is ready', ur: 'مہمان دیکھتے ہیں کہ کھانا تیار ہے', note: 'The phone updates by itself. Nobody needs to refresh.' },
  { shot: 'cashier-bill', en: 'Take payment, then settle', ur: 'ادائیگی لیں، پھر میز بند کریں', note: 'Collect cash or use your card machine first. DineSync records the payment; it does not charge cards.' },
  { shot: 'receipt', en: 'Print or share the receipt', ur: 'رسید پرنٹ یا شیئر کریں', note: 'Every settled bill stays under Receipts, where refunds are also recorded.' },
  { shot: 'insights', en: 'Check your service each day', ur: 'روزانہ اپنی سروس کا جائزہ لیں', note: 'Manage, then Insights: waiting tickets, preparation times and unanswered requests.' },
  { shot: 'backups', en: 'Keep a backup', ur: 'بیک اپ محفوظ رکھیں', note: 'Manage, then Backups. Keep an extra copy on a separate drive.' },
  { card: 'end', en: 'You are ready for service', ur: 'آپ سروس کے لیے تیار ہیں', sub: 'Run one practice meal before your first guests.', secs: 5 },
];
export const GUIDE_SECS = 8;
