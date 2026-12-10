import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Bell,
  X,
  CheckCheck,
  Trash2,
  ExternalLink,
  Droplets,
  Utensils,
  CreditCard,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useDineSync } from '../context/DineSyncContext';
import { triggerHapticLight, triggerHapticFeedback } from '../utils/haptics';

export default function NotificationDrawer() {
  const {
    notifications,
    unreadNotificationCount,
    isNotificationDrawerOpen,
    setIsNotificationDrawerOpen,
    markAsRead,
    markAllAsRead,
    clearAllNotifications,
    delayedItems,
  } = useDineSync();

  const [filter, setFilter] = useState('ALL'); // 'ALL' | 'UNREAD' | 'ALERTS'
  const navigate = useNavigate();

  if (!isNotificationDrawerOpen) return null;

  const filteredNotifs = (notifications || []).filter((n) => {
    if (filter === 'UNREAD') return !n.is_read;
    if (filter === 'ALERTS') return n.type === 'GUEST_ALERT' || n.type === 'DELAYED_ALERT';
    return true;
  });

  const getIconForType = (type) => {
    switch (type) {
      case 'GUEST_ALERT':
        return <Droplets className="w-4 h-4 text-amber-500" />;
      case 'ORDER_CREATED':
      case 'ORDER_STATUS':
        return <Utensils className="w-4 h-4 text-indigo-500" />;
      case 'ORDER_READY':
        return <CheckCircle2 className="w-4 h-4 text-emerald-500" />;
      case 'TABLE_CHECKOUT':
        return <CreditCard className="w-4 h-4 text-emerald-600" />;
      case 'DELAYED_ALERT':
        return <AlertTriangle className="w-4 h-4 text-rose-500" />;
      default:
        return <Bell className="w-4 h-4 text-zinc-500" />;
    }
  };

  const formatTime = (isoString) => {
    if (!isoString) return '';
    try {
      const date = new Date(isoString);
      const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
      if (diffSec < 60) return 'Just now';
      if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs select-none">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setIsNotificationDrawerOpen(false)}
          className="absolute inset-0"
        />

        <motion.aside
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          exit={{ x: '100%' }}
          transition={{ type: 'spring', damping: 28, stiffness: 320 }}
          className="relative w-full max-w-md bg-white border-l border-zinc-200 h-full flex flex-col shadow-2xl z-10"
        >
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-zinc-200 bg-zinc-950 text-white flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-zinc-800 flex items-center justify-center text-amber-400">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-sm">Activity & Notifications</h3>
                  {unreadNotificationCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black">
                      {unreadNotificationCount} New
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-zinc-400">Historical alerts & order updates stream</p>
              </div>
            </div>

            <button
              onClick={() => {
                triggerHapticLight();
                setIsNotificationDrawerOpen(false);
              }}
              className="p-1.5 rounded-full hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Delayed SLA Alert Banner if active */}
          {delayedItems && delayedItems.length > 0 && (
            <div className="bg-rose-50 border-b border-rose-200 p-3 flex items-center justify-between text-xs text-rose-900">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                <span className="font-bold">
                  {delayedItems.length} Delayed Item{delayedItems.length > 1 ? 's' : ''} (&gt; 2 mins)
                </span>
              </div>
              <span className="text-[11px] font-semibold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-md">
                Urgent Action Needed
              </span>
            </div>
          )}

          {/* Action Strip: Filters & Bulk Actions */}
          <div className="p-3 bg-zinc-50 border-b border-zinc-200 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1">
              {['ALL', 'UNREAD', 'ALERTS'].map((tab) => (
                <button
                  key={tab}
                  onClick={() => {
                    triggerHapticLight();
                    setFilter(tab);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                    filter === tab
                      ? 'bg-zinc-950 text-white shadow-xs'
                      : 'text-zinc-600 hover:bg-zinc-200'
                  }`}
                >
                  {tab === 'ALL' ? 'All' : tab === 'UNREAD' ? 'Unread' : 'Alerts'}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={() => {
                  triggerHapticLight();
                  markAllAsRead();
                }}
                title="Mark all as read"
                className="p-1.5 rounded-lg text-zinc-600 hover:bg-zinc-200 transition-colors flex items-center gap-1 text-[11px] font-medium"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Read all</span>
              </button>
              <button
                onClick={() => {
                  triggerHapticFeedback('medium');
                  clearAllNotifications();
                }}
                title="Clear all notifications"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Notification List Stream */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {filteredNotifs.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-center p-6 text-zinc-400">
                <div className="w-12 h-12 rounded-2xl bg-zinc-100 flex items-center justify-center text-zinc-400 mb-2">
                  <Bell className="w-6 h-6 stroke-1" />
                </div>
                <p className="text-sm font-semibold text-zinc-700">No Notifications</p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {filter === 'UNREAD'
                    ? 'All notifications have been reviewed!'
                    : 'Activity logs will appear here when guests or staff place orders.'}
                </p>
              </div>
            ) : (
              filteredNotifs.map((item) => (
                <div
                  key={item.id}
                  onClick={() => {
                    if (!item.is_read) markAsRead(item.id);
                  }}
                  className={`p-3.5 rounded-2xl border transition-all cursor-pointer relative ${
                    item.is_read
                      ? 'bg-white border-zinc-200/80 text-zinc-700 hover:border-zinc-300'
                      : 'bg-indigo-50/50 border-indigo-200 text-zinc-900 shadow-xs'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-xl bg-white border border-zinc-200/90 flex items-center justify-center shrink-0 shadow-xs">
                      {getIconForType(item.type)}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-bold text-xs truncate text-zinc-900">{item.title}</h4>
                        <span className="text-[10px] text-zinc-400 font-mono shrink-0">
                          {formatTime(item.created_at)}
                        </span>
                      </div>

                      <p className="text-xs text-zinc-600 mt-1 leading-relaxed">{item.message}</p>

                      <div className="mt-2.5 flex items-center justify-between pt-2 border-t border-zinc-100">
                        {item.table_number ? (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              triggerHapticLight();
                              setIsNotificationDrawerOpen(false);
                              navigate(`/table/${item.table_number}`);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 transition-colors"
                          >
                            <span>View Table {item.table_number}</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        ) : (
                          <span className="text-[10px] text-zinc-400">System Activity</span>
                        )}

                        {!item.is_read && (
                          <span className="w-2 h-2 rounded-full bg-indigo-600" title="Unread" />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </motion.aside>
      </div>
    </AnimatePresence>
  );
}

