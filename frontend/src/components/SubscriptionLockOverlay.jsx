import { useLocation } from 'react-router-dom';
import { useDineSync } from '../context/DineSyncContext';
import {translateGuest} from '../i18n/guestText';

export default function SubscriptionLockOverlay() {
  const { state, lang } = useDineSync();
  const { pathname } = useLocation();
  if (state.config?.subscription_status !== 'SUSPENDED' || pathname.startsWith('/developer')) return null;
  const guest = pathname.startsWith('/table/');
  return <div role="status" className="bg-amber-100 px-5 py-3 text-center text-amber-950">
    {guest ? translateGuest('Online ordering is paused. Please ask your waiter for help. You can still browse the menu and view your receipt.',lang) : 'New orders are paused. Existing orders, checkout, records and restaurant management remain available. Contact your DineSync administrator to resume ordering.'}
  </div>;
}
