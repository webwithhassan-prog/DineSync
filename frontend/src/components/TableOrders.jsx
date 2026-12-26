import { useState } from 'react';
import { Ban, Check, Smartphone, X } from 'lucide-react';
import { useDineSync } from '../context/DineSyncContext';
import { approveOrder, cancelOrder, blockTable } from '../services/api';
import { STATUS_TEXT, canCancel } from '../utils/orders';

// Runs one staff action, says what happened and refreshes the screen.
function useTableAction() {
  const { refreshState, showToast } = useDineSync();
  const [busy, setBusy] = useState(false);
  const run = async (action, done) => {
    if (busy) return;
    setBusy(true);
    try { await action(); showToast(done, 'success'); }
    catch (e) { showToast(e.message, 'alert'); }
    finally { await refreshState(); setBusy(false); }
  };
  return [busy, run];
}

// One tap: stop or allow orders sent from guests' phones at this table.
export function PhoneOrdersToggle({ table, compact = false }) {
  const [busy, run] = useTableAction();
  const number = table.table_number, blocked = table.guest_orders_blocked;
  const toggle = event => {
    event.stopPropagation();
    run(() => blockTable(number, !blocked), blocked ? `Table ${number} can order from phones again` : `Phone orders stopped for Table ${number}`);
  };
  if (compact && !blocked) return <button type="button" className="ds-table-icon" disabled={busy} onClick={toggle} title="Stop phone orders" aria-label={`Stop phone orders from Table ${number}`}><Ban size={16}/></button>;
  return <div className={`ds-phone-orders ${blocked ? 'is-stopped' : ''}`}><span><Smartphone size={14}/>{blocked ? 'Phone orders stopped' : 'Guests can order by phone'}</span><button type="button" disabled={busy} onClick={toggle} aria-label={`${blocked ? 'Allow' : 'Stop'} phone orders for Table ${number}`}>{blocked ? 'Allow' : 'Stop'}</button></div>;
}

// This visit's orders, newest first, with Approve and Cancel where they still apply.
// Pass `status` to show only orders in that state (nothing at all when there are none).
export function TableOrderList({ session, status }) {
  const [busy, run] = useTableAction();
  const orders = [...(session?.orders || [])].filter(order => !status || order.status === status).sort((a, b) => b.id - a.id);
  if (!orders.length) return status ? null : <p className="ds-helper">No orders for this visit yet.</p>;
  const cancel = order => {
    if (window.confirm(`Cancel order #${order.id} (PKR ${order.round_total.toLocaleString()})? The dishes go back in stock and it leaves the bill.`))
      run(() => cancelOrder(order.id), `Order #${order.id} cancelled`);
  };
  return <ul className="ds-order-list">{orders.map(order => <li key={order.id} className={`ds-order-row is-${order.status.toLowerCase().replace('_', '-')}`}>
    <div className="ds-order-row-head"><strong>Order #{order.id}</strong><span className={`ds-badge ${order.status === 'NEEDS_APPROVAL' ? 'ds-badge-amber' : 'ds-badge-neutral'}`}>{STATUS_TEXT[order.status] || order.status}</span></div>
    <p className="ds-order-items">{order.items.map(item => `${item.qty} x ${item.name}`).join(', ')}</p>
    <div className="ds-order-row-foot"><b>PKR {order.round_total.toLocaleString()}</b><span>{order.ordered_by === 'GUEST' ? 'From a phone' : 'From staff'}</span></div>
    {canCancel(order) && <div className="ds-order-actions">
      {order.status === 'NEEDS_APPROVAL' && <button type="button" className="ds-button ds-button-small" disabled={busy} onClick={() => run(() => approveOrder(order.id), `Order #${order.id} sent to the kitchen`)}><Check size={15}/>Approve</button>}
      <button type="button" className="ds-button ds-button-secondary ds-button-small" disabled={busy} onClick={() => cancel(order)}><X size={15}/>Cancel order</button>
    </div>}
  </li>)}</ul>;
}
