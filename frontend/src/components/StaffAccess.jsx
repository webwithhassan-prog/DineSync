import { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, ChefHat, UtensilsCrossed, ReceiptText, LockKeyhole } from 'lucide-react';
import api, { staffUser, saveStaff, getRestaurant, savedCode } from '../services/api';
import { Brand, Notice } from './Ui';
const homes = { ADMIN: '/admin', WAITER: '/waiter', KITCHEN: '/kitchen', DEVELOPER: '/developer' };
export default function StaffAccess({ children }) {
  const [user, setUser] = useState(staffUser);
  // A link to one restaurant fills in its code; otherwise the code last used on this device.
  const linked = getRestaurant();
  const [code, setCode] = useState(() => linked === 'main' && !new URLSearchParams(window.location.search).has('restaurant') ? savedCode() : '');
  const [username, setUsername] = useState(''), [password, setPassword] = useState('');
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [visible, setVisible] = useState(false), [remember, setRemember] = useState(true);
  const location = useLocation();
  useEffect(() => { const update = () => setUser(staffUser()); window.addEventListener('dinesync-auth', update); return () => window.removeEventListener('dinesync-auth', update); }, []);
  useEffect(() => {
    if (user || linked === 'main') return;
    api.get('/public/restaurant').then(({ data }) => setCode(current => current || data.code)).catch(() => {});
  }, [user, linked]);
  if (location.pathname === '/staff' && user && homes[user.role]) return <Navigate replace to={{pathname: homes[user.role], search: location.search}}/>;
  const permitted = user && (user.role === 'DEVELOPER' || user.role === 'ADMIN' && !location.pathname.startsWith('/developer') || homes[user.role] === location.pathname || user.role === 'WAITER' && location.pathname === '/rewards');
  if (permitted) return children;
  if (user) return <div className="ds-page"><div className="ds-empty"><LockKeyhole size={30}/><h1>This workspace needs a different role</h1><p>Your account still has access to its assigned workspace.</p><a className="ds-button" href={homes[user.role]}>Open my workspace <ArrowRight size={17}/></a></div></div>;
  return <div className="ds-login">
    <section className="ds-login-story"><Brand light/><div className="ds-login-copy"><p className="ds-eyebrow">FROM THE FIRST HELLO TO THE LAST BITE</p><h2>Good service.<br/><em>In perfect sync.</em></h2><p>One place for your floor, your kitchen, and the people who keep it all moving.</p><div className="ds-service-flow"><span><UtensilsCrossed size={20}/>Floor</span><i/><span><ChefHat size={20}/>Kitchen</span><i/><span><ReceiptText size={20}/>Cashier</span></div></div><div className="ds-login-footnote"><span className="ds-status-dot"/>Made for the rhythm of your restaurant.</div><div className="ds-login-orbit" aria-hidden="true"/></section>
    <section className="ds-login-form-wrap"><div className="ds-login-mobile-brand"><Brand/></div><form className="ds-login-form" onSubmit={async e => {
      e.preventDefault(); setBusy(true); setError('');
      try { const { data } = await api.post('/auth/login', { restaurant: code.trim() || 'main', username, password, remember }); saveStaff(data);
        // Signed in to a different restaurant than this page was opened for: load that one.
        if (data.restaurant !== linked) { window.location.replace(`${location.pathname}?restaurant=${data.restaurant}`); return; }
        setUser(data); window.dispatchEvent(new Event('dinesync-auth')); }
      catch (err) { setError(err.message); } finally { setBusy(false); }
    }}><p className="ds-eyebrow">YOUR RESTAURANT, READY FOR SERVICE</p><h1>Welcome back.</h1><p className="ds-description">Sign in and pick up where your team left off.</p><div className="ds-login-fields"><label className="ds-label">Restaurant code<input className="ds-input" name="organization" autoComplete="organization" autoCapitalize="none" spellCheck={false} maxLength={60} placeholder="e.g. kababhouse" value={code} onChange={e => setCode(e.target.value)}/><span className="ds-helper">Your manager has this code. Leave it empty for the main restaurant.</span></label><label className="ds-label">Username<input className="ds-input" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="Your username" required value={username} onChange={e => setUsername(e.target.value)}/></label><label className="ds-label">Password<span className="ds-password-field"><input className="ds-input" type={visible ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" required value={password} onChange={e => setPassword(e.target.value)}/><button type="button" className="ds-icon-button" aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={19}/> : <Eye size={19}/>}</button></span></label><label className="ds-remember"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)}/><span>Keep me signed in on this device<small>For 30 days. Untick on a shared or borrowed device.</small></span></label></div>{error && <Notice>{error}</Notice>}<button disabled={busy} className="ds-button ds-button-full ds-login-submit">{busy ? 'Signing in...' : 'Sign in to workspace'}<ArrowRight size={18}/></button><p className="ds-login-help"><LockKeyhole size={15}/>Need an account? Your restaurant owner can help.</p></form><p className="ds-login-copyright">DineSync / Thoughtful hospitality, every day.</p></section>
  </div>;
}
