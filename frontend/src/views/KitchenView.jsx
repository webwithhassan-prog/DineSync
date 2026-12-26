import { serverDate } from '../utils/time';
import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ChefHat,
  Flame,
  CheckCircle,
  Clock,
  SlidersHorizontal,
  Smartphone,
  UtensilsCrossed,
  RotateCcw,
  Zap,
  Coffee,
  X,
  Check,
  AlertTriangle,
} from 'lucide-react';
import { useDineSync } from '../context/DineSyncContext';
import { updateOrderStatus, toggleMenuItem, restockMenuItem } from '../services/api';
import { triggerHapticFeedback, triggerHapticLight } from '../utils/haptics';
import { playChime, playKitchenChime } from '../utils/sound';

function ElapsedTimer({ createdAt }) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const calc = () => {
      const created = serverDate(createdAt).getTime();
      const now = Date.now();
      setElapsed(Math.max(0, Math.floor((now - created) / 1000)));
    };
    calc();
    const interval = setInterval(calc, 1000);
    return () => clearInterval(interval);
  }, [createdAt]);

  const mins = Math.floor(elapsed / 60);
  const secs = elapsed % 60;
  // mm:ss under an hour, then hours and minutes, then days.
  const hours = Math.floor(mins / 60);
  const timeFormatted = hours >= 24
    ? `${Math.floor(hours / 24)}d ${hours % 24}h`
    : hours >= 1
    ? `${hours}h ${String(mins % 60).padStart(2, '0')}m`
    : `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;

  let badgeStyle = 'bg-zinc-900 text-zinc-300 border-zinc-800';
  if (mins >= 10) {
    badgeStyle = 'bg-rose-500/15 text-rose-400 border-rose-500/40 animate-pulse';
  } else if (mins >= 5) {
    badgeStyle = 'bg-amber-500/15 text-amber-400 border-amber-500/40';
  }

  return (
    <div
      className={`flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-mono font-bold border tabular-nums ${badgeStyle}`}
    >
      <Clock className="w-3 h-3" />
      <span aria-label={`Waiting ${timeFormatted}`}>{timeFormatted}</span>
    </div>
  );
}

export default function KitchenView() {
  const { state, refreshState, showToast, currentTier } = useDineSync();
  const [filterStatus, setFilterStatus] = useState('ACTIVE'); // 'ACTIVE' | 'ALL'
  const [stationFilter, setStationFilter] = useState('ALL'); // 'ALL' | 'GRILL' | 'FRYER' | 'DRINK_BAR'
  const [isStockDrawerOpen, setIsStockDrawerOpen] = useState(false);
  const [togglingId, setTogglingId] = useState(null);
  const [restockingId, setRestockingId] = useState(null);
  const [shimmeringOrderId, setShimmeringOrderId] = useState(null);

  // Simple mode (on by default) shows one queue for the whole kitchen.
  const simpleMode = state?.config?.simple_mode !== false;
  const showStations = currentTier === 'ENTERPRISE' && !simpleMode;

  // Without station views, keep a single queue (stationFilter = 'ALL')
  useEffect(() => {
    if (!showStations && stationFilter !== 'ALL') {
      setStationFilter('ALL');
    }
  }, [showStations, stationFilter]);

  // Map item IDs to stations
  const itemStationMap = useMemo(() => {
    const map = {};
    state.menu_items.forEach((m) => {
      map[m.id] = m.station || 'GRILL';
      map[m.name] = m.station || 'GRILL';
    });
    return map;
  }, [state.menu_items]);

  // Filter orders: active are PENDING, COOKING, READY, plus station filter
  const kitchenOrders = useMemo(() => {
    return state.active_orders
      .filter((o) => {
        // Not for the kitchen: still waiting for staff approval, or cancelled.
        if (['NEEDS_APPROVAL', 'CANCELLED'].includes(o.status)) return false;
        if (filterStatus === 'ACTIVE') {
          if (!['PENDING', 'COOKING', 'READY'].includes(o.status)) return false;
        }
        if (stationFilter !== 'ALL') {
          const hasStationItem = o.items.some((it) => {
            const st = itemStationMap[it.item_id] || itemStationMap[it.name] || 'GRILL';
            return st === stationFilter;
          });
          if (!hasStationItem) return false;
        }
        return true;
      })
      .sort((a, b) => serverDate(a.created_at) - serverDate(b.created_at)); // Oldest first
  }, [state.active_orders, filterStatus, stationFilter, itemStationMap]);

  const handleStatusChange = async (orderId, newStatus) => {
    triggerHapticFeedback('medium');
    if (newStatus === 'COOKING') {
      setShimmeringOrderId(orderId);
      setTimeout(() => setShimmeringOrderId(null), 750);
      playChime();
    } else if (newStatus === 'READY') {
      playKitchenChime();
    }
    try {
      await updateOrderStatus(orderId, newStatus);
      showToast(`Ticket #${orderId} moved to ${newStatus}`, 'info');
      refreshState();
    } catch (err) {
      showToast(`Failed to update status: ${err.message}`, 'alert');
    }
  };

  const handleToggleSoldOut = async (itemId, itemName) => {
    setTogglingId(itemId);
    triggerHapticLight();
    try {
      const res = await toggleMenuItem(itemId);
      const isAvail = res.item.is_available;
      showToast(
        isAvail ? `${itemName} in stock` : `86'd: ${itemName} out of stock`,
        isAvail ? 'success' : 'alert'
      );
      refreshState();
    } catch (err) {
      showToast(`Failed to toggle: ${err.message}`, 'alert');
    } finally {
      setTogglingId(null);
    }
  };

  const handleRestock = async (itemId, itemName) => {
    setRestockingId(itemId);
    triggerHapticFeedback('light');
    try {
      await restockMenuItem(itemId, 15);
      showToast(`Restocked ${itemName} (+15 portions)`, 'success');
      refreshState();
    } catch (err) {
      showToast(`Restock failed: ${err.message}`, 'alert');
    } finally {
      setRestockingId(null);
    }
  };

  const stations = [
    { id: 'ALL', label: 'All orders', icon: ChefHat },
    { id: 'GRILL', label: 'Grill & BBQ', icon: Flame },
    { id: 'FRYER', label: 'Fryer', icon: Zap },
    { id: 'DRINK_BAR', label: 'Drinks & desserts', icon: Coffee },
  ];

  return (
    <div className="ds-kitchen min-h-screen bg-zinc-950 text-zinc-100 flex flex-col font-sans selection:bg-zinc-800 selection:text-white">
      {/* Live orders KDS Top Header */}
      <header className="bg-zinc-900/90 border-b border-zinc-800 px-4 sm:px-6 py-3 sticky top-11 z-30 backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          
          {/* Title & OLED Badge */}
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-zinc-800 border border-zinc-700/80 flex items-center justify-center font-bold text-white shadow-xs">
              <ChefHat className="w-4 h-4 text-amber-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display text-xl font-normal text-white tracking-tight">Kitchen service</h1>
                <span className="text-xs font-mono px-2 py-0.2 rounded-full bg-zinc-800 text-zinc-400 border border-zinc-700">
                  Live orders
                </span>
              </div>
              <p className="text-xs text-zinc-400">A focused view of what is cooking and what is ready.</p>
            </div>
          </div>

          {/* Controls: Active/All Filter & 86 Drawer Toggle */}
          <div className="flex items-center gap-2">
            {/* Status Queue Filter */}
            <div className="flex bg-zinc-950 p-0.5 rounded-xl border border-zinc-800 relative">
              <button
                onClick={() => {
                  triggerHapticLight();
                  setFilterStatus('ACTIVE');
                }}
                className={`relative z-10 px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                  filterStatus === 'ACTIVE' ? 'text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {filterStatus === 'ACTIVE' && (
                  <motion.div
                    layoutId="kdsFilter"
                    className="absolute inset-0 bg-white rounded-lg shadow-xs -z-10"
                    transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                  />
                )}
                <span>Active ({state.active_orders.filter((o) => ['PENDING', 'COOKING', 'READY'].includes(o.status)).length})</span>
              </button>

              <button
                onClick={() => {
                  triggerHapticLight();
                  setFilterStatus('ALL');
                }}
                className={`relative z-10 px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                  filterStatus === 'ALL' ? 'text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {filterStatus === 'ALL' && (
                  <motion.div
                    layoutId="kdsFilter"
                    className="absolute inset-0 bg-white rounded-lg shadow-xs -z-10"
                    transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                  />
                )}
                <span>All ({state.active_orders.length})</span>
              </button>
            </div>

            {/* 86 / Stock Manager Slide-over Drawer Button */}
            <button
              onClick={() => {
                triggerHapticLight();
                setIsStockDrawerOpen(!isStockDrawerOpen)}
              }
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-800 text-xs font-medium transition-all active:scale-95"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
              <span>Menu availability</span>
              {state.menu_items.filter((i) => !i.is_available).length > 0 && (
                <span className="w-4 h-4 rounded-full bg-rose-500/20 text-rose-400 text-xs flex items-center justify-center font-bold">
                  {state.menu_items.filter((i) => !i.is_available).length}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Station Routing Tabs (Enterprise Tier Only) vs Unified Queue Label */}
        {showStations ? (
          <div className="flex items-center gap-1.5 mt-2.5 pt-2.5 border-t border-zinc-800/80 overflow-x-auto scrollbar-none">
            {stations.map((st) => {
              const Icon = st.icon;
              const isSelected = stationFilter === st.id;
              return (
                <button
                  key={st.id}
                  onClick={() => {
                    triggerHapticLight();
                    setStationFilter(st.id);
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-all border ${
                    isSelected
                      ? 'bg-zinc-100 text-zinc-950 font-semibold border-white shadow-xs'
                      : 'bg-zinc-950 text-zinc-400 border-zinc-800/80 hover:text-white hover:bg-zinc-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{st.label}</span>
                </button>
              );
            })}
          </div>
        ) : currentTier === 'ENTERPRISE' ? null : (
          <div className="mt-2.5 pt-2 border-t border-zinc-800/80 flex items-center justify-between text-xs text-zinc-400">
            <span className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>
                One queue for all orders
              </span>
            </span>
            <span className="text-xs text-zinc-400">Station views come with the Enterprise plan</span>
          </div>
        )}
      </header>

      {/* Main KDS Workspace with Fluid Layout Animations */}
      <div className="flex-1 p-4 sm:p-6 overflow-y-auto">
        {kitchenOrders.length === 0 ? (
          <div className="h-64 flex flex-col items-center justify-center text-center">
            <div className="w-12 h-12 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-emerald-400 mb-3">
              <CheckCircle className="w-6 h-6" />
            </div>
            <h3 className="text-base font-semibold text-zinc-200">
              {stationFilter === 'ALL' ? 'No orders waiting' : 'No orders for this station'}
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">New orders appear here as soon as they are sent.</p>
          </div>
        ) : (
          <motion.div layout className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
            <AnimatePresence mode="popLayout">
              {kitchenOrders.map((order) => {
                const isPending = order.status === 'PENDING';
                const isCooking = order.status === 'COOKING';
                const isReady = order.status === 'READY';

                // Border colour by age: under 1 min sky, 1-2 min amber, over 2 min red.
                const createdMs = order.created_at ? serverDate(order.created_at).getTime() : Date.now();
                const elapsedSec = Math.max(0, Math.floor((Date.now() - createdMs) / 1000));
                const elapsedMins = Math.floor(elapsedSec / 60);
                const isDelayed = elapsedSec >= 120 && (isPending || isCooking);

                let slaBorderColor = 'border-t-sky-500';
                if (isDelayed || elapsedMins >= 5) {
                  slaBorderColor = 'border-t-rose-500 shadow-[0_-4px_16px_rgba(244,63,94,0.35)] ring-1 ring-rose-500/40 animate-pulse';
                } else if (elapsedMins >= 1) {
                  slaBorderColor = 'border-t-amber-500 shadow-[0_-4px_12px_rgba(245,158,11,0.2)]';
                }

                return (
                  <motion.div
                    key={order.id}
                    layout
                    initial={{ opacity: 0, y: -20, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{
                      rotate: 4,
                      y: 60,
                      opacity: 0,
                      transition: { duration: 0.28, ease: 'easeIn' },
                    }}
                    transition={{ duration: 0.25 }}
                    className={`bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden flex flex-col justify-between shadow-xl border-t-4 relative ${slaBorderColor}`}
                  >
                    {/* Cooking Shimmer Sweep Highlight */}
                    {shimmeringOrderId === order.id && (
                      <motion.div
                        initial={{ x: '-100%' }}
                        animate={{ x: '100%' }}
                        transition={{ duration: 0.7, ease: 'easeOut' }}
                        className="absolute inset-x-0 top-0 h-14 bg-gradient-to-r from-transparent via-amber-400/25 to-transparent pointer-events-none z-10"
                      />
                    )}

                    {/* Serrated SVG Zig-Zag Paper Top Cutout */}
                    <div className="h-1 w-full bg-zinc-950 flex overflow-hidden opacity-60">
                      {Array.from({ length: 32 }).map((_, i) => (
                        <div
                          key={i}
                          className="w-2.5 h-1.5 bg-zinc-900 rotate-45 transform origin-top-left -mt-0.5 shrink-0"
                        />
                      ))}
                    </div>

                    {/* Ticket Header */}
                    <div className="p-4 border-b border-zinc-800/80 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-base font-bold text-white tracking-tight whitespace-nowrap">
                          Table {order.table_number}
                        </span>
                        <span className="text-xs font-mono text-zinc-400">
                          #{order.id}
                        </span>
                        {isDelayed && (
                          <span className="px-1.5 py-0.5 rounded text-xs font-bold bg-rose-500/20 text-rose-300 border border-rose-500/30 animate-pulse flex items-center gap-1">
                            <AlertTriangle className="w-2.5 h-2.5 text-rose-400" />
                            <span>DELAYED</span>
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {order.ordered_by === 'GUEST' ? (
                          <span className="flex items-center gap-1 text-xs font-semibold text-zinc-300 bg-zinc-800 px-2 py-0.5 rounded-full border border-zinc-700">
                            <Smartphone className="w-2.5 h-2.5" />
                            <span>Guest</span>
                          </span>
                        ) : (
                          <span className="flex items-center gap-1 text-xs font-semibold text-sky-400 bg-sky-500/10 px-2 py-0.5 rounded-full border border-sky-500/30">
                            <UtensilsCrossed className="w-2.5 h-2.5" />
                            <span>Waiter</span>
                          </span>
                        )}

                        <ElapsedTimer createdAt={order.created_at} />
                      </div>
                    </div>

                    {/* Ticket Items List */}
                    <div className="p-4 space-y-2.5 flex-1 overflow-y-auto">
                      {order.items.map((it, idx) => (
                        <div key={idx} className="flex items-start justify-between gap-2 text-xs">
                          <div className="flex-1">
                            <div className="flex items-baseline gap-2">
                              <span className="font-mono font-bold text-white bg-zinc-800 px-1.5 py-0.2 rounded text-xs">
                                {it.qty}×
                              </span>
                              <span className="font-medium text-zinc-100 text-sm">{it.name}</span>
                            </div>
                            {it.modifiers && it.modifiers.length > 0 && (
                              <p className="text-amber-400 text-xs font-medium pl-6 mt-0.5">
                                ↳ {it.modifiers.join(', ')}
                              </p>
                            )}
                            {it.note && (
                              <p dir="auto" className="mt-1.5 ml-6 rounded-md bg-amber-300 text-zinc-950 text-sm font-bold px-2 py-1 break-words">
                                Note: {it.note}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Single Full-Width Action Footer */}
                    <div className="p-3 bg-zinc-950/60 border-t border-zinc-800">
                      {isPending && (
                        <button
                          onClick={() => handleStatusChange(order.id, 'COOKING')}
                          className="w-full h-12 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs rounded-xl shadow-md transition-all active:scale-[0.98] flex items-center justify-center gap-1.5"
                        >
                          <Flame className="w-4 h-4 fill-zinc-950" />
                          <span>Start cooking</span>
                        </button>
                      )}

                      {isCooking && (
                        <button
                          onClick={() => handleStatusChange(order.id, 'READY')}
                          className="w-full h-12 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs rounded-xl shadow-md transition-all active:scale-[0.98] flex items-center justify-center gap-1.5"
                        >
                          <Check className="w-4 h-4 stroke-[3]" />
                          <span>Food ready</span>
                        </button>
                      )}

                      {isReady && (
                        <button
                          onClick={() => handleStatusChange(order.id, 'SERVED')}
                          className="w-full h-12 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-semibold text-xs rounded-xl transition-all active:scale-[0.98] flex items-center justify-center gap-1.5"
                        >
                          <CheckCircle className="w-4 h-4 text-emerald-400" />
                          <span>Mark as served</span>
                        </button>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </motion.div>
        )}
      </div>

      {/* Slide-Over Menu availability Drawer */}
      <AnimatePresence>
        {isStockDrawerOpen && (
          <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs">
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 320 }}
              className="w-full max-w-sm bg-zinc-900 border-l border-zinc-800 h-full flex flex-col shadow-2xl"
            >
              <div className="p-4 border-b border-zinc-800 flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-sm text-white flex items-center gap-1.5">
                    <SlidersHorizontal className="w-4 h-4 text-amber-400" />
                    <span>Menu availability Manager</span>
                  </h3>
                  <p className="text-xs text-zinc-400">1-click item availability & restock</p>
                </div>
                <button
                  onClick={() => setIsStockDrawerOpen(false)}
                  className="p-1 rounded-full hover:bg-zinc-800 text-zinc-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-2">
                {state.menu_items.map((item) => {
                  const isLow = currentTier === 'ENTERPRISE' && item.is_available && item.stock_count >= 1 && item.stock_count <= 5;
                  const isOut = !item.is_available || item.stock_count === 0;

                  return (
                    <div
                      key={item.id}
                      className={`p-3 rounded-xl border flex flex-col gap-2 transition-all ${
                        isOut
                          ? 'bg-rose-950/20 border-rose-800/40 text-rose-300'
                          : isLow
                          ? 'bg-amber-950/20 border-amber-600/40 text-amber-200'
                          : 'bg-zinc-950 border-zinc-800 text-zinc-200'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5 truncate mr-2">
                          <img
                            src={item.image_url}
                            alt={item.name}
                            className="w-9 h-9 rounded-lg object-cover bg-zinc-800 shrink-0"
                          />
                          <div className="truncate">
                            <div className="text-xs font-semibold truncate flex items-center gap-1">
                              <span>{item.name}</span>
                              {isLow && (
                                <span className="text-[9px] bg-amber-500/20 text-amber-400 px-1 rounded font-bold flex items-center gap-0.5">
                                  <Zap className="w-2.5 h-2.5" />
                                  <span>{item.stock_count} left</span>
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-zinc-400 tabular-nums">
                              PKR {item.price.toLocaleString()} · {item.station}
                            </div>
                          </div>
                        </div>

                        {/* 86 Toggle */}
                        <button
                          onClick={() => handleToggleSoldOut(item.id, item.name)}
                          disabled={togglingId === item.id}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all active:scale-95 ${
                            item.is_available
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/20'
                              : 'bg-rose-500/15 text-rose-400 border border-rose-500/40 hover:bg-rose-500/25'
                          }`}
                        >
                          {item.is_available ? 'IN STOCK' : '86 OUT'}
                        </button>
                      </div>

                      {/* 1-Click Restock */}
                      <div className="flex items-center justify-between pt-1 border-t border-zinc-800/60 text-xs">
                        <span className="text-zinc-400">
                          Portions: <strong className="text-zinc-300 tabular-nums">{item.stock_count ?? 15}</strong>
                        </span>
                        <button
                          onClick={() => handleRestock(item.id, item.name)}
                          disabled={restockingId === item.id}
                          className="flex items-center gap-1 px-2 py-0.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded font-medium transition-colors text-xs active:scale-95"
                        >
                          <RotateCcw className="w-3 h-3 text-amber-400" />
                          <span>+ Restock (15)</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
