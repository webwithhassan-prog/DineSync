import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LayoutGrid, ChefHat, CreditCard, ReceiptText, Settings2, Store, QrCode, Volume2, VolumeX, LogOut, ArrowUpRight, ChevronRight, Gift, KeyRound, CircleUserRound } from 'lucide-react';
import api, { staffUser, clearStaff, getRestaurant } from '../services/api';
import { useDineSync } from '../context/DineSyncContext';
import { Brand } from './Ui';
import AccountDialog from './AccountDialog';

const links = [
  ['/waiter','Floor',LayoutGrid,['ADMIN','WAITER','DEVELOPER']],
  ['/rewards','Rewards',Gift,['WAITER']],
  ['/kitchen','Kitchen',ChefHat,['ADMIN','KITCHEN','DEVELOPER']],
  ['/admin','Cashier',CreditCard,['ADMIN','DEVELOPER']],
  ['/records','Receipts',ReceiptText,['ADMIN','DEVELOPER']],
  ['/manage','Manage',Settings2,['ADMIN','DEVELOPER']],
  ['/developer','Restaurants',Store,['DEVELOPER']],
];
// Pages reached from inside a screen rather than from the menu.
const pageTitles = { '/qr-print': 'Table QR cards', '/menu-print': 'Printed menu', '/menu-design': 'Menu design' };
export default function StaffNav() {
  const { state, toast, isWsConnected, setIsQrModalOpen, toggleSoundMuted, soundMuted } = useDineSync();
  const { pathname } = useLocation();
  const [user, setUser] = useState(staffUser);
  const [signingOut, setSigningOut] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const closeAccount = useCallback(() => setAccountOpen(false), []);
  useEffect(() => { const update = () => setUser(staffUser()); window.addEventListener('dinesync-auth', update); return () => window.removeEventListener('dinesync-auth', update); }, []);
  // Title the tab after the screen so staff tabs are easy to tell apart.
  useEffect(() => {
    if (!user || pathname.startsWith('/table/')) return;
    const label = links.find(link => link[0] === pathname)?.[1] || pageTitles[pathname];
    document.title = label ? `${label} · DineSync` : 'DineSync';
  }, [user, pathname]);
  if (!user || pathname.startsWith('/table/')) return null;
  const allowed = links.filter(link => link[3].includes(user.role));
  const current = links.find(link => link[0] === pathname)?.[1] || pageTitles[pathname] || 'Workspace';
  const restaurant = state.config?.restaurant_name || 'Restaurant workspace';
  const signOut = async () => { setSigningOut(true); try { await api.post('/auth/logout'); } finally { clearStaff(); window.location.reload(); } };
  const navigation = allowed.map(([path,label,Icon]) => <Link key={path} to={path} aria-current={pathname === path ? 'page' : undefined} className={`ds-nav-link ${pathname === path ? 'is-active' : ''}`}><Icon size={19} strokeWidth={1.7}/><span>{label}</span>{pathname === path && <ChevronRight size={15} className="ds-nav-arrow"/>}</Link>);
  return <>
    <aside className="ds-sidebar"><Link to={allowed[0]?.[0] || '/admin'} className="ds-brand-link" aria-label="DineSync workspace"><Brand light/></Link><div className="ds-restaurant-context"><span className="ds-context-icon"><Store size={19}/></span><div><small>YOUR WORKSPACE</small><strong title={restaurant}>{restaurant}</strong></div></div><p className="ds-nav-caption">WORKSPACE</p>{['ADMIN','DEVELOPER'].includes(user.role)&&<a href="/manage?section=Setup" className="ds-platform-link">Restaurant setup <ArrowUpRight size={16}/></a>}<nav aria-label="Main navigation" className="ds-desktop-nav">{navigation}</nav><div className="ds-sidebar-bottom">{user.role === 'DEVELOPER' && getRestaurant() !== 'main' && <a href="/developer?restaurant=main" className="ds-platform-link">All restaurants <ArrowUpRight size={16}/></a>}<div className="ds-sidebar-note"><span className={`ds-status-dot ${isWsConnected ? '' : 'is-offline'}`}/><div><strong>{isWsConnected ? 'Connected to your restaurant' : 'Checking for updates'}</strong><small>{isWsConnected ? 'Your team stays in sync.' : 'Updates refresh periodically.'}</small></div></div><div className="ds-user"><span className="ds-avatar">{(user.name || user.username || 'U').slice(0,2).toUpperCase()}</span><div><strong>{user.name || user.username}</strong><small>{user.role.toLowerCase()}</small></div><button className="ds-icon-button ds-icon-dark" aria-label="Change your password" title="Change your password" onClick={() => setAccountOpen(true)}><KeyRound size={18}/></button><button className="ds-icon-button ds-icon-dark" aria-label="Sign out" title="Sign out" onClick={signOut} disabled={signingOut}><LogOut size={18}/></button></div></div></aside>
    <header className="ds-topbar"><div className="ds-topbar-title"><span className="ds-mobile-brand"><Brand compact/></span><span className="ds-breadcrumb">Workspace <ChevronRight size={13}/></span><strong>{current}</strong></div><div className="ds-topbar-actions"><span className="ds-live"><span className={`ds-status-dot ${isWsConnected ? '' : 'is-offline'}`}/>{isWsConnected ? 'Live' : 'Reconnecting'}</span><button className="ds-icon-button" onClick={toggleSoundMuted} title={soundMuted ? 'Enable sound' : 'Mute sound'} aria-label={soundMuted ? 'Enable sound' : 'Mute sound'}>{soundMuted ? <VolumeX size={19}/> : <Volume2 size={19}/>}</button>{user.role !== 'KITCHEN' && <button className="ds-button ds-button-small" aria-label="Show table QR codes" onClick={() => setIsQrModalOpen(true)}><QrCode size={17}/><span>Table QR</span></button>}<button className="ds-icon-button ds-mobile-account" aria-label="Your account" title="Your account" onClick={() => setAccountOpen(true)}><CircleUserRound size={20}/></button></div></header>
    <nav aria-label="Mobile navigation" className="ds-mobile-nav">{navigation}</nav>
    {accountOpen && <AccountDialog user={user} onClose={closeAccount} onSignOut={signOut} signingOut={signingOut}/>}
    {toast && <div role="status" className={`ds-toast ${toast.type === 'alert' ? 'ds-toast-alert' : ''}`}>{toast.message}</div>}
  </>;
}
