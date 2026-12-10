import { serverDate } from '../utils/time';
import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { motion, AnimatePresence } from 'framer-motion';
import { Printer, X, Download, Share2, Send } from 'lucide-react';
import { useDineSync } from '../context/DineSyncContext';
import { triggerHapticLight, triggerHapticFeedback } from '../utils/haptics';

export const formatReceiptText = (receipt) => {
  if (!receipt) return '';
  let text = `*${receipt.restaurant_name || "Restaurant"} - Digital Receipt*\n`;
  text += `Receipt ID: ${receipt.receipt_id}\n`;
  text += `Table: #${receipt.table_number} | Mode: ${receipt.payment_method}\n`;
  text += `Date: ${serverDate(receipt.closed_at || Date.now()).toLocaleString()}\n`;
  text += `--------------------------------\n`;
  if (receipt.orders && receipt.orders.length > 0) {
    receipt.orders.forEach((ord, i) => {
      ord.items?.forEach((it) => {
        text += `${it.qty}x ${it.name} - PKR ${(it.price * it.qty).toLocaleString()}\n`;
        if (it.modifiers && it.modifiers.length > 0) {
          text += `  └ (${it.modifiers.join(', ')})\n`;
        }
      });
    });
  }
  text += `--------------------------------\n`;
  text += `Subtotal: PKR ${receipt.subtotal?.toLocaleString() || 0}\n`;
  text += `Tax (${receipt.tax_rate}%): PKR ${receipt.tax_amount?.toLocaleString() || 0}\n`;
  text += `Service charge: PKR ${receipt.service_charge_amount || 0}\n`;
  text += `*TOTAL PAID: PKR ${receipt.total_amount?.toLocaleString() || 0}*\n`;
  text += `--------------------------------\n`;
  text += `Thank you for dining with us!\nPowered by DineSync Hybrid POS`;
  return text;
};

export default function ReceiptModal() {
  const { receiptModalData, setReceiptModalData, showToast } = useDineSync();
  const [phoneNumber, setPhoneNumber] = useState('');

  const handleWhatsAppShare = () => {
    triggerHapticFeedback('light');
    const cleanPhone = phoneNumber.replace(/[^0-9]/g, '');
    const text = formatReceiptText(receiptModalData);
    const url = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank');
    showToast('Opening WhatsApp with digital receipt...', 'info');
  };

  const handleDownload = () => {
    triggerHapticLight();
    const text = formatReceiptText(receiptModalData);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Receipt_${receiptModalData.receipt_id}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Digital receipt downloaded!', 'success');
  };

  return (
    <AnimatePresence>
      {receiptModalData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            transition={{ type: 'spring', damping: 26, stiffness: 320 }}
            className="bg-white rounded-3xl max-w-sm w-full overflow-hidden shadow-2xl border border-zinc-200"
          >
            {/* Modal Bar */}
            <div className="p-3.5 bg-zinc-950 text-white flex items-center justify-between text-xs">
              <span className="font-semibold flex items-center gap-1.5">
                <Printer className="w-3.5 h-3.5 text-zinc-400" />
                <span>80mm Thermal Receipt</span>
              </span>
              <button
                aria-label="Close receipt" onClick={() => setReceiptModalData(null)}
                className="p-1 hover:bg-zinc-800 rounded-full text-zinc-400 hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Printable Thermal Receipt Container */}
            <div
              id="thermal-receipt-printable"
              className="p-5 font-mono text-xs text-zinc-800 bg-white max-h-[60vh] overflow-y-auto space-y-2.5"
            >
              {/* Receipt Header */}
              <div className="text-center pb-3 border-b-2 border-dashed border-zinc-300">
                <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-950">
                  {receiptModalData.restaurant_name || "Restaurant"}
                </h2>
                {receiptModalData.owner_phone && <p className="text-[10px] text-zinc-500">{receiptModalData.owner_phone}</p>}
                <div className="mt-2 text-[10px] font-bold text-zinc-700">
                  <span>RECEIPT #{receiptModalData.receipt_id}</span>
                </div>
                <div className="text-[10px] text-zinc-500">
                  {new Date(receiptModalData.closed_at || Date.now()).toLocaleString()}
                </div>
              </div>

              {/* Table & Session Metadata */}
              <div className="py-1.5 border-b border-dashed border-zinc-300 flex justify-between text-[11px]">
                <span>TABLE #{receiptModalData.table_number}</span>
                <span>MODE: {receiptModalData.payment_method}</span>
              </div>

              {/* Itemized Rounds */}
              <div className="py-1.5 border-b-2 border-dashed border-zinc-300 space-y-2">
                {[...(receiptModalData.orders || [])].sort((a, b) => (a.id || 0) - (b.id || 0)).map((ord, idx) => (
                  <div key={idx} className="space-y-1">
                    <div className="text-[10px] font-bold text-zinc-400 uppercase">
                      Round #{idx + 1} ({ord.ordered_by})
                    </div>
                    {ord.items?.map((it, iIdx) => (
                      <div key={iIdx} className="flex justify-between items-start text-[11px]">
                        <div className="flex-1 pr-2">
                          <div>
                            {it.qty}x {it.name}
                          </div>
                          {it.modifiers && it.modifiers.length > 0 && (
                            <div className="text-[9px] text-zinc-500">+{it.modifiers.join(', ')}</div>
                          )}
                        </div>
                        <span className="font-semibold tabular-nums shrink-0">
                          {(it.price * it.qty).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>

              <div className="flex justify-between text-xs"><span>Service charge</span><span>PKR {receiptModalData.service_charge_amount || 0}</span></div>
              {/* Financial Totals */}
              <div className="py-2 border-b-2 border-dashed border-zinc-300 space-y-1 text-[11px]">
                <div className="flex justify-between text-zinc-500">
                  <span>Subtotal:</span>
                  <span className="tabular-nums">PKR {receiptModalData.subtotal?.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-zinc-500">
                  <span>Tax ({receiptModalData.tax_rate}% {receiptModalData.payment_method === 'CASH' ? 'Cash' : 'GST'}):</span>
                  <span className="tabular-nums">PKR {receiptModalData.tax_amount?.toLocaleString()}</span>
                </div>
                <div className="pt-1 flex justify-between font-bold text-sm text-zinc-950">
                  <span>TOTAL PAID:</span>
                  <span className="tabular-nums">PKR {receiptModalData.total_amount?.toLocaleString()}</span>
                </div>
              </div>

              {/* QR Code Footer */}
              <div className="text-center pt-3 pb-1 flex flex-col items-center">
                <QRCodeSVG
                  value={`DineSync Verified Receipt: ${receiptModalData.receipt_id}`}
                  size={84}
                  level="L"
                />
                <p className="text-[9px] text-zinc-400 mt-2">Thank you for dining with us!</p>
                <p className="text-[9px] font-semibold text-zinc-600">Powered by DineSync</p>
              </div>
            </div>

            {/* Serrated Bottom Edge */}
            <div className="h-2.5 bg-zinc-100 border-t border-zinc-200 serrated-bottom" />

            {/* WhatsApp Export & Action Buttons */}
            <div className="p-4 bg-zinc-50 border-t border-zinc-200 space-y-2.5">
              <div className="bg-emerald-50/70 p-2 rounded-xl border border-emerald-200">
                <label className="block text-[11px] font-semibold text-emerald-950 mb-1 flex items-center gap-1">
                  <Share2 className="w-3 h-3 text-emerald-600" />
                  <span>Send via WhatsApp:</span>
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="+92 300 1234567"
                    className="flex-1 text-xs px-2.5 py-1 bg-white border border-emerald-300 rounded-lg text-zinc-800 font-mono focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                  <button
                    onClick={handleWhatsAppShare}
                    className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1 shadow-2xs transition-colors shrink-0 active:scale-95"
                  >
                    <Send className="w-3 h-3" />
                    <span>Send</span>
                  </button>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => window.print()}
                  className="flex-1 py-2 bg-zinc-950 hover:bg-zinc-900 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 shadow-2xs transition-colors active:scale-95"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print 80mm</span>
                </button>
                <button
                  onClick={handleDownload}
                  className="px-3 py-2 bg-white hover:bg-zinc-100 text-zinc-800 border border-zinc-200 rounded-xl text-xs font-semibold flex items-center justify-center gap-1 transition-colors active:scale-95"
                  title="Download text digital receipt"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Save</span>
                </button>
                <button
                  aria-label="Close receipt" onClick={() => setReceiptModalData(null)}
                  className="px-3 py-2 bg-zinc-200 hover:bg-zinc-300 text-zinc-800 rounded-xl text-xs font-semibold transition-colors active:scale-95"
                >
                  Close
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}


