import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Smartphone,
  UtensilsCrossed,
  ChefHat,
  Receipt,
  QrCode,
  Play,
  Square,
  Lock,
  Eye,
  EyeOff,
  Briefcase,
  ChevronDown,
  CheckCircle2,
  AlertTriangle,
  Info,
  Volume2,
  VolumeX,
  Globe,
  ShieldCheck,
  Bell,
} from 'lucide-react';
import { useDineSync } from '../context/DineSyncContext';
import PricingModal from './PricingModal';
import NotificationDrawer from './NotificationDrawer';
import { triggerHapticFeedback } from '../utils/haptics';

export default function DemoBar() {
  const {
    state,
    isWsConnected,
    previewTable,
    setPreviewTable,
    setIsQrModalOpen,
    toast,
    autoDemo,
    startAutoDemo,
    stopAutoDemo,
    currentTier,
    changeTier,
    setIsPricingModalOpen,
    lang,
    toggleLang,
    soundMuted,
    toggleSoundMuted,
    unreadNotificationCount,
    setIsNotificationDrawerOpen,
    delayedItems,
  } = useDineSync();

  const location = useLocation();
  const navigate = useNavigate();
  const [isBarHidden, setIsBarHidden] = useState(false);
  const [isTableDropdownOpen, setIsTableDropdownOpen] = useState(false);

  // Active role detection
  const currentPath = location.pathname;
  let activeRoleId = 'qr';
  if (currentPath.startsWith('/waiter')) activeRoleId = 'waiter';
  else if (currentPath.startsWith('/kitchen')) activeRoleId = 'kitchen';
  else if (currentPath.startsWith('/admin')) activeRoleId = 'admin';
  else if (currentPath.startsWith('/developer')) activeRoleId = 'developer';

  // Sync active table number directly with URL when on /table/:id
  const matchTable = currentPath.match(/^\/table\/(\d+)/);
  const activeTableNum = matchTable ? parseInt(matchTable[1], 10) : previewTable;

  const handleTableChange = (tNum) => {
    setPreviewTable(tNum);
    setIsTableDropdownOpen(false);
    triggerHapticFeedback('light');
    navigate(`/table/${tNum}`);
  };

  const roles = [
    {
      id: 'qr',
      label: `Guest QR (T${activeTableNum})`,
      icon: Smartphone,
      path: `/table/${activeTableNum}`,
      disabled: false,
    },
    {
      id: 'waiter',
      label: 'Waiter POS',
      icon: UtensilsCrossed,
      path: '/waiter',
      disabled: currentTier === 'LITE',
      disabledLabel: 'Lite: Disabled',
    },
    {
      id: 'kitchen',
      label: 'Kitchen KDS',
      icon: ChefHat,
      path: '/kitchen',
      disabled: false,
    },
    {
      id: 'admin',
      label: 'Admin',
      icon: Receipt,
      path: '/admin',
      disabled: false,
    },
    {
      id: 'developer',
      label: 'Dev Portal',
      icon: ShieldCheck,
      path: '/developer',
      disabled: false,
    },
  ];

  return (
    <>
      {/* SaaS Pricing Matrix Modal */}
      <PricingModal />
      <NotificationDrawer />

      {/* Floating Pill when Command Bar is Hidden */}
      {isBarHidden && (
        <motion.button
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          onClick={() => setIsBarHidden(false)}
          className="fixed top-2 right-3 z-50 flex items-center gap-1.5 px-3 py-1 rounded-full bg-zinc-950/90 text-zinc-300 border border-zinc-800 shadow-xl backdrop-blur-md text-[11px] font-medium hover:text-white transition-all active:scale-95"
        >
          <Eye className="w-3 h-3 text-zinc-400" />
          <span>Show Command Bar</span>
        </motion.button>
      )}

      {/* Modern Floating Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -15, scale: 0.95 }}
            transition={{ type: 'spring', damping: 24, stiffness: 300 }}
            className="fixed top-14 right-4 z-50 max-w-sm w-full bg-zinc-950/95 text-zinc-100 p-3.5 rounded-xl shadow-2xl border border-zinc-800/90 backdrop-blur-md pointer-events-auto"
          >
            <div className="flex items-start gap-2.5">
              {toast.type === 'alert' && <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />}
              {toast.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />}
              {toast.type === 'info' && <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />}
              <div className="flex-1 text-xs font-medium text-zinc-200 leading-relaxed">{toast.message}</div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating 45s Judge Demo Walkthrough HUD */}
      <AnimatePresence>
        {autoDemo.isRunning && (
          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 30, scale: 0.96 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 max-w-lg w-[92%] bg-zinc-950/95 text-white p-4 rounded-2xl shadow-2xl border border-zinc-800 backdrop-blur-xl"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
                <span className="text-[11px] font-mono font-bold tracking-wider uppercase text-emerald-400">
                  45s Automated Judge Walkthrough
                </span>
              </div>
              <button
                onClick={stopAutoDemo}
                className="text-[11px] text-zinc-400 hover:text-white px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center gap-1 transition-colors active:scale-95"
              >
                <Square className="w-2.5 h-2.5 fill-zinc-400 text-zinc-400" />
                <span>Stop</span>
              </button>
            </div>

            <div className="mt-2">
              <h4 className="text-xs font-semibold text-zinc-100">{autoDemo.title}</h4>
              <p className="text-[11px] text-zinc-400 mt-0.5 leading-snug">{autoDemo.desc}</p>
            </div>

            {/* Progress Bar */}
            <div className="mt-3 w-full bg-zinc-900 rounded-full h-1.5 overflow-hidden border border-zinc-800/80">
              <motion.div
                className="bg-gradient-to-r from-emerald-500 to-sky-400 h-full rounded-full"
                initial={{ width: 0 }}
                animate={{ width: `${autoDemo.progress}%` }}
                transition={{ duration: 0.5, ease: 'easeOut' }}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Ultra-Thin 44px Exhibition Command Strip */}
      {!isBarHidden && (
        <header className="sticky top-0 z-40 h-11 bg-zinc-950 text-zinc-200 border-b border-zinc-800/80 px-3 sm:px-4 flex items-center justify-between text-xs select-none backdrop-blur-md">
          
          {/* Left: Brand + Live Dot + SaaS Tier Pill */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <div className="w-5 h-5 rounded-md bg-zinc-100 text-zinc-950 flex items-center justify-center font-black text-[10px] tracking-tight shadow-xs">
                DS
              </div>
              <span className="font-semibold tracking-tight text-zinc-100 text-xs hidden sm:inline">
                DineSync
              </span>
              
              {/* Live Dot */}
              <div
                title={isWsConnected ? 'WebSocket Live Synchronized' : 'Reconnecting...'}
                className="flex items-center gap-1.5 px-1.5 py-0.5 rounded-full bg-zinc-900 border border-zinc-800 text-[10px] font-medium"
              >
                <span className={`w-1.5 h-1.5 rounded-full ${isWsConnected ? 'bg-emerald-400 animate-pulse' : 'bg-rose-500'}`} />
                <span className="text-zinc-400 hidden lg:inline">{isWsConnected ? 'Sync' : 'Offline'}</span>
              </div>
            </div>

            <div className="h-4 w-px bg-zinc-800 hidden md:block" />

            {/* SaaS Tier Segmented Switcher */}
            <div className="flex items-center bg-zinc-900 border border-zinc-800/80 rounded-lg p-0.5 relative">
              {['LITE', 'PRO', 'ENTERPRISE'].map((tier) => {
                const isActive = currentTier === tier;
                const label = tier === 'LITE' ? 'Lite' : tier === 'PRO' ? 'Pro' : 'Enterprise';
                return (
                  <button
                    key={tier}
                    onClick={() => {
                      triggerHapticFeedback('light');
                      changeTier(tier);
                    }}
                    className={`relative z-10 px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      isActive ? 'text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {isActive && (
                      <motion.div
                        layoutId="activeTier"
                        className="absolute inset-0 bg-white rounded-md shadow-xs -z-10"
                        transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                      />
                    )}
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Pricing Matrix Button */}
            <button
              onClick={() => {
                triggerHapticFeedback('light');
                setIsPricingModalOpen(true);
              }}
              title="Open SaaS Pricing & Matrix Comparison"
              className="hidden xl:flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-zinc-800 text-[11px] transition-colors"
            >
              <Briefcase className="w-3 h-3 text-zinc-400" />
              <span>Matrix</span>
            </button>
          </div>

          {/* Center: Segmented Role Switcher */}
          <nav className="flex items-center bg-zinc-900/90 border border-zinc-800/80 rounded-xl p-0.5 relative">
            {roles.map((role) => {
              const isActive = activeRoleId === role.id;
              const Icon = role.icon;

              if (role.disabled) {
                return (
                  <div
                    key={role.id}
                    title="Disabled in Lite Tier (Zero-Waiter Cafe Mode)"
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs text-zinc-600 cursor-not-allowed"
                  >
                    <Lock className="w-3 h-3 text-zinc-600" />
                    <span className="line-through">{role.label}</span>
                  </div>
                );
              }

              return (
                <NavLink
                  key={role.id}
                  to={role.path}
                  onClick={() => triggerHapticFeedback('light')}
                  className={`relative z-10 flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    isActive ? 'text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {isActive && (
                    <motion.div
                      layoutId="activeRole"
                      className="absolute inset-0 bg-white rounded-lg shadow-xs -z-10"
                      transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                    />
                  )}
                  <Icon className="w-3.5 h-3.5" />
                  <span>{role.label}</span>
                </NavLink>
              );
            })}

            {/* Table Dropdown Quick Selector when on Guest QR */}
            {activeRoleId === 'qr' && (
              <div className="relative ml-1">
                <button
                  onClick={() => setIsTableDropdownOpen(!isTableDropdownOpen)}
                  className="flex items-center gap-0.5 px-1.5 py-1 rounded bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 text-[11px] font-mono font-medium transition-colors"
                >
                  <span>T{activeTableNum}</span>
                  <ChevronDown className="w-3 h-3 text-zinc-400" />
                </button>

                {isTableDropdownOpen && (
                  <div className="absolute top-8 left-0 z-50 bg-zinc-900 border border-zinc-800 rounded-xl p-1 shadow-2xl min-w-[90px] grid grid-cols-3 gap-1 max-h-48 overflow-y-auto">
                    {((state.tables && state.tables.length > 0) ? state.tables.map((t) => t.table_number) : [1, 2, 3, 4, 5, 6]).map((num) => (
                      <button
                        key={num}
                        onClick={() => handleTableChange(num)}
                        className={`w-7 h-7 rounded-lg text-xs font-mono font-semibold flex items-center justify-center transition-colors ${
                          activeTableNum === num
                            ? 'bg-white text-zinc-950'
                            : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </nav>

          {/* Right: Quick Actions */}
          <div className="flex items-center gap-2">
            {/* Scan QR Code Modal */}
            <button
              onClick={() => {
                triggerHapticFeedback('light');
                setIsQrModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-800 text-[11px] font-medium transition-colors active:scale-95"
            >
              <QrCode className="w-3.5 h-3.5 text-zinc-400" />
              <span className="hidden sm:inline">QR Code</span>
            </button>

            {/* ▶️ 45s Auto-Demo Walkthrough */}
            <button
              onClick={() => {
                triggerHapticFeedback('medium');
                if (autoDemo.isRunning) {
                  stopAutoDemo();
                } else {
                  startAutoDemo(navigate);
                }
              }}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all active:scale-95 ${
                autoDemo.isRunning
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-400 animate-pulse'
                  : 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/30 text-emerald-400'
              }`}
            >
              {autoDemo.isRunning ? (
                <>
                  <Square className="w-3 h-3 fill-rose-400 text-rose-400" />
                  <span>Stop Demo</span>
                </>
              ) : (
                <>
                  <Play className="w-3 h-3 fill-emerald-400 text-emerald-400" />
                  <span>45s Demo</span>
                </>
              )}
            </button>

            {/* Delayed Alerts Indicator (if any exist) */}
            {delayedItems && delayedItems.length > 0 && (
              <button
                onClick={() => {
                  triggerHapticFeedback('medium');
                  setIsNotificationDrawerOpen(true);
                }}
                className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-[11px] font-bold animate-pulse transition-all active:scale-95"
                title="Delayed unattended alerts or orders (> 2 mins)"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                <span>{delayedItems.length} Delayed (&gt;2m)</span>
              </button>
            )}

            {/* Notification Activity Bell */}
            <button
              onClick={() => {
                triggerHapticFeedback('light');
                setIsNotificationDrawerOpen(true);
              }}
              title="Activity & Notifications History"
              className="relative p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-800 transition-colors active:scale-95"
            >
              <Bell className="w-4 h-4" />
              {unreadNotificationCount > 0 && (
                <span className="absolute -top-1 -right-1 px-1 rounded-full bg-rose-500 text-white font-black text-[9px] min-w-[16px] h-4 flex items-center justify-center shadow-xs">
                  {unreadNotificationCount}
                </span>
              )}
            </button>

            {/* Synthesizer Audio FX Toggle */}
            <button
              onClick={() => {
                triggerHapticFeedback('light');
                toggleSoundMuted();
              }}
              title={soundMuted ? 'Audio Synthesizer Muted (Click to Unmute)' : 'Audio Synthesizer Active (Click to Mute)'}
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-800 text-[11px] font-medium transition-colors active:scale-95"
            >
              {soundMuted ? (
                <VolumeX className="w-3.5 h-3.5 text-zinc-500" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
              )}
              <span className="hidden xl:inline">{soundMuted ? 'Muted' : 'Sound'}</span>
            </button>

            {/* Bilingual EN / اردو Toggle (Shown on staff views; Customer view has its own header toggle) */}
            {!currentPath.startsWith('/table') && (
              <button
                onClick={() => {
                  triggerHapticFeedback('light');
                  toggleLang();
                }}
                title="Toggle English / اردو"
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-200 hover:text-white border border-zinc-800 text-[11px] font-semibold transition-colors active:scale-95"
              >
                <Globe className="w-3.5 h-3.5 text-sky-400" />
                <span>{lang === 'en' ? 'اردو' : 'EN'}</span>
              </button>
            )}

            {/* Hide Command Bar Toggle */}
            <button
              onClick={() => setIsBarHidden(true)}
              title="Hide top bar for distraction-free exhibition view"
              className="p-1 rounded-lg hover:bg-zinc-900 text-zinc-500 hover:text-zinc-300 transition-colors"
            >
              <EyeOff className="w-3.5 h-3.5" />
            </button>
          </div>

        </header>
      )}
    </>
  );
}
