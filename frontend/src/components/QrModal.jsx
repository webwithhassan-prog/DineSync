import api, { staffUser } from '../services/api';
import { Link } from 'react-router-dom';
import React, { useState, useEffect } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Copy, ExternalLink, Smartphone, Check, Wifi, Printer } from 'lucide-react';
import { useDineSync } from '../context/DineSyncContext';
import { triggerHapticLight } from '../utils/haptics';

import { isThisComputerOnly, defaultQrHost, tableLink } from '../utils/qrLink';

export default function QrModal() {
  const { isQrModalOpen, setIsQrModalOpen, previewTable, setPreviewTable, state } = useDineSync();
  const [selectedTable, setSelectedTable] = useState(previewTable);
  const [hostOverride, setHostOverride] = useState(defaultQrHost);
  const [copied, setCopied] = useState(false);

  const [qrToken, setQrToken] = useState('');
  const [qrError, setQrError] = useState('');
  useEffect(() => {
    if (isQrModalOpen && !state.tables.some(t => t.table_number === selectedTable)) setSelectedTable(state.tables[0]?.table_number || 1);
  }, [isQrModalOpen, selectedTable, state.tables]);
  useEffect(() => {
    if (!isQrModalOpen) return;
    let cancelled = false; setQrToken(''); setQrError('');
    api.get(`/tables/${selectedTable}/qr-token`).then(({data}) => { if (!cancelled) setQrToken(data.qr_token); }).catch(e => { if (!cancelled) setQrError(e.message); });
    return () => {cancelled = true;};
  }, [isQrModalOpen, selectedTable]);
  // Construct target URL
  const qrUrl = tableLink(hostOverride, selectedTable, qrToken);

  // Find table details
  const tableData = state.tables.find((t) => t.table_number === selectedTable);
  const activePin = tableData?.status === 'OCCUPIED' ? tableData.active_pin : 'Ask staff to open this table';

  const copyToClipboard = async () => {
    if (!qrToken) return;
    try {
    triggerHapticLight();
    await navigator.clipboard.writeText(qrUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    } catch { setQrError("Copy unavailable. Select and copy the link below."); }
  };

  return (
    <AnimatePresence>
      {isQrModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            transition={{ type: 'spring', damping: 26, stiffness: 320 }}
            className="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden border border-zinc-200"
          >
            {qrError && <p role="alert" className="p-3 bg-amber-100">{qrError}</p>}
            {!qrToken && <p role="status" className="p-3">Preparing table QR...</p>}
            {/* Header */}
            <div className="bg-zinc-950 px-5 py-3.5 flex items-center justify-between text-white">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-zinc-400" />
                <h3 className="font-semibold text-sm">Scan Table QR Code</h3>
              </div>
              <button
                aria-label="Close table QR" onClick={() => setIsQrModalOpen(false)}
                className="p-1 rounded-full hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Content */}
            <div className="p-5 space-y-4">
              <div className="flex items-center gap-2 bg-zinc-50 border border-zinc-200 rounded-xl p-2.5 text-xs text-zinc-700">
                <Wifi className="w-3.5 h-3.5 shrink-0 text-zinc-500" />
                <span>
                  <strong>Hotspot Ready:</strong> Scan with any smartphone camera on the same Wi-Fi network to order instantly.
                </span>
              </div>

              {/* Table Selector */}
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                  Select Table:
                </label>
                <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-1">
                  {((state.tables && state.tables.length > 0) ? state.tables.map((t) => t.table_number) : []).map((tNum) => (
                    <button
                      key={tNum}
                      onClick={() => {
                        triggerHapticLight();
                        setSelectedTable(tNum);
                        setPreviewTable(tNum);
                      }}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-xl border transition-all ${
                        selectedTable === tNum
                          ? 'bg-zinc-950 text-white border-zinc-950 shadow-xs'
                          : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                      }`}
                    >
                      T{tNum}
                    </button>
                  ))}
                </div>
              </div>

              {/* Local IP Address Config */}
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Host Address (e.g. Wi-Fi IP):
                </label>
                <input
                  type="text"
                  value={hostOverride}
                  onChange={(e) => setHostOverride(e.target.value)}
                  placeholder="e.g. 192.168.1.15:5173"
                  className="w-full text-xs font-mono px-3 py-1.5 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-zinc-900"
                />
                {isThisComputerOnly(hostOverride) && (
                  <p role="alert" className="mt-1.5 p-2 rounded-xl bg-amber-100 text-xs text-amber-900">
                    Phones cannot open this link: “localhost” works only on this computer. Enter this computer’s Wi-Fi address and port, for example 192.168.1.15:5173.
                  </p>
                )}
              </div>

              {/* QR Code Card */}
              <div className="flex flex-col items-center justify-center p-4 bg-zinc-50 rounded-2xl border border-zinc-200">
                <div className="p-3 bg-white rounded-xl shadow-xs border border-zinc-200">
                  {qrToken && <QRCodeSVG
                    value={qrToken ? qrUrl : ""}
                    size={170}
                    level="M"
                    includeMargin={false}
                  />}
                </div>

                <div className="mt-3 text-center">
                  <span className="text-xs uppercase tracking-widest text-zinc-400 font-semibold">
                    Table #{selectedTable}
                  </span>
                  <div className="flex items-center justify-center gap-1.5 mt-0.5">
                    <span className="text-xs font-medium text-zinc-600">Active Order PIN:</span>
                    <span className="px-2 py-0.2 rounded-md bg-zinc-950 text-white font-mono font-bold text-xs">
                      {activePin}
                    </span>
                  </div>
                </div>
              </div>

              {/* URL & Copy Link */}
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  readOnly
                  value={qrToken ? qrUrl : ""}
                  className="flex-1 text-xs font-mono px-3 py-1.5 bg-zinc-100 border border-zinc-200 rounded-xl truncate text-zinc-600"
                />
                <button
                  disabled={!qrToken} onClick={copyToClipboard}
                  className="px-3 py-1.5 bg-zinc-950 hover:bg-zinc-900 text-white rounded-xl text-xs font-medium flex items-center gap-1 transition-colors active:scale-95"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                <a
                  href={qrToken ? qrUrl : undefined}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 rounded-xl text-xs font-medium flex items-center gap-1 border border-zinc-200 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open</span>
                </a>
              </div>
              {['ADMIN', 'DEVELOPER'].includes(staffUser()?.role) && (
                <Link
                  to="/qr-print"
                  onClick={() => setIsQrModalOpen(false)}
                  className="w-full min-h-11 bg-zinc-900 hover:bg-zinc-800 text-white rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print or download table cards</span>
                </Link>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
