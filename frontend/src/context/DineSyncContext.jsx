import { serverDate } from '../utils/time';
import { staffUser, getRestaurant } from '../services/api';
import { useLocation } from 'react-router-dom';
import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import {
  fetchState,
  getWsUrl,
  updateSubscriptionTier,
  markNotificationRead,
  markAllNotificationsRead,
  clearNotificationHistory,
} from '../services/api';
import {
  playKitchenChime,
  playWaiterAlertChime,
  playSuccessChime,
  playDelayedAlertAlarm,
  isSoundMuted,
  toggleSoundMuted as toggleSoundMutedUtil,
} from '../utils/sound';
import { translations } from '../i18n/translations';
import { alertLabel } from '../utils/alerts';

// Waits between first-load retries while a sleeping server wakes up.
const WAKE_DELAYS = [2000, 3000, 4000, 5000, 6000, 8000];

const DineSyncContext = createContext(null);

export function DineSyncProvider({ children }) {
  const location = useLocation();
  const [state, setState] = useState({
    tables: [],
    active_sessions: [],
    active_orders: [],
    menu_items: [],
    daily_stats: { today_revenue: 0, total_orders: 0, active_tables: 0, top_selling_dishes: [] },
  });
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState(false);
  // True while the first load keeps retrying (a sleeping free server can take ~30-50s to wake).
  const [waking, setWaking] = useState(false);
  const [isWsConnected, setIsWsConnected] = useState(false);
  const [previewTable, setPreviewTable] = useState(2);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [receiptModalData, setReceiptModalData] = useState(null);
  const [isPricingModalOpen, setIsPricingModalOpen] = useState(false);
  const [toast, setToast] = useState(null); // { message, type: 'info'|'success'|'alert' }
  const [notifications, setNotifications] = useState([]);
  const [isNotificationDrawerOpen, setIsNotificationDrawerOpen] = useState(false);
  const [delayedItems, setDelayedItems] = useState([]);
  const lastDelayedRingRef = useRef(0);

  const showToast = useCallback((message, type = 'info') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3800);
  }, []);

  // Bilingual Language State ('en' | 'ur')
  const [lang, setLangState] = useState(() => {
    try {
      return localStorage.getItem('dinesync_lang') || 'en';
    } catch {
      return 'en';
    }
  });

  const setLang = useCallback((newLang) => {
    setLangState(newLang);
    try {
      localStorage.setItem('dinesync_lang', newLang);
    } catch {}
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'en' ? 'ur' : 'en');
  }, [lang, setLang]);

  useEffect(() => {
    const guest = location.pathname.startsWith('/table/');
    document.documentElement.lang = guest ? lang : 'en';
    document.documentElement.dir = guest && lang === 'ur' ? 'rtl' : 'ltr';
  }, [lang, location.pathname]);

  // Translation helper function
  const t = useCallback((key, params = {}) => {
    const dict = translations[lang] || translations.en;
    let str = dict[key] || translations.en[key] || key;
    if (typeof str === 'string') {
      Object.keys(params).forEach((p) => {
        str = str.replace(`{${p}}`, params[p]);
      });
    }
    return str;
  }, [lang]);

  // Master Sound Mute State
  const [soundMuted, setSoundMutedState] = useState(() => isSoundMuted());

  const toggleSoundMuted = useCallback(() => {
    const nextVal = toggleSoundMutedUtil();
    setSoundMutedState(nextVal);
    showToast(nextVal ? 'Sound FX Muted' : 'Sound FX Enabled', 'info');
    return nextVal;
  }, [showToast]);

  const wsRef = useRef(null);
  const reconnectTimeoutRef = useRef(null);
  const isFetchingRef = useRef(false);
  const loadedScopeRef = useRef(null);
  const wakeAttemptsRef = useRef(0);
  const wakeTimerRef = useRef(null);
  const pendingRefreshRef = useRef(false);
  const debouncedRefreshTimeoutRef = useRef(null);

  const previousSnapshotRef = useRef(null);
  const requestScope = () => `${window.location.pathname}${window.location.search}:${sessionStorage.getItem('dinesync_token') || ''}`;

  // Discard responses from a previous route or login session.
  // Merge overlapping refreshes (socket, polling, user).
  const refreshState = useCallback(async function refreshState() {
    if (isFetchingRef.current) {
      pendingRefreshRef.current = true;
      return;
    }
    isFetchingRef.current = true;
    const scope = requestScope();
    try {
      const data = await fetchState();
      if (scope !== requestScope()) { pendingRefreshRef.current = true; return; }
      const previous = previousSnapshotRef.current;
      const kitchen = window.location.pathname === '/kitchen';
      const floor = window.location.pathname === '/waiter';
      if (previous?.scope === scope && staffUser()) {
        if (kitchen && data.active_orders?.some(o => o.status === 'PENDING' && !previous.orders.has(o.id))) playKitchenChime();
        if (floor && (data.active_orders?.some(o => o.status === 'READY' && previous.orders.get(o.id) !== 'READY') || data.tables?.some(t => t.active_alert && previous.alerts.get(t.id) !== t.active_alert))) playWaiterAlertChime();
      }
      previousSnapshotRef.current = { scope, orders: new Map((data.active_orders || []).map(o => [o.id, o.status])), alerts: new Map((data.tables || []).map(t => [t.id, t.active_alert])) };
      setState(data);
      setConnectionError(false);
      loadedScopeRef.current = scope; wakeAttemptsRef.current = 0; setWaking(false);
      if (data.notifications) {
        setNotifications(data.notifications.slice(0, 100));
      }
      setLoading(false);
    } catch (err) {
      if (scope !== requestScope()) { pendingRefreshRef.current = true; return; }
      // First load with no reply or a 5xx: the server is probably waking up, so keep
      // the loading screen and retry (about a minute in all) before showing an error.
      const transient = !err.response || err.response.status >= 500;
      if (transient && loadedScopeRef.current !== scope && wakeAttemptsRef.current < WAKE_DELAYS.length) {
        const delay = WAKE_DELAYS[wakeAttemptsRef.current++];
        setWaking(true);
        clearTimeout(wakeTimerRef.current);
        wakeTimerRef.current = setTimeout(refreshState, delay);
        return;
      }
      setWaking(false);
      // "Not found" is a real answer, so no offline banner.
      setConnectionError(err.response?.status !== 404);
      console.error("Failed to fetch state:", err);
      setLoading(false);
    } finally {
      isFetchingRef.current = false;
      if (pendingRefreshRef.current) {
        pendingRefreshRef.current = false;
        setTimeout(refreshState, 60);
      }
    }
  }, []);

  useEffect(() => {
    setState({ tables: [], menu_items: [], active_orders: [], active_sessions: [], daily_stats: {} });
    setNotifications([]); setLoading(true);
    clearTimeout(wakeTimerRef.current); wakeAttemptsRef.current = 0; setWaking(false);
    refreshState();
  }, [location.pathname, location.search, refreshState]);
  useEffect(() => {
    const timer = setInterval(refreshState, 15000);
    window.addEventListener('online', refreshState);
    window.addEventListener('dinesync-auth', refreshState);
    return () => { clearInterval(timer); window.removeEventListener('online', refreshState); window.removeEventListener('dinesync-auth', refreshState); };
  }, [refreshState]);

  // Small random delay so screens don't all refresh at once.
  const triggerDebouncedRefresh = useCallback(() => {
    if (debouncedRefreshTimeoutRef.current) {
      clearTimeout(debouncedRefreshTimeoutRef.current);
    }
    const jitter = 30 + Math.floor(Math.random() * 60);
    debouncedRefreshTimeoutRef.current = setTimeout(() => {
      refreshState();
    }, jitter);
  }, [refreshState]);

  const markAsRead = useCallback(async (id) => {
    try {
      await markNotificationRead(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    } catch (e) {
      console.error(e);
    }
  }, []);

  const markAllAsRead = useCallback(async () => {
    try {
      await markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      showToast('All notifications marked as read', 'info');
    } catch (e) {
      console.error(e);
    }
  }, [showToast]);

  const clearAllNotifications = useCallback(async () => {
    try {
      await clearNotificationHistory();
      setNotifications([]);
      showToast('Notification activity cleared', 'info');
    } catch (e) {
      console.error(e);
    }
  }, [showToast]);

  // Ring if something waits too long (1-2 min).
  useEffect(() => {
    const checkDelay = () => {
      if (!['/kitchen', '/waiter'].includes(location.pathname) || !staffUser()) { setDelayedItems([]); return; }
      const now = Date.now();
      const delayed = [];

      // 1. Unattended guest table alerts
      (location.pathname === '/waiter' ? state.tables || [] : []).forEach((t) => {
        if (t.active_alert) {
          delayed.push({
            id: `alert-${t.table_number}`,
            type: 'TABLE_ALERT',
            table_number: t.table_number,
            title: `Table ${t.table_number} is waiting`,
            detail: `${alertLabel(t.active_alert)}, not answered yet`,
          });
        }
      });

      // 2. Kitchen tickets in PENDING or COOKING for > 120s (2 mins)
      (location.pathname === '/kitchen' ? state.active_orders || [] : []).forEach((o) => {
        if (o.status === 'PENDING' || o.status === 'COOKING') {
          const createdMs = o.created_at ? serverDate(o.created_at).getTime() : now;
          const elapsedSec = Math.floor((now - createdMs) / 1000);
          if (elapsedSec >= 120) {
            delayed.push({
              id: `order-${o.id}`,
              type: 'KITCHEN_DELAY',
              table_number: o.table_number,
              order_id: o.id,
              elapsed_sec: elapsedSec,
              title: `Table ${o.table_number} Ticket #${o.id} Delayed`,
              detail: `Order waiting for ${Math.floor(elapsedSec / 60)}m ${elapsedSec % 60}s!`,
            });
          }
        }
      });

      setDelayedItems(delayed);

      // Ring periodic alarm every 35s if delayed items exist
      if (delayed.length > 0 && !isSoundMuted()) {
        if (now - lastDelayedRingRef.current > 35000) {
          lastDelayedRingRef.current = now;
          playDelayedAlertAlarm();
          const onFloor = location.pathname === '/waiter';
          const noun = onFloor ? ['table is', 'tables are'] : ['order is', 'orders are'];
          const what = onFloor ? 'waiting for staff' : 'taking longer than usual';
          showToast(`${delayed.length} ${delayed.length === 1 ? noun[0] : noun[1]} ${what}`, 'alert');
        }
      }
    };

    checkDelay();
    const interval = setInterval(checkDelay, 8000);
    return () => clearInterval(interval);
  }, [state.tables, state.active_orders, showToast, location.pathname]);

  const changeTier = useCallback(async (newTier) => {
    try {
      await updateSubscriptionTier(newTier);
      showToast(`Switched SaaS Tier to ${newTier}! All connected screens updated in real time.`, 'success');
      playSuccessChime();
      await refreshState();
    } catch (err) {
      console.error("Failed to switch SaaS tier:", err);
      showToast(`Failed to switch tier: ${err.message}`, 'alert');
    }
  }, [refreshState, showToast]);

  const restaurant = getRestaurant();
  // WebSocket connection with automatic reconnect
  useEffect(() => {
    refreshState();

    let disposed = false;
    let reconnectAttempts = 0;
    const connectWs = () => {
      if (disposed) return;
      const wsUrl = getWsUrl();
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        reconnectAttempts = 0;
        refreshState();
        setIsWsConnected(true);
      };



      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.event === 'STATE_UPDATED') {
            triggerDebouncedRefresh();

          }
        } catch (e) {
          console.error("WebSocket message parse error:", e);
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        setIsWsConnected(false);
        reconnectAttempts = Math.min(reconnectAttempts + 1, 6);
        // Back off with jitter so devices don't all reconnect at once.
        const delay = Math.min(12000, 1500 * reconnectAttempts + Math.floor(Math.random() * 2000));
        reconnectTimeoutRef.current = setTimeout(connectWs, delay);
      };

      ws.onerror = (err) => {
        console.warn("WebSocket error:", err);
        ws.close();
      };
    };

    connectWs();

    // Heartbeat ping interval
    const pingInterval = setInterval(() => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send("ping");
      }
    }, 15000);

    return () => {
      disposed = true;
      clearInterval(pingInterval);
      clearTimeout(debouncedRefreshTimeoutRef.current);
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [refreshState, triggerDebouncedRefresh, restaurant]);

  const currentTier = state?.config?.subscription_tier || 'ENTERPRISE';
  const unreadNotificationCount = notifications.filter((n) => !n.is_read).length;

  return (
    <DineSyncContext.Provider
      value={{
        state,
        loading,
        connectionError,
        waking,
        isWsConnected,
        refreshState,
        previewTable,
        setPreviewTable,
        isQrModalOpen,
        setIsQrModalOpen,
        receiptModalData,
        setReceiptModalData,
        isPricingModalOpen,
        setIsPricingModalOpen,
        currentTier,
        changeTier,
        toast,
        showToast,
        lang,
        setLang,
        toggleLang,
        t,
        soundMuted,
        toggleSoundMuted,
        notifications,
        unreadNotificationCount,
        isNotificationDrawerOpen,
        setIsNotificationDrawerOpen,
        markAsRead,
        markAllAsRead,
        clearAllNotifications,
        delayedItems,
      }}
    >
      {children}
    </DineSyncContext.Provider>
  );
}

export const useDineSync = () => {
  const context = useContext(DineSyncContext);
  if (!context) {
    throw new Error("useDineSync must be used within a DineSyncProvider");
  }
  return context;
};
