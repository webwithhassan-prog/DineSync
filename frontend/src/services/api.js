import axios from 'axios';

export const getRestaurant = () => {
  const selected = new URLSearchParams(window.location.search).get('restaurant');
  if (selected) sessionStorage.setItem('active_restaurant', selected);
  return selected || sessionStorage.getItem('active_restaurant') || (window.location.pathname.startsWith('/table/') ? null : readRemembered()?.restaurant) || 'main';
};
// The sign-in code last used here, so staff type it only once per device.
const CODE = 'dinesync_restaurant_code';
export const savedCode = () => { try { return localStorage.getItem(CODE) || ''; } catch { return ''; } };
const saveCode = code => { try { if (code) localStorage.setItem(CODE, code); else localStorage.removeItem(CODE); } catch { /* Device storage may be disabled. */ } };
// Staff sign-in. Kept for this tab, or for this device when "Keep me signed in" is ticked.
// A remembered sign-in belongs to one restaurant and is ignored for any other.
const REMEMBERED = 'dinesync_staff';
function readRemembered() { try { return JSON.parse(localStorage.getItem(REMEMBERED)); } catch { return null; } }
const remembered = () => { const saved = readRemembered(); return saved?.token && saved.restaurant === getRestaurant() ? saved : null; };
export const staffToken = () => sessionStorage.getItem('dinesync_token') || remembered()?.token || '';
export const saveStaff = (data) => {
  const { token, ...user } = data;
  sessionStorage.setItem('active_restaurant', data.restaurant); saveCode(data.restaurant_code);
  sessionStorage.setItem('dinesync_token', token); sessionStorage.setItem('dinesync_user', JSON.stringify(user));
  try {
    if (data.remembered) localStorage.setItem(REMEMBERED, JSON.stringify({ token, user, restaurant: data.restaurant }));
    else localStorage.removeItem(REMEMBERED);
  } catch { /* Device storage may be disabled; the sign-in still works in this tab. */ }
};
export const clearStaff = () => {
  const token = staffToken();
  sessionStorage.removeItem('dinesync_token'); sessionStorage.removeItem('dinesync_user');
  if (readRemembered()?.token === token) localStorage.removeItem(REMEMBERED);
};
export const scopedKey = (key) => `${getRestaurant()}:${key}`;
const guestToken = (table) => sessionStorage.getItem(scopedKey(`guest_token_${table}`)) || '';
export const staffUser = () => { try { return JSON.parse(sessionStorage.getItem('dinesync_user')) || remembered()?.user || null; } catch { return null; } };

// Work out the API host so it works on localhost and over Wi-Fi.
const getApiBaseUrl = () => {
  const configured = import.meta.env.VITE_API_URL;
  if (configured) return (/^https?:\/\//.test(configured) ? configured : `https://${configured}`).replace(/\/$/, '');
  const url = new URL(window.location.origin);
  url.port = '8000';
  return url.origin;
};

export const getWsUrl = () => {
  const url = new URL(`${getApiBaseUrl()}/ws`, window.location.origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.searchParams.set('restaurant', getRestaurant());
  return url.href;
};

const api = axios.create({
  baseURL: getApiBaseUrl(),
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  config.headers['X-Restaurant'] = config.url.startsWith('/developer') ? 'main' : getRestaurant();
  const token = staffToken();
  if (token && !window.location.pathname.startsWith('/table/')) config.headers.Authorization = `Bearer ${token}`;
  const table = config.url.match(/\/tables\/(\d+)/)?.[1] || window.location.pathname.match(/^\/table\/(\d+)/)?.[1];
  if (table) config.headers['X-Guest-Token'] = guestToken(table);
  return config;
});
api.interceptors.response.use(response => response, error => {
  const detail = error.response?.data?.detail;
  // Say which field a validation message is about.
  if (Array.isArray(detail)) error.response.data.detail = detail.map(x => {
    const field = Array.isArray(x.loc) ? x.loc[x.loc.length - 1] : '';
    return typeof field === 'string' && field && field !== 'body' ? `${field.replace(/_/g, ' ')}: ${x.msg}` : x.msg;
  }).join('; ');
  if (error.response?.data?.detail) error.message = error.response.data.detail;
  // No reply (Wi-Fi drop or timeout): replace the raw "Network Error".
  if (!error.response && error.code !== 'ERR_CANCELED') error.message = 'No connection to the restaurant. Check your Wi-Fi and try again.';
  if (error.response?.status === 401 && error.config?.url !== '/auth/login') {
    clearStaff();
    window.dispatchEvent(new Event('dinesync-auth'));
  }
  return Promise.reject(error);
});

export const fetchState = async () => {
  const table = window.location.pathname.match(/^\/table\/(\d+)/)?.[1];
  if (!table && !staffToken()) return { tables: [], menu_items: [], active_sessions: [], active_orders: [], notifications: [], daily_stats: {} };
  const res = table ? await api.get('/public/state', { params: { table_number: table }, headers: { 'X-Guest-Token': guestToken(table) } }) : await api.get('/state');
  return res.data;
};

export const openTable = async (tableNumber) => {
  const res = await api.post(`/tables/${tableNumber}/open`);
  return res.data;
};

export const verifyPin = async (tableNumber, pin = '', qrToken = '') => {
  const res = await api.post(`/tables/${tableNumber}/verify-pin`, { pin, qr_token: qrToken });
  if (res.data.guest_token) sessionStorage.setItem(scopedKey(`guest_token_${tableNumber}`), res.data.guest_token);
  return res.data;
};

export const triggerAlert = async (tableNumber, alertType) => {
  const res = await api.post(`/tables/${tableNumber}/alert`, { alert_type: alertType });
  return res.data;
};

export const clearAlert = async (tableNumber) => {
  const res = await api.post(`/tables/${tableNumber}/clear-alert`);
  return res.data;
};

export const createOrder = async (tableNumber, payload) => {
  const storageKey = scopedKey(`pending_order_${tableNumber}_${payload.ordered_by || 'GUEST'}`);
  const previousKey = scopedKey(`pending_order_${tableNumber}`);
  // Send only what was ordered; the server sets the prices.
  const intent = value => JSON.stringify({ ordered_by: value.ordered_by || 'GUEST', items: value.items.map(item => ({ item_id: item.item_id, qty: item.qty, modifiers: [...new Set(item.modifiers || [])].sort(), ...((item.note || '').trim() ? { note: item.note.trim() } : {}) })) });
  const fingerprint = intent(payload);
  let pending;
  try {
    pending = JSON.parse(sessionStorage.getItem(storageKey));
    if (!pending) {
      const previous = JSON.parse(sessionStorage.getItem(previousKey));
      if (previous && (JSON.parse(previous.fingerprint).ordered_by || 'GUEST') === (payload.ordered_by || 'GUEST')) {
        pending = previous;
        sessionStorage.setItem(storageKey, JSON.stringify(pending));
        sessionStorage.removeItem(previousKey);
      }
    }
    if (pending) {
      if (typeof pending.id !== 'string' || pending.id.length < 16 || pending.id.length > 100) throw new Error('Invalid pending order');
      intent(pending.payload || JSON.parse(pending.fingerprint));
    }
  } catch { pending = null; }
  if (pending && intent(pending.payload || JSON.parse(pending.fingerprint)) !== fingerprint) {
    const error = new Error('Your previous order still needs confirmation. Its cart has been restored; retry it before adding more.');
    error.pending_order = pending.payload || JSON.parse(pending.fingerprint);
    throw error;
  }
  if (!pending) {
    pending = { fingerprint, payload, id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}-${Math.random()}` };
    sessionStorage.setItem(storageKey, JSON.stringify(pending));
  }
  let res;
  try { res = await api.post(`/tables/${tableNumber}/orders`, { ...payload, request_id: pending.id }); }
  catch (error) {
    // Keep unclear failures pending; clear rejections can be edited.
    if ([400,404,409,422,429].includes(error.response?.status)) sessionStorage.removeItem(storageKey);
    throw error;
  }
  sessionStorage.removeItem(storageKey);
  if (res.data.guest_token) sessionStorage.setItem(scopedKey(`guest_token_${tableNumber}`), res.data.guest_token);
  return res.data;
};

export const updateOrderStatus = async (orderId, newStatus) => {
  const res = await api.patch(`/orders/${orderId}/status`, { status: newStatus });
  return res.data;
};

export const approveOrder = async (orderId) => (await api.post(`/orders/${orderId}/approve`)).data;
export const cancelOrder = async (orderId) => (await api.post(`/orders/${orderId}/cancel`)).data;
export const blockTable = async (tableNumber, blocked) => (await api.post(`/tables/${tableNumber}/block`, { blocked })).data;
export const changePassword = async (current, next) => (await api.post('/auth/password', { current_password: current, new_password: next })).data;

export const toggleMenuItem = async (itemId) => {
  const res = await api.patch(`/menu/${itemId}/toggle`);
  return res.data;
};

export const restockMenuItem = async (itemId, qty = 15) => {
  const res = await api.post(`/menu/${itemId}/restock`, { qty });
  return res.data;
};

export const createMenuItem = async (itemData) => {
  const res = await api.post('/menu', itemData);
  return res.data;
};

export const updateMenuItem = async (itemId, itemData) => {
  const res = await api.put(`/menu/${itemId}`, itemData);
  return res.data;
};

export const deleteMenuItem = async (itemId) => {
  const res = await api.delete(`/menu/${itemId}`);
  return res.data;
};

export const checkoutTable = async (tableNumber, paymentMethod, overrideTaxRate = null, sessionId) => {
  if (!sessionId) throw new Error("Refresh this table before checkout");
  const payload = { payment_method: paymentMethod, expected_session_id: sessionId };
  if (overrideTaxRate !== null && overrideTaxRate !== undefined) {
    payload.override_tax_rate = parseFloat(overrideTaxRate);
  }
  const res = await api.post(`/tables/${tableNumber}/checkout`, payload);
  return res.data;
};

export const updateSubscriptionTier = async (tier) => {
  const res = await api.patch('/config/tier', { tier });
  return res.data;
};

export const updateTaxConfig = async (taxData) => {
  const res = await api.patch('/config/tax', taxData);
  return res.data;
};

export const updatePreferences = async (prefs) => {
  const res = await api.patch('/config/preferences', prefs);
  return res.data;
};

// Tables
export const createTable = async (data) => {
  const res = await api.post('/tables', data);
  return res.data;
};

export const updateTable = async (tableNumber, data) => {
  const res = await api.put(`/tables/${tableNumber}`, data);
  return res.data;
};

export const deleteTable = async (tableNumber) => {
  const res = await api.delete(`/tables/${tableNumber}`);
  return res.data;
};

export const markNotificationRead = async (id) => {
  const res = await api.patch(`/notifications/${id}/read`);
  return res.data;
};

export const markAllNotificationsRead = async () => {
  const res = await api.post('/notifications/read-all');
  return res.data;
};

export const clearNotificationHistory = async () => {
  const res = await api.delete('/notifications');
  return res.data;
};

export default api;

