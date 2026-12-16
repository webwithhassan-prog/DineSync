import MenuDetailsFields from '../components/MenuDetailsFields';
import { blankDetails } from '../utils/menuDetails';
import { readMenuPhoto } from '../utils/photo';
import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  TrendingUp,
  Users,
  Printer,
  X,
  Plus,
  Receipt,
  Utensils,
  Search,
  RotateCcw,
  Zap,
  Share2,
  Check,
  Flame,
  Edit2,
  Trash2,
  Upload,
  Minus,
  Image as ImageIcon,
  Sparkles,
  Percent,
  Save,
  LayoutGrid,
  QrCode,
  Wine,
  Palette,
  BookOpen,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useDineSync } from '../context/DineSyncContext';
import {
  checkoutTable,
  createMenuItem,
  updateMenuItem,
  deleteMenuItem,
  toggleMenuItem,
  updateTaxConfig,
  updatePreferences,
  createTable,
  updateTable,
  deleteTable,
} from '../services/api';
import { triggerHapticFeedback, triggerHapticLight } from '../utils/haptics';

// Table codes are four digits (1000-9999).
const newTableCode = () => {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 9000;
  return String(1000 + n);
};

export default function AdminView() {
  const {
    state,
    refreshState,
    showToast,
    setReceiptModalData,
    currentTier,
    setIsQrModalOpen,
    setPreviewTable,
  } = useDineSync();
  const [activeTab, setActiveTab] = useState('register'); // 'register' | 'menu'
  const [selectedTableNum, setSelectedTableNum] = useState(null);
  const [checkoutPaymentMethod, setCheckoutPaymentMethod] = useState('CASH'); // 'CASH' (5%) | 'CARD' (16%)
  const [isProcessingCheckout, setIsProcessingCheckout] = useState(false);
  const [whatsAppNumber, setWhatsAppNumber] = useState('');
  const [isWhatsAppInputOpen, setIsWhatsAppInputOpen] = useState(false);

  // Table Manager State
  const [isTableModalOpen, setIsTableModalOpen] = useState(false);
  const [editingTable, setEditingTable] = useState(null);
  const [tableFormData, setTableFormData] = useState({
    table_number: '',
    capacity: 4,
    section: 'Main Dining',
    active_pin: '00',
  });
  const [tableSectionFilter, setTableSectionFilter] = useState('ALL');
  const [isSavingTable, setIsSavingTable] = useState(false);

  const handleOpenAddTableModal = () => {
    triggerHapticLight();
    const maxNum = (state.tables || []).reduce((max, t) => Math.max(max, t.table_number), 0);
    const nextNum = maxNum + 1;
    const randomPin = newTableCode();
    setEditingTable(null);
    setTableFormData({
      table_number: nextNum,
      capacity: 4,
      section: 'Main Dining',
      active_pin: randomPin,
    });
    setIsTableModalOpen(true);
  };

  const handleOpenEditTableModal = (table) => {
    triggerHapticLight();
    setEditingTable(table);
    setTableFormData({
      table_number: table.table_number,
      capacity: table.capacity || 4,
      section: table.section || 'Main Dining',
      active_pin: /^\d{4}$/.test(table.active_pin || '') ? table.active_pin : newTableCode(),
    });
    setIsTableModalOpen(true);
  };

  const handleSaveTable = async (e) => {
    e.preventDefault();
    if (editingTable && !/^\d{4}$/.test(tableFormData.active_pin || '')) {
      showToast('The table code must be exactly 4 digits.', 'alert');
      return;
    }
    setIsSavingTable(true);
    try {
      if (editingTable) {
        await updateTable(editingTable.table_number, {
          capacity: parseInt(tableFormData.capacity, 10),
          section: tableFormData.section,
          active_pin: tableFormData.active_pin,
        });
        showToast(`Table ${editingTable.table_number} updated successfully!`, 'success');
      } else {
        await createTable({
          table_number: parseInt(tableFormData.table_number, 10),
          capacity: parseInt(tableFormData.capacity, 10),
          section: tableFormData.section,
        });
        showToast(`Table ${tableFormData.table_number} added to the floor!`, 'success');
      }
      setIsTableModalOpen(false);
      await refreshState();
    } catch (err) {
      showToast(`Error: ${err.message}`, 'alert');
    } finally {
      setIsSavingTable(false);
    }
  };

  const handleDeleteTable = async (tableNumber) => {
    triggerHapticFeedback('medium');
    if (!window.confirm(`Are you sure you want to delete Table ${tableNumber}?`)) return;
    try {
      await deleteTable(tableNumber);
      showToast(`Table ${tableNumber} removed from restaurant floor`, 'info');
      await refreshState();
    } catch (err) {
      showToast(`Failed to delete table: ${err.message}`, 'alert');
    }
  };

  // Menu Manager CRUD Drawer state
  const [selectedMenuCategory, setSelectedMenuCategory] = useState('All');
  const [menuSearch, setMenuSearch] = useState('');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isSavingDish, setIsSavingDish] = useState(false);
  const [newModifierInput, setNewModifierInput] = useState('');
  const [dishFormData, setDishFormData] = useState({
    ...blankDetails,
    id: null,
    name: '',
    category: 'Burgers',
    station: 'GRILL',
    price: '',
    stock_count: 15,
    is_available: true,
    image_url: '',
    modifiers: [],
  });

  // Dynamic Tax Engine Rates from Config
  const cashTaxRate = state?.config?.cash_tax_rate ?? 5.0;
  const cardTaxRate = state?.config?.card_tax_rate ?? 16.0;
  const serviceChargeRate = state?.config?.service_charge_rate ?? 0.0;
  const [customTaxOverride, setCustomTaxOverride] = useState('');

  // Tax form state for Tax & Billing tab
  const [taxForm, setTaxForm] = useState({
    cash_tax_rate: cashTaxRate,
    card_tax_rate: cardTaxRate,
    service_charge_rate: serviceChargeRate,
    require_table_code: !!state?.config?.require_table_code,
  });

  useEffect(() => {
    if (state?.config) {
      setTaxForm({
        cash_tax_rate: state.config.cash_tax_rate ?? 5.0,
        card_tax_rate: state.config.card_tax_rate ?? 16.0,
        service_charge_rate: state.config.service_charge_rate ?? 0.0,
        require_table_code: !!state.config.require_table_code,
      });
    }
  }, [state?.config]);

  const handleSaveTaxRates = async (e) => {
    e.preventDefault();
    try {
      await updateTaxConfig({
        cash_tax_rate: parseFloat(taxForm.cash_tax_rate),
        card_tax_rate: parseFloat(taxForm.card_tax_rate),
        service_charge_rate: parseFloat(taxForm.service_charge_rate || 0),
        require_table_code: !!taxForm.require_table_code,
      });
      refreshState();
      showToast('Tax and guest access settings saved.', 'success');
    } catch (err) {
      showToast(`Failed to save tax rates: ${err.message}`, 'alert');
    }
  };

  // Simple mode (default) shows only what a busy shift needs.
  // On phones, scroll to the bill after picking a table.
  const showBillOnPhone = () => {
    if (!window.matchMedia?.('(max-width: 1023px)').matches) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(() => {
      const bill = document.getElementById('cashier-bill');
      if (bill) window.scrollTo({ top: bill.getBoundingClientRect().top + window.scrollY - 88, behavior: still ? 'auto' : 'smooth' });
    }, 450);
  };
  const simpleMode = state?.config?.simple_mode !== false;
  const cashierRank = (t) => (t.status === 'BILL_REQUESTED' ? 0 : t.active_session ? 1 : 2);
  const sortedTables = [...(state.tables || [])].sort((a, b) => cashierRank(a) - cashierRank(b) || a.table_number - b.table_number);
  const registerTables = simpleMode ? sortedTables.filter((t) => t.status !== 'FREE') : (state.tables || []);
  const freeTables = simpleMode ? sortedTables.filter((t) => t.status === 'FREE') : [];

  // Start on the table that most needs the cashier (bill requested first).
  useEffect(() => {
    if (selectedTableNum !== null || !state.tables?.length) return;
    const pick = state.tables.find((t) => t.status === 'BILL_REQUESTED')
      || state.tables.find((t) => t.active_session)
      || state.tables[0];
    setSelectedTableNum(pick.table_number);
  }, [state.tables, selectedTableNum]);

  // Find currently selected table
  const selectedTable = state.tables.find((t) => t.table_number === selectedTableNum);
  const session = selectedTable?.active_session;
  // Oldest first, so "Round 1" matches the kitchen's first ticket.
  const sessionOrders = [...(session?.orders || [])].sort((a, b) => a.id - b.id);

  // Calculate taxes & totals for checkout preview
  const subtotal = session?.subtotal || 0;
  // Overrides must be 0-100; anything else is ignored.
  const overrideNumber = customTaxOverride === '' ? null : Number(customTaxOverride);
  const overrideInvalid = overrideNumber !== null && !(overrideNumber >= 0 && overrideNumber <= 100);
  const activeTaxRate = overrideNumber !== null && !overrideInvalid
    ? overrideNumber
    : (checkoutPaymentMethod === 'CASH' ? cashTaxRate : cardTaxRate);
  const taxRatePercent = activeTaxRate;
  const taxAmount = Math.round(subtotal * (activeTaxRate / 100) * 100) / 100;
  const serviceChargeAmount = Math.round(subtotal * serviceChargeRate) / 100;
  const grandTotal = Math.round((subtotal + taxAmount + serviceChargeAmount) * 100) / 100;

  // Handle Checkout
  const handleCheckout = async () => {
    if (!session) {
      showToast('No active session on this table to checkout', 'alert');
      return;
    }
    if (sessionOrders.some(order => ['PENDING', 'COOKING'].includes(order.status))) {
      showToast('Finish preparing all orders before settling this table.', 'alert');
      return;
    }
    if (overrideInvalid) {
      showToast('Enter a tax override between 0 and 100, or clear it.', 'alert');
      return;
    }
    if (!window.confirm(`Confirm PKR ${grandTotal.toFixed(2)} was received ${checkoutPaymentMethod === 'CARD' ? 'through your card terminal' : 'in cash'}. This records the payment and closes the table.`)) return;
    setIsProcessingCheckout(true);
    triggerHapticFeedback('heavy');
    try {
      const res = await checkoutTable(
        selectedTableNum, 
        checkoutPaymentMethod, 
        overrideNumber,
        session.id
      );
      if (res.receipt) {
        setReceiptModalData(res.receipt);
      }
      showToast(`Table ${selectedTableNum} settled via ${checkoutPaymentMethod}!`, 'success');
      refreshState();
    } catch (err) {
      showToast(`Checkout failed: ${err.message}`, 'alert');
    } finally {
      setIsProcessingCheckout(false);
    }
  };

  const handlePrintReceipt = () => {
    triggerHapticLight();
    window.print();
  };

  const handleWhatsAppSend = () => {
    if (!whatsAppNumber.trim()) {
      showToast('Please enter a guest phone number', 'alert');
      return;
    }
    const cleanPhone = whatsAppNumber.replace(/\D/g, '');
    const text = encodeURIComponent(
      `*Bill estimate — Table ${selectedTableNum}*\n` +
      `Subtotal: PKR ${subtotal.toLocaleString()}\n` +
      `Tax (${taxRatePercent}%): PKR ${taxAmount.toLocaleString()}\n` +
      `Service charge: PKR ${serviceChargeAmount.toLocaleString()}\n` +
      `*Estimated total: PKR ${grandTotal.toLocaleString()}*\n\n` +
      `Thank you for dining with us!`
    );
    window.open(`https://wa.me/${cleanPhone}?text=${text}`, '_blank');
    showToast('Bill estimate opened in WhatsApp.', 'success');
  };

  // Open Add Dish Drawer
  const handleOpenAddDish = () => {
    triggerHapticLight();
    setDishFormData({
      ...blankDetails,
      id: null,
      name: '',
      category: 'Burgers',
      station: 'GRILL',
      price: '',
      stock_count: 15,
      is_available: true,
      image_url: '',
      modifiers: ['Extra Cheese', 'Spicy'],
    });
    setNewModifierInput('');
    setIsDrawerOpen(true);
  };

  // Open Edit Dish Drawer
  const handleOpenEditDish = (item) => {
    triggerHapticLight();
    setDishFormData({
      ...blankDetails,
      ...item,
      id: item.id,
      name: item.name,
      category: item.category || 'Burgers',
      station: item.station || 'GRILL',
      price: item.price,
      stock_count: item.stock_count ?? 15,
      is_available: item.is_available,
      image_url: item.image_url || '',
      modifiers: Array.isArray(item.modifiers) ? [...item.modifiers] : [],
    });
    setNewModifierInput('');
    setIsDrawerOpen(true);
  };

  const handleCloseDrawer = () => {
    setIsDrawerOpen(false);
  };

  // Add / Remove Modifier Chips
  const handleAddModifierChip = (e) => {
    if (e) e.preventDefault();
    const trimmed = newModifierInput.trim();
    if (!trimmed) return;
    if (!dishFormData.modifiers.includes(trimmed)) {
      setDishFormData((prev) => ({
        ...prev,
        modifiers: [...prev.modifiers, trimmed],
      }));
    }
    setNewModifierInput('');
  };

  const handleRemoveModifierChip = (idxToRemove) => {
    setDishFormData((prev) => ({
      ...prev,
      modifiers: prev.modifiers.filter((_, idx) => idx !== idxToRemove),
    }));
  };

  // Dual Mode Image: Client-side Canvas Image Compression
  const handleImageFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try { const image_url = await readMenuPhoto(file); setDishFormData(current=>({...current,image_url})); showToast('Photo ready to save.', 'success'); }
    catch(error) { showToast(error.message, 'alert'); }
  };

  // Save Dish (Create or Update)
  const handleSaveDish = async (e) => {
    e.preventDefault();
    if (!dishFormData.name || !dishFormData.price) {
      showToast('Please provide a name and price', 'alert');
      return;
    }
    setIsSavingDish(true);
    triggerHapticFeedback('medium');
    try {
      const payload = {
        ...Object.fromEntries(Object.keys(blankDetails).map(key=>[key,dishFormData[key]??blankDetails[key]])),
        name: dishFormData.name,
        category: dishFormData.category,
        station: dishFormData.station,
        price: parseFloat(dishFormData.price),
        stock_count: parseInt(dishFormData.stock_count || 0, 10),
        is_available: dishFormData.is_available,
        image_url: dishFormData.image_url.trim(),
        modifiers: dishFormData.modifiers,
      };

      if (dishFormData.id) {
        await updateMenuItem(dishFormData.id, payload);
        showToast(`Updated "${dishFormData.name}" successfully!`, 'success');
      } else {
        await createMenuItem(payload);
        showToast(`Added "${dishFormData.name}" to menu!`, 'success');
      }

      setIsDrawerOpen(false);
      refreshState();
    } catch (err) {
      showToast(`Error saving dish: ${err.message}`, 'alert');
    } finally {
      setIsSavingDish(false);
    }
  };

  // Delete Dish
  const handleDeleteDish = async (itemId, itemName) => {
    if (!window.confirm(`Are you sure you want to delete "${itemName}"? This action cannot be undone.`)) {
      return;
    }
    triggerHapticFeedback('heavy');
    try {
      await deleteMenuItem(itemId);
      showToast(`Deleted "${itemName}" from menu.`, 'info');
      refreshState();
    } catch (err) {
      showToast(`Failed to delete: ${err.message}`, 'alert');
    }
  };

  // Inline Stock Counter +/-
  const handleInlineStockChange = async (item, delta) => {
    triggerHapticLight();
    const newStock = Math.max(0, (item.stock_count ?? 15) + delta);
    try {
      await updateMenuItem(item.id, {
        stock_count: newStock,
        is_available: newStock > 0 ? item.is_available : false,
      });
      refreshState();
    } catch (err) {
      showToast(`Stock update failed: ${err.message}`, 'alert');
    }
  };

  const handleToggleStock = async (itemId, name) => {
    triggerHapticLight();
    try {
      await toggleMenuItem(itemId);
      showToast(`Updated availability for ${name}`, 'info');
      refreshState();
    } catch (err) {
      showToast(`Failed to toggle: ${err.message}`, 'alert');
    }
  };

  const categories = ['All', 'Starters', 'Mains', 'BBQ', 'Burgers', 'Drinks', 'Desserts'];

  const filteredCatalog = useMemo(() => {
    return state.menu_items.filter((item) => {
      const matchCat = selectedMenuCategory === 'All' || item.category === selectedMenuCategory;
      const matchQuery =
        item.name.toLowerCase().includes(menuSearch.toLowerCase()) ||
        item.category.toLowerCase().includes(menuSearch.toLowerCase());
      return matchCat && matchQuery;
    });
  }, [state.menu_items, selectedMenuCategory, menuSearch]);

  const kpis = state.daily_stats || {
    today_revenue: 0,
    total_orders: 0,
    active_tables: 0,
    top_selling_dishes: [],
  };

  return (
    <div className="ds-operational min-h-screen bg-zinc-100/60 p-4 sm:p-6 lg:p-8 pb-24 text-zinc-900 selection:bg-zinc-900 selection:text-white">
      <div className="max-w-7xl mx-auto space-y-6">
        
        {/* Top Header: Swiss Minimal Dashboard */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-1">
          <div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 className="font-display text-2xl sm:text-[28px] font-normal tracking-tight text-zinc-900">
                {state.config?.restaurant_name || 'DineSync Grill & Café'}
              </h1>
              <span className={`text-xs font-mono font-bold uppercase px-2 py-0.5 rounded-full border ${
                currentTier === 'LITE'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : currentTier === 'PRO'
                  ? 'bg-amber-50 text-amber-900 border-amber-200'
                  : 'bg-zinc-900 text-white border-zinc-900 shadow-xs'
              }`}>
                {currentTier} PLAN
              </span>
            </div>
            <p className="text-xs text-zinc-500 mt-0.5">
              A clear view of your tables, bills, and menu.
            </p>
          </div>

          {/* Tab Switcher */}
          <div className="ds-scroll-x flex bg-white p-0.5 rounded-xl border border-zinc-200 shadow-xs relative max-w-full overflow-x-auto self-stretch sm:self-auto">
            <button
              onClick={() => {
                triggerHapticLight();
                setActiveTab('register');
              }}
              className={`relative z-10 flex shrink-0 whitespace-nowrap items-center gap-1.5 px-3.5 min-h-10 rounded-lg text-xs font-medium transition-colors ${
                activeTab === 'register' ? 'text-zinc-950 font-semibold' : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {activeTab === 'register' && (
                <motion.div
                  layoutId="adminTab"
                  className="absolute inset-0 bg-zinc-100 rounded-lg shadow-xs -z-10"
                  transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                />
              )}
              <Receipt className="w-3.5 h-3.5" />
              <span>Bills</span>
            </button>

            <button
              onClick={() => {
                triggerHapticLight();
                setActiveTab('menu');
              }}
              className={`relative z-10 flex shrink-0 whitespace-nowrap items-center gap-1.5 px-3.5 min-h-10 rounded-lg text-xs font-medium transition-colors ${
                activeTab === 'menu' ? 'text-zinc-950 font-semibold' : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {activeTab === 'menu' && (
                <motion.div
                  layoutId="adminTab"
                  className="absolute inset-0 bg-zinc-100 rounded-lg shadow-xs -z-10"
                  transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                />
              )}
              <Utensils className="w-3.5 h-3.5" />
              <span>Menu</span>
            </button>

            <button
              onClick={() => {
                triggerHapticLight();
                setActiveTab('tax');
              }}
              className={`relative z-10 flex shrink-0 whitespace-nowrap items-center gap-1.5 px-3.5 min-h-10 rounded-lg text-xs font-medium transition-colors ${
                activeTab === 'tax' ? 'text-zinc-950 font-semibold' : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {activeTab === 'tax' && (
                <motion.div
                  layoutId="adminTab"
                  className="absolute inset-0 bg-zinc-100 rounded-lg shadow-xs -z-10"
                  transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                />
              )}
              <Percent className="w-3.5 h-3.5" />
              <span>Tax & settings</span>
            </button>

            <button
              onClick={() => {
                triggerHapticLight();
                setActiveTab('tables');
              }}
              className={`relative z-10 flex shrink-0 whitespace-nowrap items-center gap-1.5 px-3.5 min-h-10 rounded-lg text-xs font-medium transition-colors ${
                activeTab === 'tables' ? 'text-zinc-950 font-semibold' : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {activeTab === 'tables' && (
                <motion.div
                  layoutId="adminTab"
                  className="absolute inset-0 bg-zinc-100 rounded-lg shadow-xs -z-10"
                  transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                />
              )}
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Tables ({state.tables.length})</span>
            </button>
          </div>
        </div>

        {/* 4 Clean Minimal KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white rounded-2xl p-4 border border-zinc-200/80 shadow-xs">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400 block">
              Today's Revenue
            </span>
            <div className="text-xl sm:text-2xl font-bold text-zinc-900 mt-1 tabular-nums">
              PKR {Math.round(kpis.today_revenue || 0).toLocaleString()}
            </div>
            <span className="text-xs text-emerald-600 font-medium flex items-center gap-1 mt-1">
              <TrendingUp className="w-3 h-3" /> Live synced
            </span>
          </div>

          <div className="bg-white rounded-2xl p-4 border border-zinc-200/80 shadow-xs">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400 block">
              Active Tables
            </span>
            <div className="text-xl sm:text-2xl font-bold text-zinc-900 mt-1 tabular-nums">
              {kpis.active_tables || 0} / {state.tables.length}
            </div>
            <span className="text-xs text-zinc-500 font-medium mt-1 block">
              {state.tables.filter((t) => t.status === 'FREE').length} tables ready
            </span>
          </div>

          <div className="bg-white rounded-2xl p-4 border border-zinc-200/80 shadow-xs">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400 block">
              Orders Today
            </span>
            <div className="text-xl sm:text-2xl font-bold text-zinc-900 mt-1 tabular-nums">
              {kpis.total_orders || 0}
            </div>
            <span className="text-xs text-zinc-500 font-medium mt-1 block">Kitchen rounds received today</span>
          </div>

          <div className="bg-white rounded-2xl p-4 border border-zinc-200/80 shadow-xs">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400 block">
              Top Selling Dish
            </span>
            <div className="text-base font-bold text-zinc-900 mt-1 truncate">
              {kpis.top_selling_dishes?.[0]?.name || 'No orders yet'}
            </div>
            <span className="text-xs text-amber-600 font-medium mt-1 block tabular-nums">
              {kpis.top_selling_dishes?.[0] ? `${kpis.top_selling_dishes[0].qty} portions ordered today` : 'Appears after the first order today'}
            </span>
          </div>
        </div>

        {/* TAB 1: CHECKOUT REGISTER & THERMAL PAPER RECEIPT */}
        {activeTab === 'register' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            
            {/* Left 7 Columns: Active Tables & Live Bills List */}
            <div className="lg:col-span-7 bg-white rounded-3xl border border-zinc-200/90 p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-zinc-100 text-xs">
                <div>
                  <h3 className="font-bold text-zinc-900">{simpleMode ? 'Tables with a bill' : 'All tables'}</h3>
                  <p className="text-zinc-500 text-xs">Pick a table to see its bill.</p>
                </div>
              </div>

              {simpleMode && registerTables.length === 0 && (
                <p className="py-6 text-center text-sm text-zinc-500">No running bills right now.</p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {registerTables.map((table) => {
                  const isSelected = selectedTableNum === table.table_number;
                  const isFree = table.status === 'FREE';
                  const activeSess = table.active_session;
                  const ordersCount = activeSess?.orders?.length || 0;
                  const billRequested = table.status === 'BILL_REQUESTED';

                  return (
                    <button
                      key={table.id}
                      onClick={() => {
                        triggerHapticLight();
                        setSelectedTableNum(table.table_number);
                        showBillOnPhone();
                      }}
                      className={`p-3.5 rounded-2xl border text-left transition-all relative ${
                        isSelected
                          ? 'border-zinc-950 bg-zinc-50 ring-2 ring-zinc-950/10 shadow-sm'
                          : 'border-zinc-200 bg-white hover:border-zinc-300'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              billRequested ? 'bg-rose-500' : isFree ? 'bg-emerald-500' : 'bg-amber-500'
                            }`}
                          />
                          <span className="font-bold text-xs text-zinc-900">Table {table.table_number}</span>
                        </div>
                        {billRequested ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">
                            <Receipt className="w-3 h-3" aria-hidden="true" />
                            Bill requested
                          </span>
                        ) : (
                          <span className="font-mono text-xs text-zinc-500 bg-zinc-100 px-1.5 py-0.5 rounded border border-zinc-200">
                            {isFree ? 'Free' : `Code ${table.active_pin}`}
                          </span>
                        )}
                      </div>

                      <div className="mt-3 flex items-baseline justify-between text-xs">
                        <span className="text-xs text-zinc-400">
                          {isFree ? 'Ready for guests' : `${ordersCount} ${ordersCount === 1 ? 'round' : 'rounds'} placed`}
                        </span>
                        <span className="font-semibold text-zinc-900 tabular-nums">
                          PKR {activeSess?.subtotal?.toLocaleString() || 0}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {freeTables.length > 0 && (
                <div className="mt-4 pt-4 border-t border-zinc-100 flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-zinc-500">Free tables:</span>
                  {freeTables.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => { triggerHapticLight(); setSelectedTableNum(t.table_number); showBillOnPhone(); }}
                      aria-label={`Table ${t.table_number}, free`}
                      className={`min-w-9 px-2.5 py-1.5 rounded-lg border font-semibold text-zinc-700 ${selectedTableNum === t.table_number ? 'border-zinc-950 bg-zinc-50' : 'border-zinc-200 bg-white hover:border-zinc-300'}`}
                    >
                      {t.table_number}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Right 5 Columns: 80mm Animated Monospace Thermal Receipt */}
            <div id="cashier-bill" className="lg:col-span-5 space-y-4 scroll-mt-24">
              <AnimatePresence mode="wait">
                <motion.div
                  key={selectedTableNum}
                  initial={{ opacity: 0, y: -24 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -16 }}
                  transition={{ type: 'spring', damping: 24, stiffness: 300 }}
                  className="bg-white border border-zinc-200/90 rounded-2xl shadow-xl overflow-hidden max-w-[340px] mx-auto"
                >
                  {/* Paper Receipt Body */}
                  <div id="thermal-receipt-printable" className="p-5 font-mono text-xs text-zinc-800 space-y-3">
                    <div className="text-center pb-2 border-b border-dashed border-zinc-300">
                      <h4 className="font-bold text-sm tracking-tight text-zinc-950">
                        {state.config?.restaurant_name || 'Dinesync Grill & Café'}
                      </h4>
                      <p className="text-xs text-zinc-500 mt-0.5">Bill estimate / Awaiting payment</p>
                      <div className="flex justify-between text-xs text-zinc-500 mt-2">
                        <span>Table #{selectedTableNum}</span>
                        <span>Session #{session?.id || '—'}</span>
                      </div>
                    </div>

                    {/* Ordered Items */}
                    <div className="space-y-1.5 py-1 divide-y divide-dashed divide-zinc-200 text-xs">
                      {sessionOrders.length === 0 ? (
                        <div className="py-4 text-center text-zinc-400">No active bill for Table {selectedTableNum}</div>
                      ) : (
                        sessionOrders.map((ord, oIdx) => (
                          <div key={oIdx} className="pt-1.5 space-y-1">
                            <div className="flex justify-between text-xs text-zinc-400 font-semibold uppercase">
                              <span>Round {oIdx + 1} ({ord.ordered_by})</span>
                            </div>
                            {ord.items.map((it, iIdx) => (
                              <div key={iIdx} className="flex justify-between">
                                <span className="truncate mr-2">{it.qty}x {it.name}</span>
                                <span className="tabular-nums">PKR {(it.price * it.qty).toLocaleString()}</span>
                              </div>
                            ))}
                          </div>
                        ))
                      )}
                    </div>

                    {/* Payment Method Toggle & Tax Recalculation */}
                    <div className="pt-2 border-t border-dashed border-zinc-300 space-y-2">
                      <div className="flex bg-zinc-100 p-0.5 rounded-lg text-xs">
                        <button
                          onClick={() => {
                            setCheckoutPaymentMethod('CASH');
                            setCustomTaxOverride('');
                          }}
                          className={`flex-1 py-1 rounded font-semibold transition-all ${
                            checkoutPaymentMethod === 'CASH' && customTaxOverride === '' ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-500'
                          }`}
                        >
                          Cash ({cashTaxRate}% Tax)
                        </button>
                        <button
                          onClick={() => {
                            setCheckoutPaymentMethod('CARD');
                            setCustomTaxOverride('');
                          }}
                          className={`flex-1 py-1 rounded font-semibold transition-all ${
                            checkoutPaymentMethod === 'CARD' && customTaxOverride === '' ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-500'
                          }`}
                        >
                          Card ({cardTaxRate}% GST)
                        </button>
                      </div>

                      {/* Cashier Custom Tax Override Input (advanced; hidden in simple mode) */}
                      {!simpleMode && <div className="flex items-center justify-between text-xs bg-zinc-50 px-2 py-1 rounded-lg border border-zinc-200">
                        <span className="text-zinc-500 font-medium">Custom Tax Override:</span>
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.5"
                            placeholder={activeTaxRate.toString()}
                            value={customTaxOverride}
                            onChange={(e) => setCustomTaxOverride(e.target.value)}
                            className="w-12 px-1.5 py-0.5 bg-white border border-zinc-300 rounded text-right text-xs font-bold text-zinc-900 focus:outline-none"
                          />
                          <span className="text-zinc-400 font-bold">%</span>
                          {customTaxOverride !== '' && (
                            <button
                              onClick={() => setCustomTaxOverride('')}
                              className="text-xs text-zinc-400 hover:text-zinc-700 ml-1 font-bold flex items-center justify-center p-0.5"
                              title="Reset to default rate"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>}
                      {overrideInvalid && (
                        <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-2 py-1">
                          Tax override must be between 0 and 100. The standard rate is shown until it is corrected.
                        </p>
                      )}

                      <div className="space-y-1 text-xs">
                        <div className="flex justify-between text-zinc-500">
                          <span>Subtotal:</span>
                          <span className="tabular-nums">PKR {subtotal.toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between text-zinc-500">
                          <span>Tax ({taxRatePercent}%):</span>
                          <span className="tabular-nums">PKR {taxAmount.toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between text-zinc-500"><span>Service charge ({serviceChargeRate}%):</span><span>PKR {serviceChargeAmount.toFixed(2)}</span></div>
                        <div className="pt-1.5 border-t border-zinc-900 flex justify-between font-bold text-sm text-zinc-950">
                          <span>Total Amount:</span>
                          <span className="tabular-nums">PKR {grandTotal.toLocaleString()}</span>
                        </div>
                      </div>
                    </div>

                    <div className="text-center pt-2 text-xs text-zinc-400 border-t border-dashed border-zinc-300">
                      *** Thank You for Visiting! ***
                    </div>
                  </div>

                  {/* Paper bottom serration visual */}
                  <div className="h-2.5 bg-zinc-100 border-t border-zinc-200 serrated-bottom" />

                  {/* Actions Bar */}
                  <div className="p-4 bg-zinc-50 border-t border-zinc-200 space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={handlePrintReceipt}
                        className="py-2 px-3 bg-white hover:bg-zinc-100 text-zinc-800 rounded-xl text-xs font-semibold border border-zinc-200 transition-colors flex items-center justify-center gap-1.5 active:scale-95 shadow-2xs"
                      >
                        <Printer className="w-3.5 h-3.5 text-zinc-600" />
                        <span>Print</span>
                      </button>

                      <button
                        onClick={() => setIsWhatsAppInputOpen(!isWhatsAppInputOpen)}
                        className="py-2 px-3 bg-white hover:bg-zinc-100 text-zinc-800 rounded-xl text-xs font-semibold border border-zinc-200 transition-colors flex items-center justify-center gap-1.5 active:scale-95 shadow-2xs"
                      >
                        <Share2 className="w-3.5 h-3.5 text-emerald-600" />
                        <span>WhatsApp</span>
                      </button>
                    </div>

                    {isWhatsAppInputOpen && (
                      <div className="flex items-center gap-1.5 pt-1">
                        <input
                          type="text"
                          value={whatsAppNumber}
                          onChange={(e) => setWhatsAppNumber(e.target.value)}
                          placeholder="e.g. 923001234567"
                          className="flex-1 px-3 py-1.5 bg-white border border-zinc-200 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-zinc-900"
                        />
                        <button
                          onClick={handleWhatsAppSend}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold"
                        >
                          Send
                        </button>
                      </div>
                    )}

                    <p className="text-xs text-zinc-600">Collect cash or complete payment on your card terminal first.</p>
                    <button
                      onClick={handleCheckout}
                      disabled={isProcessingCheckout || !session}
                      className="w-full py-2.5 bg-zinc-950 hover:bg-zinc-900 disabled:opacity-40 text-white rounded-xl text-xs font-semibold shadow-md transition-all active:scale-95 flex items-center justify-center gap-2"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{isProcessingCheckout ? 'Settling...' : `Settle & Close Table ${selectedTableNum}`}</span>
                    </button>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        )}

        {/* TAB 2: MENU CATALOG MANAGEMENT (FULL CRUD UPGRADE) */}
        {activeTab === 'menu' && (
          <div className="bg-white rounded-3xl border border-zinc-200/90 p-5 shadow-xs space-y-4">
            
            {/* Top Action Bar */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-zinc-100">
              <div>
                <h3 className="font-bold text-sm text-zinc-900">Menu Catalog & Recipe Routing</h3>
                <p className="text-xs text-zinc-400">
                  Full CRUD: Add, edit prices, upload photos, manage modifiers & 86 stock
                </p>
                <div className="flex flex-wrap gap-2 mt-2">
                  <Link to="/menu-design" className="ds-button ds-button-secondary ds-button-small"><Palette className="w-3.5 h-3.5" />Design the guest menu</Link>
                  <Link to="/menu-print" className="ds-button ds-button-quiet ds-button-small"><BookOpen className="w-3.5 h-3.5" />Print the menu</Link>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {/* Search Bar */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-zinc-400" />
                  <input
                    type="text"
                    value={menuSearch}
                    onChange={(e) => setMenuSearch(e.target.value)}
                    placeholder="Search dishes..."
                    className="pl-8 pr-3 py-1.5 bg-zinc-50 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-zinc-900 placeholder:text-zinc-400 w-48"
                  />
                </div>

                {/* + Add New Dish Primary Button */}
                <button
                  onClick={handleOpenAddDish}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 bg-zinc-950 hover:bg-zinc-900 text-white rounded-xl text-xs font-semibold shadow-xs active:scale-95 transition-all"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>+ Add New Dish</span>
                </button>
              </div>
            </div>

            {/* Category Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
              {categories.map((cat) => {
                const isSelected = selectedMenuCategory === cat;
                return (
                  <button
                    key={cat}
                    onClick={() => {
                      triggerHapticLight();
                      setSelectedMenuCategory(cat);
                    }}
                    className={`px-3 py-1 rounded-full text-xs font-medium transition-all whitespace-nowrap active:scale-95 ${
                      isSelected
                        ? 'bg-zinc-900 text-white font-semibold shadow-xs'
                        : 'bg-zinc-100 hover:bg-zinc-200/80 text-zinc-600'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            {/* Product Catalog Rows */}
            <div className="space-y-2.5">
              {filteredCatalog.length === 0 ? (
                <div className="text-center py-12 text-zinc-400 text-xs">
                  <Utensils className="w-8 h-8 mx-auto mb-2 text-zinc-300" />
                  <p>No dishes found matching your criteria.</p>
                </div>
              ) : (
                filteredCatalog.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 bg-white rounded-2xl border border-zinc-200/90 shadow-xs hover:border-zinc-300 transition-all flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                  >
                    {/* Left: Thumbnail & Details */}
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={item.image_url}
                        alt={item.name}
                        className="w-16 h-16 min-w-[64px] max-w-[64px] rounded-2xl object-cover bg-zinc-100 border border-zinc-200/80 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h4 className="font-bold text-zinc-900 text-sm truncate">{item.name}</h4>
                          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-700 border border-zinc-200 shrink-0">
                            {item.category}
                          </span>
                          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 shrink-0 flex items-center gap-1">
                            {item.station === 'DRINK_BAR' ? (
                              <>
                                <Wine className="w-3 h-3 text-amber-600" />
                                <span>Bar</span>
                              </>
                            ) : item.station === 'FRYER' ? (
                              <>
                                <Utensils className="w-3 h-3 text-amber-600" />
                                <span>Fryer</span>
                              </>
                            ) : (
                              <>
                                <Flame className="w-3 h-3 text-rose-500" />
                                <span>Grill</span>
                              </>
                            )}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 mt-1 text-zinc-500 text-xs">
                          <span className="font-bold text-zinc-900 tabular-nums">
                            PKR {item.price.toLocaleString()}
                          </span>
                          <span>·</span>
                          <span className="text-zinc-400 truncate max-w-[280px]">
                            {item.modifiers && item.modifiers.length > 0
                              ? item.modifiers.join(', ')
                              : 'No modifiers'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Right: Actions */}
                    <div className="flex items-center justify-between md:justify-end gap-2.5 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-zinc-100">
                      {/* Inline Stock Counter */}
                      <div className="flex items-center gap-1 bg-zinc-50 border border-zinc-200 rounded-xl px-2 py-1 text-xs">
                        <button
                          onClick={() => handleInlineStockChange(item, -1)}
                          title="Decrease stock"
                          className="w-5 h-5 flex items-center justify-center text-zinc-500 hover:text-zinc-900 font-bold active:scale-90"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-mono font-bold text-zinc-800 px-1.5 min-w-[26px] text-center tabular-nums">
                          {item.stock_count ?? 15}
                        </span>
                        <button
                          onClick={() => handleInlineStockChange(item, 1)}
                          title="Increase stock"
                          className="w-5 h-5 flex items-center justify-center text-zinc-500 hover:text-zinc-900 font-bold active:scale-90"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      {/* 1-Click Available Toggle Switch */}
                      <button
                        onClick={() => handleToggleStock(item.id, item.name)}
                        className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-all active:scale-95 ${
                          item.is_available
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        {item.is_available ? 'Available' : '86 Sold'}
                      </button>

                      {/* Edit Button */}
                      <button
                        onClick={() => handleOpenEditDish(item)}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-semibold transition-all active:scale-95"
                        title="Edit Dish"
                      >
                        <Edit2 className="w-3.5 h-3.5 text-zinc-600" />
                        <span>Edit</span>
                      </button>

                      {/* Delete Button */}
                      <button
                        onClick={() => handleDeleteDish(item.id, item.name)}
                        className="p-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 transition-all active:scale-95"
                        title="Delete Dish"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB 3: TAX & BILLING CONFIGURATION */}
        {activeTab === 'tax' && (
          <div className="bg-white rounded-3xl border border-zinc-200/90 p-6 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-100">
              <div className="flex items-center gap-3">
                <span className="p-2.5 rounded-2xl bg-indigo-50 text-indigo-600 border border-indigo-100">
                  <Percent className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="font-bold text-base text-zinc-900">Custom Tax Engine & Billing Configuration</h3>
                  <p className="text-xs text-zinc-500">Configure real-time tax percentages for Cash vs Card transactions</p>
                </div>
              </div>
            </div>

            <form onSubmit={handleSaveTaxRates} className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-zinc-50 rounded-2xl p-4 border border-zinc-200/80 space-y-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-zinc-700 block">
                    Cash Payment Tax %
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      required
                      value={taxForm.cash_tax_rate}
                      onChange={(e) => setTaxForm({ ...taxForm, cash_tax_rate: e.target.value })}
                      className="w-full bg-white border border-zinc-300 rounded-xl pl-3 pr-8 py-2.5 text-sm font-bold text-zinc-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-zinc-950"
                    />
                    <span className="absolute right-3 top-2.5 text-sm font-bold text-zinc-400">%</span>
                  </div>
                  <p className="text-xs text-zinc-500">Standard cash rate applied at checkout & split bill</p>
                </div>

                <div className="bg-zinc-50 rounded-2xl p-4 border border-zinc-200/80 space-y-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-zinc-700 block">
                    Card Payment GST %
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      required
                      value={taxForm.card_tax_rate}
                      onChange={(e) => setTaxForm({ ...taxForm, card_tax_rate: e.target.value })}
                      className="w-full bg-white border border-zinc-300 rounded-xl pl-3 pr-8 py-2.5 text-sm font-bold text-zinc-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-zinc-950"
                    />
                    <span className="absolute right-3 top-2.5 text-sm font-bold text-zinc-400">%</span>
                  </div>
                  <p className="text-xs text-zinc-500">Provincial Revenue Authority (PRA/SRB) electronic rate</p>
                </div>

                <div className="bg-zinc-50 rounded-2xl p-4 border border-zinc-200/80 space-y-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-zinc-700 block">
                    Service Charge % (Optional)
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={taxForm.service_charge_rate}
                      onChange={(e) => setTaxForm({ ...taxForm, service_charge_rate: e.target.value })}
                      className="w-full bg-white border border-zinc-300 rounded-xl pl-3 pr-8 py-2.5 text-sm font-bold text-zinc-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-zinc-950"
                    />
                    <span className="absolute right-3 top-2.5 text-sm font-bold text-zinc-400">%</span>
                  </div>
                  <p className="text-xs text-zinc-500">Optional staff tip/service fee</p>
                </div>
              </div>

              {/* Simple screens: hides advanced tools for the whole team. Saves at once. */}
              <label className="flex items-start gap-3 bg-zinc-50 rounded-2xl p-4 border border-zinc-200/80 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-1 h-5 w-5 shrink-0 accent-emerald-800"
                  checked={simpleMode}
                  onChange={async (e) => {
                    const turnOn = e.target.checked;
                    try {
                      await updatePreferences({ simple_mode: turnOn });
                      refreshState();
                      showToast(turnOn ? 'Simple screens on' : 'Advanced tools shown', 'success');
                    } catch (err) {
                      showToast(`Could not save: ${err.message}`, 'alert');
                    }
                  }}
                />
                <span>
                  <span className="text-sm font-bold text-zinc-900 block">Simple screens</span>
                  <span className="text-xs text-zinc-600 block mt-1">
                    On: staff see only what a busy shift needs. Free tables fold into one line, and the custom tax box and kitchen station filters are hidden.
                    Off: every advanced tool is shown.
                  </span>
                </span>
              </label>

              {/* How guests join a table */}
              <label className="flex items-start gap-3 bg-zinc-50 rounded-2xl p-4 border border-zinc-200/80 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-1 h-5 w-5 shrink-0 accent-emerald-800"
                  checked={!!taxForm.require_table_code}
                  onChange={(e) => setTaxForm({ ...taxForm, require_table_code: e.target.checked })}
                />
                <span>
                  <span className="text-sm font-bold text-zinc-900 block">Guests need a table code</span>
                  <span className="text-xs text-zinc-600 block mt-1">
                    Off: a guest who scans the QR of a table your staff have opened can order straight away.
                    On: the guest must also enter the four-digit code your waiter gives them.
                    {state?.config?.subscription_tier === 'LITE' ? ' On the Lite plan the QR always connects directly, so this switch has no effect.' : ''}
                  </span>
                </span>
              </label>

              {/* Quick Tax Preset Chips */}
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                <span className="text-zinc-500 font-semibold text-xs">Quick Tax Presets:</span>
                {[
                  { label: '0% Tax-Free', cash: 0, card: 0 },
                  { label: '5% Cash / 16% PRA', cash: 5, card: 16 },
                  { label: '5% Cash / 18% FBR', cash: 5, card: 18 },
                  { label: 'Flat 10% Standard', cash: 10, card: 10 },
                ].map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => setTaxForm({ ...taxForm, cash_tax_rate: p.cash, card_tax_rate: p.card })}
                    className="px-3 py-1.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-semibold transition-colors border border-zinc-200"
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="pt-4 border-t border-zinc-100 flex items-center justify-end">
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-zinc-950 hover:bg-zinc-900 text-white text-xs font-bold shadow-md transition-all flex items-center gap-2 active:scale-95"
                >
                  <Save className="w-4 h-4" />
                  <span>Save Tax Rates</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* TAB 4: FLOOR & TABLES MANAGER */}
        {activeTab === 'tables' && (
          <div className="space-y-6">
            {/* Top Table Control Bar */}
            <div className="bg-white rounded-3xl border border-zinc-200/90 p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-base text-zinc-900">Floor & Dining Tables Manager</h3>
                  <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                    Live Syncing
                  </span>
                </div>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Configure seating capacity, floor sections (Main Dining, VIP, Patio), and active PINs
                </p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={handleOpenAddTableModal}
                  className="px-4 py-2 bg-zinc-950 hover:bg-zinc-900 text-white text-xs font-bold rounded-xl shadow-sm transition-all active:scale-95 flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add New Table</span>
                </button>
              </div>
            </div>

            {/* Floor Summary KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-white rounded-2xl border border-zinc-200/80 p-4 shadow-xs">
                <span className="text-xs font-semibold uppercase text-zinc-400 block">Total Dining Tables</span>
                <span className="text-2xl font-bold text-zinc-900 tabular-nums">{state.tables.length}</span>
              </div>
              <div className="bg-white rounded-2xl border border-zinc-200/80 p-4 shadow-xs">
                <span className="text-xs font-semibold uppercase text-zinc-400 block">Total Seating Capacity</span>
                <span className="text-2xl font-bold text-zinc-900 tabular-nums">
                  {state.tables.reduce((acc, t) => acc + (t.capacity || 4), 0)} Seats
                </span>
              </div>
              <div className="bg-white rounded-2xl border border-zinc-200/80 p-4 shadow-xs">
                <span className="text-xs font-semibold uppercase text-zinc-400 block">Occupied / Dining</span>
                <span className="text-2xl font-bold text-amber-600 tabular-nums">
                  {state.tables.filter((t) => t.status !== 'FREE').length} Tables
                </span>
              </div>
              <div className="bg-white rounded-2xl border border-zinc-200/80 p-4 shadow-xs">
                <span className="text-xs font-semibold uppercase text-zinc-400 block">Available Ready</span>
                <span className="text-2xl font-bold text-emerald-600 tabular-nums">
                  {state.tables.filter((t) => t.status === 'FREE').length} Free
                </span>
              </div>
            </div>

            {/* Section Filter Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
              {['ALL', 'Main Dining', 'VIP Booths', 'Outdoor Patio'].map((sec) => (
                <button
                  key={sec}
                  onClick={() => {
                    triggerHapticLight();
                    setTableSectionFilter(sec);
                  }}
                  className={`px-3 py-1.5 rounded-xl font-semibold transition-all shrink-0 ${
                    tableSectionFilter === sec
                      ? 'bg-zinc-950 text-white shadow-xs'
                      : 'bg-white border border-zinc-200 text-zinc-600 hover:bg-zinc-50'
                  }`}
                >
                  {sec === 'ALL' ? `All Sections (${state.tables.length})` : sec}
                </button>
              ))}
            </div>

            {/* Tables Card Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {state.tables
                .filter((t) => tableSectionFilter === 'ALL' || t.section === tableSectionFilter)
                .map((table) => {
                  const isFree = table.status === 'FREE';
                  const hasAlert = Boolean(table.active_alert);
                  const session = table.active_session;
                  const orders = session?.orders || [];

                  return (
                    <div
                      key={table.id}
                      className={`bg-white rounded-2xl border p-4 shadow-xs flex flex-col justify-between transition-all hover:border-zinc-300 ${
                        hasAlert
                          ? 'border-rose-300 ring-2 ring-rose-500/20 bg-rose-50/20'
                          : isFree
                          ? 'border-zinc-200'
                          : 'border-zinc-300 shadow-sm'
                      }`}
                    >
                      {/* Card Header */}
                      <div>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-2.5 h-2.5 rounded-full ${
                                hasAlert ? 'bg-rose-500 animate-pulse' : isFree ? 'bg-emerald-500' : 'bg-amber-500'
                              }`}
                            />
                            <h4 className="font-bold text-sm text-zinc-900">Table {table.table_number}</h4>
                          </div>

                          <div className="flex items-center gap-1">
                            <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded-md bg-zinc-100 text-zinc-700 border border-zinc-200">
                              Code {table.active_pin}
                            </span>
                          </div>
                        </div>

                        {/* Section & Capacity Badges */}
                        <div className="flex items-center gap-2 mt-2">
                          <span className="text-xs font-semibold text-zinc-600 bg-zinc-100 px-2 py-0.5 rounded-md">
                            {table.section || 'Main Dining'}
                          </span>
                          <span className="text-xs font-semibold text-zinc-600 bg-zinc-100 px-2 py-0.5 rounded-md flex items-center gap-1">
                            <Users className="w-3 h-3 text-zinc-500" />
                            <span>{table.capacity || 4} Seats</span>
                          </span>
                        </div>

                        {/* Middle Status Summary */}
                        <div className="my-3 py-2 border-y border-zinc-100 text-xs">
                          {isFree ? (
                            <div className="text-zinc-400 py-1">Available · Ready for guests</div>
                          ) : (
                            <div className="space-y-1">
                              <div className="flex justify-between text-zinc-500">
                                <span>Session Subtotal:</span>
                                <span className="font-bold text-zinc-900 tabular-nums">
                                  PKR {session?.subtotal?.toLocaleString() || 0}
                                </span>
                              </div>
                              <div className="flex justify-between text-zinc-500 text-xs">
                                <span>Orders Count:</span>
                                <span>{orders.length} {orders.length === 1 ? 'round' : 'rounds'} placed</span>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Card Action Buttons */}
                      <div className="pt-2 flex items-center justify-between gap-1.5 border-t border-zinc-100">
                        <button
                          onClick={() => {
                            triggerHapticLight();
                            setPreviewTable(table.table_number);
                            setIsQrModalOpen(true);
                          }}
                          className="px-2 py-1 rounded-lg text-zinc-600 hover:bg-zinc-100 border border-zinc-200 text-xs font-medium flex items-center gap-1"
                          title="Generate QR Code"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">QR</span>
                        </button>

                        <button
                          onClick={() => handleOpenEditTableModal(table)}
                          className="px-2.5 py-1 rounded-lg text-indigo-600 hover:bg-indigo-50 border border-indigo-200 text-xs font-semibold flex items-center gap-1"
                        >
                          <Edit2 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>

                        <button
                          onClick={() => handleDeleteTable(table.table_number)}
                          className="p-1 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                          title="Delete Table"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

      </div>

      {/* SLIDE-OVER "ADD / EDIT PRODUCT" DRAWER */}
      <AnimatePresence>
        {isDrawerOpen && (
          <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs">
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 320 }}
              className="w-full max-w-lg bg-white h-full shadow-2xl border-l border-zinc-200 flex flex-col justify-between overflow-y-auto"
            >
              {/* Drawer Header */}
              <div className="p-5 border-b border-zinc-100 flex items-center justify-between sticky top-0 bg-white z-10">
                <div>
                  <h3 className="font-bold text-base text-zinc-900">
                    {dishFormData.id ? `Edit Dish: ${dishFormData.name}` : 'Add New Dish to Catalog'}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Live syncing across Customer QR, Waiter POS & Kitchen KDS
                  </p>
                </div>
                <button
                  onClick={handleCloseDrawer}
                  className="p-1.5 rounded-full hover:bg-zinc-100 text-zinc-400 hover:text-zinc-600 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Drawer Body Form */}
              <form onSubmit={handleSaveDish} className="p-5 space-y-4 text-xs flex-1">
                {/* 1. Live Customer QR Card Preview */}
                <div className="p-3.5 bg-zinc-950 text-white rounded-2xl border border-zinc-800 space-y-2">
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span className="flex items-center gap-1 font-semibold text-emerald-400">
                      <Sparkles className="w-3 h-3" />
                      <span>Live Customer QR Preview</span>
                    </span>
                    <span className="font-mono text-xs bg-zinc-800 px-2 py-0.5 rounded-full text-zinc-300">
                      {dishFormData.station}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 bg-zinc-900 p-2.5 rounded-xl border border-zinc-800/80">
                    <div className="w-16 h-16 rounded-xl overflow-hidden bg-zinc-800 shrink-0 border border-zinc-700">
                      {dishFormData.image_url ? (
                        <img src={dishFormData.image_url} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-zinc-600">
                          <ImageIcon className="w-6 h-6" />
                        </div>
                      )}
                    </div>
                    <div className="flex-1 truncate">
                      <div className="font-bold text-sm text-zinc-100 truncate">
                        {dishFormData.name || 'Untitled Dish'}
                      </div>
                      <div className="flex items-baseline gap-1 mt-0.5" dir="ltr">
                        <span className="text-xs text-zinc-400">PKR</span>
                        <span className="text-sm font-semibold text-white tabular-nums">
                          {dishFormData.price ? Number(dishFormData.price).toLocaleString() : '0'}
                        </span>
                      </div>
                      <div className="text-xs text-amber-400 font-medium mt-0.5 flex items-center gap-1">
                        <Zap className="w-3 h-3 text-amber-400" />
                        <span>{dishFormData.stock_count || 0} portions left</span>
                      </div>
                      {dishFormData.modifiers.length > 0 && (
                        <p className="text-xs text-zinc-400 truncate mt-0.5">
                          {dishFormData.modifiers.slice(0, 3).join(', ')}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* 2. Product Name */}
                <div>
                  <label className="font-semibold text-zinc-800 block mb-1">Product Name:</label>
                  <input
                    type="text"
                    required
                    value={dishFormData.name}
                    onChange={(e) => setDishFormData({ ...dishFormData, name: e.target.value })}
                    placeholder="e.g. Smash Beef Burger"
                    className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-zinc-900 text-xs font-medium"
                  />
                </div>

                <MenuDetailsFields value={dishFormData} onChange={setDishFormData}/>
                {/* 3. Price & Stock Count */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-zinc-800 block mb-1">Price (PKR):</label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={dishFormData.price}
                      onChange={(e) => setDishFormData({ ...dishFormData, price: e.target.value })}
                      placeholder="e.g. 1450"
                      className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-zinc-900 text-xs font-semibold tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="font-semibold text-zinc-800 block mb-1">Portion Stock Count:</label>
                    <input
                      type="number"
                      value={dishFormData.stock_count}
                      onChange={(e) => setDishFormData({ ...dishFormData, stock_count: e.target.value })}
                      placeholder="15"
                      className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-zinc-900 text-xs font-semibold tabular-nums"
                    />
                  </div>
                </div>

                {/* 4. Category & Station Selectors */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-zinc-800 block mb-1">Category:</label>
                    <select
                      value={dishFormData.category}
                      onChange={(e) => setDishFormData({ ...dishFormData, category: e.target.value })}
                      className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none text-xs font-medium"
                    >
                      {['Starters', 'Mains', 'BBQ', 'Burgers', 'Drinks', 'Desserts'].map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="font-semibold text-zinc-800 block mb-1">Kitchen Station:</label>
                    <select
                      value={dishFormData.station}
                      onChange={(e) => setDishFormData({ ...dishFormData, station: e.target.value })}
                      className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none text-xs font-medium"
                    >
                      <option value="GRILL">GRILL Station</option>
                      <option value="FRYER">FRYER Station</option>
                      <option value="DRINK_BAR">DRINK BAR</option>
                    </select>
                  </div>
                </div>

                {/* 5. Product Image Input (Dual Mode) */}
                <div className="space-y-2 pt-1 border-t border-zinc-100">
                  <label className="font-semibold text-zinc-800 block">Product Photo (Dual Mode):</label>

                  {/* Option A: Image URL */}
                  <div>
                    <span className="text-xs text-zinc-400 block mb-1">Option A: Paste Image URL</span>
                    <input
                      type="text"
                      value={dishFormData.image_url}
                      onChange={(e) => setDishFormData({ ...dishFormData, image_url: e.target.value })}
                      placeholder="https://images.unsplash.com/..."
                      className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-zinc-900 text-xs truncate"
                    />
                  </div>

                  {/* Option B: Local File Picker with Compression */}
                  <div>
                    <span className="text-xs text-zinc-400 block mb-1">Option B: Upload from Laptop</span>
                    <label className="flex items-center justify-center gap-2 px-3 py-2 bg-zinc-100 hover:bg-zinc-200/80 border border-dashed border-zinc-300 rounded-xl cursor-pointer text-zinc-700 font-medium transition-colors">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Choose local image (auto-compresses)</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleImageFileUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                {/* 6. Customizable Modifiers Tag Input */}
                <div className="space-y-2 pt-1 border-t border-zinc-100">
                  <label className="font-semibold text-zinc-800 block">Customizable Modifiers:</label>
                  
                  {/* Chips Display */}
                  <div className="flex flex-wrap gap-1.5 min-h-[32px] p-2 bg-zinc-50 rounded-xl border border-zinc-200">
                    {dishFormData.modifiers.length === 0 ? (
                      <span className="text-xs text-zinc-400">No modifiers added yet.</span>
                    ) : (
                      dishFormData.modifiers.map((mod, idx) => (
                        <span
                          key={idx}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-zinc-200 text-zinc-800 text-xs font-medium shadow-xs"
                        >
                          <span>{mod}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveModifierChip(idx)}
                            className="text-zinc-400 hover:text-rose-500 font-bold"
                          >
                            ×
                          </button>
                        </span>
                      ))
                    )}
                  </div>

                  {/* Add Modifier Input */}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newModifierInput}
                      onChange={(e) => setNewModifierInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddModifierChip();
                        }
                      }}
                      placeholder="e.g. Extra Cheese, Spicy, No Onion..."
                      className="flex-1 px-3 py-1.5 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-zinc-900 text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleAddModifierChip}
                      className="px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 font-semibold rounded-xl text-xs"
                    >
                      + Add
                    </button>
                  </div>
                </div>

                {/* Footer Buttons */}
                <div className="pt-4 border-t border-zinc-100 flex items-center justify-end gap-2 sticky bottom-0 bg-white pb-2">
                  <button
                    type="button"
                    onClick={handleCloseDrawer}
                    className="px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 font-semibold rounded-xl transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingDish}
                    className="px-5 py-2 bg-zinc-950 hover:bg-zinc-900 disabled:opacity-40 text-white font-semibold rounded-xl shadow-md transition-all active:scale-95 flex items-center gap-2"
                  >
                    {isSavingDish ? (
                      <span>Saving...</span>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>{dishFormData.id ? 'Save Changes' : 'Create Dish'}</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ADD / EDIT TABLE MODAL */}
      <AnimatePresence>
        {isTableModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs select-none">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ type: 'spring', damping: 26, stiffness: 320 }}
              className="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden border border-zinc-200"
            >
              <div className="bg-zinc-950 px-5 py-4 flex items-center justify-between text-white">
                <div className="flex items-center gap-2">
                  <LayoutGrid className="w-4 h-4 text-indigo-400" />
                  <h3 className="font-bold text-sm">
                    {editingTable ? `Edit Table ${editingTable.table_number}` : 'Add New Dining Table'}
                  </h3>
                </div>
                <button
                  onClick={() => setIsTableModalOpen(false)}
                  className="p-1 rounded-full hover:bg-zinc-800 text-zinc-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveTable} className="p-5 space-y-4 text-xs">
                <div>
                  <label className="font-semibold text-zinc-800 block mb-1">Table Number:</label>
                  <input
                    type="number"
                    min="1"
                    required
                    disabled={Boolean(editingTable)}
                    value={tableFormData.table_number}
                    onChange={(e) => setTableFormData({ ...tableFormData, table_number: e.target.value })}
                    className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-zinc-900 font-bold"
                  />
                  {!editingTable && (
                    <p className="text-xs text-zinc-400 mt-1">
                      Auto-incremented to next available number, or specify a custom number.
                    </p>
                  )}
                </div>

                <div>
                  <label className="font-semibold text-zinc-800 block mb-1">Seating Capacity (Guests):</label>
                  <input
                    type="number"
                    min="1"
                    max="30"
                    required
                    value={tableFormData.capacity}
                    onChange={(e) => setTableFormData({ ...tableFormData, capacity: e.target.value })}
                    className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-zinc-900 font-semibold tabular-nums"
                  />
                  <div className="flex gap-1.5 mt-2">
                    {[2, 4, 6, 8, 10].map((cap) => (
                      <button
                        key={cap}
                        type="button"
                        onClick={() => setTableFormData({ ...tableFormData, capacity: cap })}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${
                          Number(tableFormData.capacity) === cap
                            ? 'bg-zinc-950 text-white border-zinc-950'
                            : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                        }`}
                      >
                        {cap}p
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-zinc-800 block mb-1">Floor Section / Zone:</label>
                  <input
                    type="text"
                    required
                    value={tableFormData.section}
                    onChange={(e) => setTableFormData({ ...tableFormData, section: e.target.value })}
                    className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-zinc-900 font-medium"
                    placeholder="e.g. Main Dining, VIP Booths, Outdoor Patio"
                  />
                  <div className="flex flex-wrap gap-1 mt-2">
                    {['Main Dining', 'VIP Booths', 'Outdoor Patio', 'Family Hall', 'Terrace Lounge'].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setTableFormData({ ...tableFormData, section: s })}
                        className={`px-2 py-0.5 rounded-md text-xs font-semibold border transition-all ${
                          tableFormData.section === s
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-zinc-50 text-zinc-600 border-zinc-200 hover:bg-zinc-100'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>

                {editingTable && (
                  <div>
                    <label htmlFor="table-code-input" className="font-semibold text-zinc-800 block mb-1">4-digit table code:</label>
                    <div className="flex gap-2">
                      <input
                        id="table-code-input"
                        type="text"
                        inputMode="numeric"
                        maxLength="4"
                        value={tableFormData.active_pin}
                        onChange={(e) => setTableFormData({ ...tableFormData, active_pin: e.target.value.replace(/\D/g, '').slice(0, 4) })}
                        className="w-24 px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl font-mono text-center text-sm font-bold"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setTableFormData({ ...tableFormData, active_pin: newTableCode() });
                        }}
                        className="px-3 py-1.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-800 font-semibold text-xs border border-zinc-200 flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-zinc-600" />
                        <span>Regenerate PIN</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="pt-3 border-t border-zinc-100 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsTableModalOpen(false)}
                    className="px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 font-semibold rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingTable}
                    className="px-5 py-2 bg-zinc-950 hover:bg-zinc-900 disabled:opacity-50 text-white font-semibold rounded-xl shadow-md transition-all active:scale-95 flex items-center gap-1.5"
                  >
                    <Check className="w-4 h-4" />
                    <span>{isSavingTable ? 'Saving...' : editingTable ? 'Save Changes' : 'Create Table'}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
