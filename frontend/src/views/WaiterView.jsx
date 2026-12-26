import { scopedKey } from '../services/api';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  Plus,
  X,
  Map,
  LayoutGrid,
  RotateCcw,
  Zap,
  Lock,
  Search,
  Coffee,
  ListChecks,
} from 'lucide-react';
import { useDineSync } from '../context/DineSyncContext';
import { openTable, clearAlert, createOrder } from '../services/api';
import { triggerHapticLight, triggerHapticFeedback } from '../utils/haptics';
import { alertLabel } from '../utils/alerts';
import NoteChips from '../components/NoteChips';
import Dialog from '../components/Dialog';
import { PhoneOrdersToggle, TableOrderList } from '../components/TableOrders';
import { liveOrders, waitingOrders } from '../utils/orders';

// Tables without a saved spot go in rows of four.
const FLOOR_COLUMNS = 4;
const defaultPosition = (index) => ({ x: 20 + (index % FLOOR_COLUMNS) * 200, y: 30 + Math.floor(index / FLOOR_COLUMNS) * 260 });
const FLOOR_KEY = 'dinesync_floor_positions_v2';

// A large guest order is waiting for a yes or no.
function WaitingOrders({ count, onOpen }) {
  return (
    <div className="mb-2 p-1.5 pl-2 rounded-lg bg-amber-100 border border-amber-300 text-amber-950 text-xs font-semibold flex items-center justify-between gap-2">
      <span>{count === 1 ? 'Large order' : `${count} large orders`}</span>
      <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(); }} className="px-2.5 min-h-9 rounded-lg bg-white border border-amber-300 font-bold">Check</button>
    </div>
  );
}

function OrdersButton({ table, onOpen }) {
  return (
    <button type="button" className="ds-table-icon" title="See orders" aria-label={`See orders for Table ${table.table_number}`} onClick={(e) => { e.stopPropagation(); onOpen(table.table_number); }}>
      <ListChecks size={16} />
    </button>
  );
}

export default function WaiterView() {
  const { state, refreshState, showToast, currentTier, changeTier, delayedItems } = useDineSync();
  const [ordersTableNumber, setOrdersTableNumber] = useState(null); // table whose orders are open for approving or cancelling
  const closeOrders = useCallback(() => setOrdersTableNumber(null), []);
  const ordersTable = state.tables.find((t) => t.table_number === ordersTableNumber);

  // View mode: 'FLOOR' (Enterprise) or 'GRID' (Pro and Enterprise)
  const [viewMode, setViewMode] = useState('GRID');

  useEffect(() => {
    if (currentTier === 'PRO' && viewMode === 'FLOOR') {
      setViewMode('GRID');
    }
  }, [currentTier, viewMode]);

  // Selected table for punching in waiter order
  const [selectedTableForOrder, setSelectedTableForOrder] = useState(null);
  const [waiterCart, setWaiterCart] = useState([]); // [{ item, qty, modifiers }]
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Drag-and-drop table positions state
  const [positions, setPositions] = useState(() => {
    try {
      const saved = localStorage.getItem(scopedKey(FLOOR_KEY));
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const getTableCoordinates = useCallback((t) => {
    if (positions[t.table_number]) return positions[t.table_number];
    const sorted = [...(state.tables || [])].sort((a, b) => a.table_number - b.table_number);
    const index = sorted.findIndex((x) => x.table_number === t.table_number);
    return defaultPosition(index < 0 ? 0 : index);
  }, [positions, state.tables]);

  // Scalable canvas height based on table count and coordinates
  const canvasHeight = useMemo(() => {
    let maxY = 470;
    (state.tables || []).forEach((t) => {
      const coords = getTableCoordinates(t);
      if (coords && coords.y + 260 > maxY) {
        maxY = coords.y + 260;
      }
    });
    return maxY;
  }, [state.tables, getTableCoordinates]);

  const draggingRef = useRef(null);
  const floorPlanRef = useRef(null);

  // Save positions to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(scopedKey(FLOOR_KEY), JSON.stringify(positions));
    } catch (e) {
      console.warn('Could not save floor positions', e);
    }
  }, [positions]);

  const handleResetFloorLayout = () => {
    triggerHapticLight();
    setPositions({});
    showToast('Floor layout reset', 'info');
  };

  // Drag handlers
  const handleMouseDown = (e, tNum) => {
    if (e.target.closest('button')) return;
    const current = getTableCoordinates({ table_number: tNum });
    draggingRef.current = {
      tNum,
      startX: e.clientX,
      startY: e.clientY,
      initialX: current.x,
      initialY: current.y,
    };

    const handleMouseMove = (moveEvent) => {
      if (!draggingRef.current) return;
      const dx = moveEvent.clientX - draggingRef.current.startX;
      const dy = moveEvent.clientY - draggingRef.current.startY;
      const rawX = Math.max(10, Math.min(760, draggingRef.current.initialX + dx));
      const rawY = Math.max(10, Math.min(canvasHeight - 200, draggingRef.current.initialY + dy));
      const snappedX = Math.round(rawX / 20) * 20;
      const snappedY = Math.round(rawY / 20) * 20;

      setPositions((prev) => ({
        ...prev,
        [draggingRef.current.tNum]: { x: snappedX, y: snappedY },
      }));
    };

    const handleMouseUp = () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      if (draggingRef.current) {
        setPositions((latest) => {
          try {
            localStorage.setItem(scopedKey(FLOOR_KEY), JSON.stringify(latest));
          } catch {}
          return latest;
        });
      }
      draggingRef.current = null;
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  // Metrics
  const freeTablesCount = useMemo(() => state.tables.filter((t) => t.status === 'FREE').length, [state.tables]);
  const occupiedTablesCount = useMemo(() => state.tables.filter((t) => t.status !== 'FREE').length, [state.tables]);
  const activeAlertsCount = useMemo(() => {
    return state.tables.filter(
      (t) => t.active_alert || ['NEEDS_WATER', 'NEEDS_NAPKINS', 'NEEDS_WAITER', 'BILL_REQUESTED'].includes(t.status)
    ).length;
  }, [state.tables]);

  // Handle open table
  const handleOpenTable = async (tNum) => {
    triggerHapticFeedback('medium');
    try {
      const res = await openTable(tNum);
      showToast(`Table ${tNum} opened! Active PIN: ${res.active_pin}`, 'success');
      refreshState();
    } catch (err) {
      showToast(`Failed to open table: ${err.message}`, 'alert');
    }
  };

  // Handle clear alert
  const handleClearAlert = async (tNum) => {
    triggerHapticFeedback('light');
    try {
      await clearAlert(tNum);
      showToast(`Alert resolved for Table ${tNum}`, 'success');
      refreshState();
    } catch (err) {
      showToast(`Failed to clear alert: ${err.message}`, 'alert');
    }
  };

  // Order drawer
  const openOrderDrawer = (table) => {
    triggerHapticLight();
    setSelectedTableForOrder(table);
    setWaiterCart([]);
    setSelectedCategory('All');
    setSearchQuery('');
  };

  const addToWaiterCart = (item) => {
    triggerHapticLight();
    const existingIndex = waiterCart.findIndex((ci) => ci.item.id === item.id);
    if (existingIndex > -1) {
      const newCart = [...waiterCart];
      newCart[existingIndex].qty += 1;
      setWaiterCart(newCart);
    } else {
      setWaiterCart([...waiterCart, { item, qty: 1, modifiers: [] }]);
    }
  };

  const updateWaiterCartQty = (index, delta) => {
    triggerHapticLight();
    const newCart = [...waiterCart];
    newCart[index].qty += delta;
    if (newCart[index].qty <= 0) {
      newCart.splice(index, 1);
    }
    setWaiterCart(newCart);
  };

  const handlePunchOrder = async () => {
    if (!selectedTableForOrder || waiterCart.length === 0) return;
    setSubmitting(true);
    triggerHapticFeedback('medium');
    try {
      const itemsPayload = waiterCart.map((ci) => ({
        item_id: ci.item.id,
        name: ci.item.name,
        price: ci.item.price,
        qty: ci.qty,
        modifiers: ci.modifiers || [],
        note: (ci.note || '').trim(),
      }));

      await createOrder(selectedTableForOrder.table_number, {
        ordered_by: 'WAITER',
        items: itemsPayload,
      });

      showToast(`Order punched for Table ${selectedTableForOrder.table_number}!`, 'success');
      setSelectedTableForOrder(null);
      setWaiterCart([]);
      refreshState();
    } catch (err) {
      if (err.pending_order) setWaiterCart(err.pending_order.items.map(line=>({item:state.menu_items.find(item=>item.id===line.item_id)||{id:line.item_id,name:line.name,price:line.price},qty:line.qty,modifiers:line.modifiers||[],note:line.note||''})));
      showToast(`Order failed: ${err.message}`, 'alert');
    } finally {
      setSubmitting(false);
    }
  };

  const categories = ['All', 'Starters', 'Burgers', 'Mains', 'BBQ', 'Drinks', 'Desserts'];

  const filteredMenuItems = useMemo(() => {
    return state.menu_items.filter((item) => {
      const matchCat = selectedCategory === 'All' || item.category === selectedCategory;
      const matchQuery =
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.category.toLowerCase().includes(searchQuery.toLowerCase());
      return matchCat && matchQuery;
    });
  }, [state.menu_items, selectedCategory, searchQuery]);

  const waiterCartTotal = useMemo(() => {
    return waiterCart.reduce((sum, ci) => sum + ci.item.price * ci.qty, 0);
  }, [waiterCart]);

  return (
    <div className="ds-operational min-h-screen bg-slate-50 text-zinc-900 pb-20 selection:bg-zinc-900 selection:text-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 space-y-5">
        
        {/* Top Architectural Toolbar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-1">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-2xl sm:text-[28px] font-normal tracking-tight text-zinc-900">
                Your floor, at a glance
              </h1>
              <span className="text-xs font-mono font-medium px-2 py-0.5 rounded-full bg-zinc-200/80 text-zinc-700">
                Live service
              </span>
            </div>
            <p className="text-xs text-zinc-500 mt-0.5">Open a table, take an order, and keep every guest looked after.</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* View Mode Toggle: Floor plan vs Table Grid */}
            <div className="flex bg-white p-0.5 rounded-xl border border-zinc-200 shadow-xs relative">
              <button
                onClick={() => {
                  if (currentTier === 'PRO') {
                    showToast('Floor plan is an Enterprise Tier feature. Switch tier in top bar to unlock.', 'alert');
                    return;
                  }
                  triggerHapticLight();
                  setViewMode('FLOOR');
                }}
                className={`relative z-10 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  viewMode === 'FLOOR'
                    ? 'text-zinc-950 font-semibold'
                    : currentTier === 'PRO'
                    ? 'text-zinc-400 hover:text-zinc-500'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {viewMode === 'FLOOR' && (
                  <motion.div
                    layoutId="waiterViewMode"
                    className="absolute inset-0 bg-zinc-100 rounded-lg shadow-xs -z-10"
                    transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                  />
                )}
                <Map className="w-3.5 h-3.5" />
                <span>Floor plan</span>
                {currentTier === 'PRO' && (
                  <span className="text-[9px] px-1.5 py-0.2 rounded font-bold bg-amber-100 text-amber-900 border border-amber-300 ml-0.5 flex items-center gap-1">
                    <Lock className="w-2.5 h-2.5 text-amber-800" />
                    <span>Pro Lock</span>
                  </span>
                )}
              </button>

              <button
                onClick={() => {
                  triggerHapticLight();
                  setViewMode('GRID');
                }}
                className={`relative z-10 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  viewMode === 'GRID' ? 'text-zinc-950 font-semibold' : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {viewMode === 'GRID' && (
                  <motion.div
                    layoutId="waiterViewMode"
                    className="absolute inset-0 bg-zinc-100 rounded-lg shadow-xs -z-10"
                    transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                  />
                )}
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Table view</span>
              </button>
            </div>

            {/* Status Summary Pills */}
            <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-zinc-200 text-xs shadow-xs">
              <span className="flex items-center gap-1 px-2 py-0.5 text-zinc-600">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span>{freeTablesCount} Free</span>
              </span>
              <span className="flex items-center gap-1 px-2 py-0.5 text-zinc-600 border-l border-zinc-200">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                <span>{occupiedTablesCount} Active</span>
              </span>
              {activeAlertsCount > 0 && (
                <span className="flex items-center gap-1 px-2 py-0.5 text-rose-700 bg-rose-50 rounded-lg font-semibold border border-rose-200 animate-pulse ml-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>{activeAlertsCount} Alerts</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* LITE Tier Zero-Waiter Cafe Banner */}
        {currentTier === 'LITE' && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-base shrink-0">
                <Coffee className="w-5 h-5 text-emerald-700" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-emerald-950 flex items-center gap-2">
                  <span>Lite SaaS Mode Active — Zero-Waiter Self-Service Cafe</span>
                  <span className="text-xs font-mono px-2 py-0.2 rounded-full bg-emerald-200 text-emerald-900">
                    PKR 2,500/mo
                  </span>
                </h3>
                <p className="text-xs text-emerald-800 mt-0.5">
                  Waiter POS is disabled in Lite Tier. Customers self-order directly from table QR codes without PINs straight to the Kitchen KDS.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => changeTier('PRO')}
                className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white font-semibold text-xs shadow-xs transition-all active:scale-95"
              >
                Switch to Pro (PKR 5.5k)
              </button>
            </div>
          </div>
        )}

        {/* VIEW 1: 2D Interactive Drag-and-Drop Floor Plan (Enterprise Tier) */}
        {viewMode === 'FLOOR' && (
          <div className="bg-white rounded-3xl border border-zinc-200/90 p-5 shadow-xs space-y-3 overflow-x-auto">
            <div className="flex items-center justify-between pb-2 border-b border-zinc-100 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-zinc-900">Floor layout</span>
                <span className="text-zinc-400">· Drag a table to move it</span>
              </div>
              <button
                onClick={handleResetFloorLayout}
                className="flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900 transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>

            {/* Canvas Area with Dynamic Scalable Height & Radial Dot Grid */}
            <div
              ref={floorPlanRef}
              style={{ minHeight: `${canvasHeight}px`, minWidth: 820 }}
              className="relative w-full bg-slate-50/70 rounded-2xl overflow-hidden border border-zinc-200 select-none bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:20px_20px] transition-all duration-300"
            >
              {/* Draggable Table Cards */}
              {state.tables.map((table) => {
                const pos = getTableCoordinates(table);
                const hasAlert = Boolean(table.active_alert);
                const isDelayed = Boolean(delayedItems && delayedItems.some((d) => d.table_number === table.table_number));
                const isFree = table.status === 'FREE';
                const session = table.active_session;
                const orders = liveOrders(session);
              const waiting = waitingOrders(session);
                const hasReadyOrder = orders.some((o) => o.status === 'READY');

                return (
                  <motion.div
                    key={table.id}
                    layout
                    onMouseDown={(e) => handleMouseDown(e, table.table_number)}
                    style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
                    className={`ds-floor-card absolute w-44 rounded-2xl p-3.5 border transition-all shadow-xs cursor-grab active:cursor-grabbing ${
                      isDelayed
                        ? 'bg-rose-50 border-rose-500 ring-2 ring-rose-500 animate-pulse'
                        : hasAlert
                        ? 'bg-rose-50/90 border-rose-300 ring-1 ring-rose-500/30'
                        : isFree
                        ? 'bg-white border-zinc-200/90 hover:border-zinc-300'
                        : 'bg-amber-50/30 border-amber-300 text-zinc-900 shadow-xs'
                    }`}
                  >
                    {/* Tri-Ring Expanding Radar Wave for Active Hospitality Alerts */}
                    {(hasAlert || isDelayed) && (
                      <div className="absolute inset-0 pointer-events-none -z-10 flex items-center justify-center">
                        <span className="absolute w-full h-full rounded-2xl border-2 border-rose-500/40 animate-ping [animation-duration:2.4s]" />
                        <span className="absolute w-full h-full rounded-2xl border-2 border-rose-500/30 animate-ping [animation-duration:2.4s] [animation-delay:400ms]" />
                        <span className="absolute w-full h-full rounded-2xl border-2 border-rose-500/20 animate-ping [animation-duration:2.4s] [animation-delay:800ms]" />
                      </div>
                    )}

                    {/* Header */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            hasAlert ? 'bg-rose-500' : isFree ? 'bg-emerald-500' : 'bg-amber-500'
                          }`}
                        />
                        <span className="font-bold text-xs text-zinc-900">Table {table.table_number}</span>
                      </div>

                      {!isFree && (
                        <span className="text-xs font-mono font-bold px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700 border border-zinc-200">
                          Code {table.active_pin}
                        </span>
                      )}
                    </div>

                    {/* Section & Capacity Sub-bar */}
                    <div className="flex items-center justify-between mt-1 text-xs text-zinc-400 font-medium">
                      <span>{table.section || 'Main Dining'}</span>
                      <span>{table.capacity || 4} seats</span>
                    </div>

                    {/* Delayed Warning Banner */}
                    {isDelayed && (
                      <div className="mt-1.5 p-1 rounded-md bg-rose-600 text-white text-xs font-bold text-center animate-pulse flex items-center justify-center gap-1">
                        <AlertTriangle className="w-3 h-3 text-white" />
                        <span>Waiting over 2 min</span>
                      </div>
                    )}

                    {/* Middle Content */}
                    <div className="my-2 text-xs">
                      {isFree ? (
                        <div className="text-zinc-400 text-xs py-1">Free</div>
                      ) : (
                        <div>
                          <div className="flex items-baseline justify-between">
                            <span className="text-xs text-zinc-400">Total:</span>
                            <span className="font-semibold text-zinc-900 tabular-nums">
                              PKR {session?.subtotal?.toLocaleString() || 0}
                            </span>
                          </div>
                          <div className="text-xs text-zinc-400 mt-0.5">
                            {orders.length} {orders.length === 1 ? 'round' : 'rounds'}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Hospitality Alert Banner */}
                    {hasAlert && (
                      <div className="mb-2 p-1.5 rounded-lg bg-rose-100/80 border border-rose-200 text-rose-900 text-xs font-semibold flex items-center justify-between">
                        <span className="flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 text-rose-700" />
                          <span>{alertLabel(table.active_alert)}</span>
                        </span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleClearAlert(table.table_number);
                          }}
                          className="px-1.5 py-0.5 rounded bg-white text-rose-700 hover:bg-rose-50 text-[9px] font-bold shadow-2xs"
                        >
                          Resolve
                        </button>
                      </div>
                    )}

                    {waiting.length > 0 && <WaitingOrders count={waiting.length} onOpen={() => setOrdersTableNumber(table.table_number)} />}
                    {table.guest_orders_blocked && <PhoneOrdersToggle table={table} />}

                    {/* Ready Order Chime */}
                    {hasReadyOrder && !hasAlert && (
                      <div className="mb-2 p-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold text-center flex items-center justify-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                        <span>Food ready to serve</span>
                      </div>
                    )}

                    {/* Actions */}
                    <div className="pt-2 border-t border-zinc-100 flex items-center gap-1.5">
                      {isFree ? (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenTable(table.table_number);
                          }}
                          className="w-full py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors active:scale-95"
                        >
                          Open table
                        </button>
                      ) : (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            openOrderDrawer(table);
                          }}
                          className="w-full py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-900 rounded-lg text-xs font-semibold border border-zinc-200 transition-colors active:scale-95 flex items-center justify-center gap-1"
                        >
                          <span className="whitespace-nowrap">Take order</span>
                        </button>
                      )}
                      {session?.orders?.length > 0 && <OrdersButton table={table} onOpen={setOrdersTableNumber} />}
                      {!table.guest_orders_blocked && <PhoneOrdersToggle table={table} compact />}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>
        )}

        {/* VIEW 2: Table view View (Pro & Enterprise) */}
        {viewMode === 'GRID' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {state.tables.map((table) => {
              const hasAlert = Boolean(table.active_alert);
              const isDelayed = Boolean(delayedItems && delayedItems.some((d) => d.table_number === table.table_number));
              const isFree = table.status === 'FREE';
              const session = table.active_session;
              const orders = liveOrders(session);
              const waiting = waitingOrders(session);

              return (
                <div
                  key={table.id}
                  className={`bg-white rounded-2xl border p-3.5 sm:p-4 shadow-xs transition-all hover:-translate-y-0.5 ${
                    isDelayed
                      ? 'border-rose-500 ring-4 ring-rose-500/20 bg-rose-50/40 animate-pulse'
                      : hasAlert
                      ? 'border-rose-300 ring-4 ring-rose-500/15 bg-rose-50/30'
                      : isFree
                      ? 'border-zinc-200'
                      : 'border-zinc-300 shadow-sm'
                  }`}
                >
                  <div className="flex items-center justify-between pb-2.5 sm:pb-3 border-b border-zinc-100">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2.5 h-2.5 rounded-full ${
                          hasAlert ? 'bg-rose-500 animate-pulse' : isFree ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}
                      />
                      <div>
                        <h3 className="font-bold text-sm text-zinc-900">Table {table.table_number}</h3>
                        <span className="text-xs text-zinc-400 font-medium block">
                          {table.section || 'Main Dining'} · {table.capacity || 4} seats
                        </span>
                      </div>
                    </div>

                    {!isFree && (
                      <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded-md bg-zinc-100 text-zinc-700 border border-zinc-200">
                        Code {table.active_pin}
                      </span>
                    )}
                  </div>

                  <div className="py-2.5 sm:py-3 text-xs">
                    {isFree ? (
                      <div className="py-1 sm:py-4 text-center text-zinc-500">Available · Ready for guests</div>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="flex justify-between text-zinc-500">
                          <span>Subtotal</span>
                          <span className="font-bold text-zinc-900 tabular-nums">
                            PKR {session?.subtotal?.toLocaleString() || 0}
                          </span>
                        </div>
                        <div className="flex justify-between text-zinc-500 text-xs">
                          <span>Rounds</span>
                          <span>{orders.length}</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {hasAlert && (
                    <div className="mb-3 p-2 rounded-xl bg-rose-100/80 border border-rose-200 text-rose-900 text-xs font-semibold flex items-center justify-between">
                      <span className="flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-700" />
                        <span>{alertLabel(table.active_alert)}</span>
                      </span>
                      <button
                        onClick={() => handleClearAlert(table.table_number)}
                        className="px-3 min-h-9 rounded-lg bg-white text-rose-700 hover:bg-rose-50 text-xs font-bold shadow-2xs"
                      >
                        Resolve
                      </button>
                    </div>
                  )}

                  {waiting.length > 0 && <WaitingOrders count={waiting.length} onOpen={() => setOrdersTableNumber(table.table_number)} />}
                  {table.guest_orders_blocked && <div className="mb-3"><PhoneOrdersToggle table={table} /></div>}

                  <div className="pt-2 border-t border-zinc-100 flex items-center gap-2">
                    {isFree ? (
                      <button
                        onClick={() => handleOpenTable(table.table_number)}
                        className="w-full min-h-11 bg-zinc-900 hover:bg-zinc-800 text-white rounded-xl text-sm font-semibold transition-colors active:scale-95"
                      >
                        Open table
                      </button>
                    ) : (
                      <button
                        onClick={() => openOrderDrawer(table)}
                        className="w-full min-h-11 bg-zinc-100 hover:bg-zinc-200 text-zinc-900 rounded-xl text-sm font-semibold border border-zinc-200 transition-colors active:scale-95 flex items-center justify-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Take order</span>
                      </button>
                    )}
                    {session?.orders?.length > 0 && <OrdersButton table={table} onOpen={setOrdersTableNumber} />}
                    {!table.guest_orders_blocked && <PhoneOrdersToggle table={table} compact />}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {ordersTable && (
          <Dialog title={`Table ${ordersTable.table_number}: orders`} onClose={closeOrders}>
            <div className="mb-4"><PhoneOrdersToggle table={ordersTable} /></div>
            <TableOrderList session={ordersTable.active_session} />
          </Dialog>
        )}

        {/* Slide-Over Waiter Order Drawer */}
        <AnimatePresence>
          {selectedTableForOrder && (
            <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs">
              <motion.div
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ type: 'spring', damping: 28, stiffness: 320 }}
                className="w-full max-w-md bg-white h-full flex flex-col shadow-2xl border-l border-zinc-200"
              >
                {/* Header */}
                <div className="p-4 bg-zinc-950 text-white flex items-center justify-between">
                  <div>
                    <span className="text-xs uppercase tracking-widest text-zinc-400 font-semibold">
                      Waiter order
                    </span>
                    <h3 className="text-sm font-bold text-white">
                      New order · Table {selectedTableForOrder.table_number}
                    </h3>
                  </div>
                  <button
                    onClick={() => setSelectedTableForOrder(null)}
                    className="p-1 rounded-full hover:bg-zinc-900 text-zinc-400 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Categories & Search */}
                <div className="p-3 bg-zinc-50 border-b border-zinc-200 space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-zinc-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search menu items..."
                      className="w-full pl-8 pr-3 py-1.5 bg-white border border-zinc-200 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-zinc-900"
                    />
                  </div>
                  <div className="flex items-center gap-1 overflow-x-auto scrollbar-none pb-0.5">
                    {categories.map((cat) => (
                      <button
                        key={cat}
                        onClick={() => setSelectedCategory(cat)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                          selectedCategory === cat
                            ? 'bg-zinc-900 text-white font-semibold'
                            : 'bg-white text-zinc-600 border border-zinc-200 hover:bg-zinc-100'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Dishes list */}
                <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 px-4">
                  {filteredMenuItems.map((item) => {
                    const isLow =
                      currentTier === 'ENTERPRISE' && item.is_available && item.stock_count >= 1 && item.stock_count <= 5;

                    return (
                      <div key={item.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-2.5 pr-2">
                          <img
                            src={item.image_url}
                            alt=""
                            onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
                            className="w-10 h-10 rounded-xl object-cover bg-zinc-100 shrink-0"
                          />
                          <div>
                            <div className="font-semibold text-zinc-900 flex items-center gap-1.5">
                              <span>{item.name}</span>
                              {isLow && (
                                <span className="text-xs text-amber-600 font-semibold tabular-nums flex items-center gap-1">
                                  <Zap className="w-2.5 h-2.5" />
                                  <span>Only {item.stock_count} left</span>
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-zinc-500 font-medium tabular-nums">
                              PKR {item.price.toLocaleString()} · {item.station}
                            </div>
                          </div>
                        </div>

                        {item.is_available ? (
                          <button
                            onClick={() => addToWaiterCart(item)}
                            aria-label={`Add ${item.name}`}
                            className="px-3 min-h-9 bg-zinc-900 hover:bg-zinc-800 text-white rounded-lg text-xs font-semibold shadow-2xs active:scale-95 transition-all shrink-0"
                          >
                            + Add
                          </button>
                        ) : (
                          <span className="text-xs text-rose-500 font-bold bg-rose-50 px-2 py-0.5 rounded border border-rose-200 shrink-0">
                            Sold Out
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Waiter Cart Footer */}
                {waiterCart.length > 0 && (
                  <div className="p-4 bg-zinc-50 border-t border-zinc-200 space-y-3">
                    <div className="space-y-1 max-h-48 overflow-y-auto divide-y divide-zinc-200/60 text-xs">
                      {waiterCart.map((ci, idx) => (
                        <div key={idx} className="py-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-zinc-800 truncate mr-2">{ci.item.name}</span>
                          <div className="flex items-center gap-2">
                            <span className="text-zinc-600 tabular-nums">
                              PKR {(ci.item.price * ci.qty).toLocaleString()}
                            </span>
                            <div className="flex items-center gap-1 bg-white px-1.5 py-0.5 rounded border border-zinc-200">
                              <button
                                onClick={() => updateWaiterCartQty(idx, -1)}
                                className="w-4 h-4 flex items-center justify-center text-zinc-500 hover:text-rose-600"
                              >
                                -
                              </button>
                              <span className="w-3 text-center font-bold text-xs tabular-nums">{ci.qty}</span>
                              <button
                                onClick={() => updateWaiterCartQty(idx, 1)}
                                className="w-4 h-4 flex items-center justify-center text-zinc-500 hover:text-zinc-900"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        </div>
                          <input
                            aria-label={`Note for the kitchen for ${ci.item.name}`}
                            dir="auto"
                            maxLength={140}
                            placeholder="Note for the kitchen (optional)"
                            value={ci.note || ''}
                            onChange={(e) => setWaiterCart(waiterCart.map((line, i) => (i === idx ? { ...line, note: e.target.value } : line)))}
                            className="mt-1 w-full bg-white border border-zinc-200 rounded-lg px-2 py-1.5 text-base text-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900"
                          />
                          <NoteChips
                            tone="staff"
                            exclude={ci.item?.modifiers || []}
                            value={ci.note || ''}
                            onChange={(value) => setWaiterCart(waiterCart.map((line, i) => (i === idx ? { ...line, note: value } : line)))}
                          />
                        </div>
                      ))}
                    </div>

                    <div className="pt-2 border-t border-zinc-200 flex justify-between items-center text-xs">
                      <span className="font-semibold text-zinc-700">Total Round:</span>
                      <span className="font-bold text-zinc-950 text-sm tabular-nums">
                        PKR {waiterCartTotal.toLocaleString()}
                      </span>
                    </div>

                    <button
                      onClick={handlePunchOrder}
                      disabled={submitting}
                      className="w-full py-2.5 bg-zinc-950 hover:bg-zinc-900 disabled:opacity-40 text-white font-semibold text-xs rounded-xl shadow-lg transition-all active:scale-95"
                    >
                      {submitting ? 'Sending...' : 'Send to kitchen'}
                    </button>
                  </div>
                )}
              </motion.div>
            </div>
          )}
        </AnimatePresence>

      </div>
    </div>
  );
}
