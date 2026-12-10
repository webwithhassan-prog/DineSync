import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  X, 
  Check, 
  Sparkles, 
  Zap, 
  Crown, 
  Coffee, 
  CheckCircle2, 
  ArrowRight,
  TrendingUp,
} from 'lucide-react';
import { useDineSync } from '../context/DineSyncContext';
import { triggerHapticFeedback } from '../utils/haptics';

export default function PricingModal() {
  const { isPricingModalOpen, setIsPricingModalOpen, currentTier, changeTier } = useDineSync();

  const tiers = [
    {
      id: 'LITE',
      name: 'Lite',
      subtitle: 'Zero-Waiter Self-Service',
      icon: Coffee,
      pricePKR: 'PKR 2,500',
      priceUSD: '~$9',
      period: '/ month',
      badge: 'Quick Service & Cafes',
      badgeColor: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
      description: 'Ideal for chai spots, fast-food counters, kiosks, and food trucks where customers order directly.',
      buttonBg: 'bg-zinc-800 hover:bg-zinc-700 text-white',
      features: [
        'Customer QR Self-Ordering straight to Kitchen',
        'PIN-less 1-Tap Checkout (Auto-open sessions)',
        'Unified Single KDS Kitchen Screen',
        'Live Real-time WebSocket Order Updates',
        'Full Digital Menu with Modifiers & Photos',
        'Zero Waiter Hardware or Staff Phones Needed',
      ],
      notIncluded: [
        'Waiter POS Companion App',
        'Table PIN anti-tamper security',
        'Interactive Tap-Your-Items Bill Splitter',
        '2D Interactive Drag & Drop Floor Plan',
        'Multi-Station KDS Routing (Grill/Fryer/Bar)',
        'Real-time Ingredient Depletion & Auto-86',
      ],
    },
    {
      id: 'PRO',
      name: 'Pro',
      subtitle: 'Hybrid Waiter + QR Dining',
      icon: Zap,
      pricePKR: 'PKR 5,500',
      priceUSD: '~$20',
      period: '/ month',
      badge: 'Family Diners & Bistros',
      badgeColor: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
      description: 'Perfect for mid-sized restaurants with floor staff who need secure PIN control and split billing.',
      buttonBg: 'bg-zinc-800 hover:bg-zinc-700 text-white',
      features: [
        'Everything in Lite, plus:',
        'Hybrid Waiter POS (Classic Grid View)',
        '2-Digit Table PIN Verification on Orders',
        '1-Tap Call Waiter Alerts (Water, Napkins, Bill)',
        'Interactive Tap-Your-Items Bill Splitter',
        '80mm Thermal Receipt + WhatsApp Export',
        'Multi-staff Concurrency & Sound Chimes',
      ],
      notIncluded: [
        '2D Interactive Drag & Drop Floor Plan',
        'Multi-Station KDS Routing (Grill/Fryer/Bar)',
        'Real-time Ingredient Depletion & Auto-86',
      ],
    },
    {
      id: 'ENTERPRISE',
      name: 'Enterprise',
      subtitle: 'Multi-Kitchen Mega Venues',
      icon: Crown,
      pricePKR: 'PKR 9,500',
      priceUSD: '~$35',
      period: '/ month',
      badge: 'Full Commercial Suite',
      badgeColor: 'bg-zinc-800 text-zinc-100 border-zinc-700',
      description: 'For high-volume multi-floor restaurants, steakhouses, and venues with multiple kitchen prep stations.',
      buttonBg: 'bg-white hover:bg-zinc-100 text-zinc-950 font-bold shadow-md',
      features: [
        'Everything in Pro, plus:',
        '2D Drag & Drop Floor Plan (Dining, VIP, Patio)',
        'Multi-Station KDS Routing (Grill, Fryer, Bar)',
        'Ingredient Depletion & Live Low-Stock Auto-86',
        '1-Click Stock Replenishment for Admin & KDS',
        'OLED True-Black KDS Display Optimization',
        'Comprehensive Daily Financial Revenue Analytics',
        'Priority Hotspot WebSocket Sync Engine',
      ],
      notIncluded: [],
    },
  ];

  const handleSelectTier = async (tierId) => {
    triggerHapticFeedback('medium');
    await changeTier(tierId);
  };

  return (
    <AnimatePresence>
      {isPricingModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            className="relative w-full max-w-5xl bg-zinc-950 border border-zinc-800 rounded-3xl shadow-2xl overflow-hidden my-6 text-zinc-100"
          >
            {/* Header */}
            <div className="relative p-6 sm:p-8 bg-zinc-900 border-b border-zinc-800/80">
              <button
                onClick={() => setIsPricingModalOpen(false)}
                className="absolute top-5 right-5 p-2 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-zinc-800 text-zinc-300 border border-zinc-700 mb-2">
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    <span>DineSync Commercial SaaS Architecture</span>
                  </div>
                  <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                    Transparent Pricing Built for Every Scale
                  </h2>
                  <p className="text-xs text-zinc-400 mt-1 max-w-xl">
                    From single-counter chai cafes to multi-station steakhouses. Switch tiers in 1-click to see the UI adapt in real time.
                  </p>
                </div>

                <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 self-start sm:self-center">
                  <span className="text-[11px] text-zinc-400">Current Plan:</span>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-white text-zinc-950">
                    {currentTier}
                  </span>
                </div>
              </div>
            </div>

            {/* 3 Tier Columns */}
            <div className="p-6 sm:p-8 grid grid-cols-1 md:grid-cols-3 gap-5">
              {tiers.map((tier) => {
                const Icon = tier.icon;
                const isActive = currentTier === tier.id;

                return (
                  <div
                    key={tier.id}
                    className={`relative flex flex-col justify-between rounded-2xl p-5 border transition-all ${
                      isActive
                        ? 'bg-zinc-900 border-zinc-600 ring-2 ring-zinc-500/40 shadow-xl'
                        : 'bg-zinc-900/40 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    {isActive && (
                      <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-white text-zinc-950 shadow-sm flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                        <span>Active Tier</span>
                      </div>
                    )}

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="p-2 rounded-xl bg-zinc-800 text-white">
                          <Icon className="w-4 h-4 text-zinc-200" />
                        </div>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${tier.badgeColor}`}>
                          {tier.badge}
                        </span>
                      </div>

                      <h3 className="text-base font-bold text-white">{tier.name}</h3>
                      <p className="text-[11px] text-zinc-400 mb-3">{tier.subtitle}</p>

                      <div className="flex items-baseline gap-1 pb-3 mb-3 border-b border-zinc-800">
                        <span className="text-xl sm:text-2xl font-bold text-white tabular-nums">{tier.pricePKR}</span>
                        <span className="text-xs text-zinc-400">{tier.period}</span>
                        <span className="text-[10px] text-zinc-500 ml-1">({tier.priceUSD})</span>
                      </div>

                      <p className="text-[11px] text-zinc-400 leading-relaxed mb-4">
                        {tier.description}
                      </p>

                      <div className="space-y-1.5 mb-5 text-xs">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 block">
                          Included:
                        </span>
                        {tier.features.map((feat, idx) => (
                          <div key={idx} className="flex items-start gap-1.5 text-zinc-300 text-[11px]">
                            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                            <span>{feat}</span>
                          </div>
                        ))}

                        {tier.notIncluded.length > 0 && (
                          <>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-600 block pt-1.5">
                              Not in this tier:
                            </span>
                            {tier.notIncluded.map((feat, idx) => (
                              <div key={idx} className="flex items-start gap-1.5 text-zinc-600 text-[11px] line-through">
                                <X className="w-3.5 h-3.5 text-zinc-700 shrink-0 mt-0.5" />
                                <span>{feat}</span>
                              </div>
                            ))}
                          </>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-zinc-800">
                      <button
                        onClick={() => handleSelectTier(tier.id)}
                        disabled={isActive}
                        className={`w-full py-2.5 px-3 rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-all ${
                          isActive
                            ? 'bg-zinc-800 text-zinc-400 border border-zinc-700 cursor-default'
                            : `${tier.buttonBg} active:scale-95`
                        }`}
                      >
                        {isActive ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Currently Active</span>
                          </>
                        ) : (
                          <>
                            <span>Switch to {tier.name}</span>
                            <ArrowRight className="w-3 h-3" />
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Matrix Footer */}
            <div className="p-5 bg-zinc-900 border-t border-zinc-800 text-xs flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 rounded-lg bg-zinc-800 text-zinc-300">
                  <TrendingUp className="w-4 h-4 text-emerald-400" />
                </div>
                <p className="text-zinc-400 text-[11px]">
                  <strong>100% Hardware Agnostic:</strong> Runs on existing mobile phones & tablets without proprietary hardware leases.
                </p>
              </div>

              <button
                onClick={() => setIsPricingModalOpen(false)}
                className="px-4 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-semibold transition-colors shrink-0"
              >
                Close Matrix
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}


