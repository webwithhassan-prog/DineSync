import { staffUser } from './services/api';
import React, { lazy, Suspense, useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useParams, useLocation } from 'react-router-dom';
import { DineSyncProvider, useDineSync } from './context/DineSyncContext';
import StaffAccess from './components/StaffAccess';
import StaffNav from './components/StaffNav';
import {translateGuest} from './i18n/guestText';
import OwnerPages from './views/OwnerPages';
const QrModal = lazy(() => import('./components/QrModal'));
const ReceiptModal = lazy(() => import('./components/ReceiptModal'));
import SubscriptionLockOverlay from './components/SubscriptionLockOverlay';
const ManagementView = lazy(() => import('./views/ManagementView'));
const RewardsView = lazy(() => import('./views/RewardsView'));
const RecordsView = lazy(() => import('./views/RecordsView'));
const CustomerView = lazy(() => import('./views/CustomerView'));
const WaiterView = lazy(() => import('./views/WaiterView'));
const KitchenView = lazy(() => import('./views/KitchenView'));
const AdminView = lazy(() => import('./views/AdminView'));
const DeveloperView = lazy(() => import('./views/DeveloperView'));
const QrPrintView = lazy(() => import('./views/QrPrintView'));
const MenuPrintView = lazy(() => import('./views/MenuPrintView'));
const MenuDesignView = lazy(() => import('./views/MenuDesignView'));

function GuestRoute() {
  const { tableNumber } = useParams();
  return <CustomerView key={tableNumber} />;
}

class AppErrorBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    let lang = 'en';
    try { if (window.location.pathname.startsWith('/table/') && localStorage.getItem('dinesync_lang') === 'ur') lang = 'ur'; } catch { /* Storage is optional. */ }
    const t = text => translateGuest(text, lang);
    if (this.state.failed) return <div role="alert" lang={lang} dir={lang==='ur'?'rtl':'ltr'} className="min-h-screen grid place-content-center p-8 text-center"><h1 className="text-2xl font-bold">{t('Something went wrong')}</h1><p className="my-4">{t('Reload to reconnect to DineSync.')}</p><button className="ds-button" onClick={() => window.location.reload()}>{t('Reload app')}</button></div>;
    return this.props.children;
  }
}

function ConnectionNotice() {
  const { connectionError, refreshState, lang } = useDineSync();
  const { pathname } = useLocation();
  const urdu = pathname.startsWith('/table/') && lang === 'ur';
  if (!connectionError) return null;
  return <div role="alert" className="bg-amber-100 p-3 text-center text-amber-950">{urdu?'ریسٹورنٹ کے سرور سے رابطہ نہیں ہو سکا۔ معلومات پرانی ہو سکتی ہیں۔':'Cannot reach the restaurant server. Displayed information may be outdated.'} <button className="ml-3 underline font-bold" onClick={refreshState}>{urdu?'دوبارہ رابطہ کریں':'Retry connection'}</button></div>;
}

function AppLayout() {
  const { isQrModalOpen, receiptModalData, lang } = useDineSync();
  const { pathname } = useLocation();
  const [user, setUser] = useState(staffUser);
  useEffect(() => { const update = () => setUser(staffUser()); window.addEventListener('dinesync-auth', update); return () => window.removeEventListener('dinesync-auth', update); }, []);
  const staff = !!user && !pathname.startsWith('/table/');
  const guest = pathname.startsWith('/table/');
  return <div className="app-shell" data-staff={staff}>
    <a href="#main-content" className="ds-skip-link">{translateGuest('Skip to content',guest?lang:'en')}</a>
    <StaffNav/>
    <div className="workspace-main" id="main-content" tabIndex={-1}>
      <SubscriptionLockOverlay/><ConnectionNotice/>
      <Suspense fallback={<div role="status" className="ds-page ds-route-loading"><span className="ds-spinner"/>{guest?translateGuest('Loading your menu...',lang):'Loading your workspace...'}</div>}>
        <Routes>
          <Route path="/staff" element={<StaffAccess/>}/>
          <Route path="/table/:tableNumber" element={<GuestRoute/>}/>
          <Route path="/waiter" element={<StaffAccess><WaiterView/></StaffAccess>}/>
          <Route path="/rewards" element={<StaffAccess><RewardsView/></StaffAccess>}/>
          <Route path="/kitchen" element={<StaffAccess><KitchenView/></StaffAccess>}/>
          <Route path="/manage" element={<StaffAccess><ManagementView/></StaffAccess>}/>
          <Route path="/records" element={<StaffAccess><RecordsView/></StaffAccess>}/>
          <Route path="/admin" element={<StaffAccess><AdminView/></StaffAccess>}/>
          <Route path="/qr-print" element={<StaffAccess><QrPrintView/></StaffAccess>}/>
          <Route path="/menu-print" element={<StaffAccess><MenuPrintView/></StaffAccess>}/>
          <Route path="/menu-design" element={<StaffAccess><MenuDesignView/></StaffAccess>}/>
          <Route path="/developer" element={<StaffAccess><DeveloperView/></StaffAccess>}/>
          {/* Unknown addresses go to sign-in, which forwards each role to its own workspace. */}
          <Route path="*" element={<Navigate to="/staff" replace/>}/>
        </Routes>
      </Suspense>
    </div>
    <Suspense fallback={null}>{isQrModalOpen && <QrModal/>}{receiptModalData && <ReceiptModal/>}</Suspense>
  </div>;
}
export default function App() {
  return <AppErrorBoundary><BrowserRouter><Routes>
    <Route path="/" element={<OwnerPages/>}/>
    <Route path="/guide" element={<OwnerPages guide/>}/>
    <Route path="*" element={<DineSyncProvider><AppLayout/></DineSyncProvider>}/>
  </Routes></BrowserRouter></AppErrorBoundary>;
}
