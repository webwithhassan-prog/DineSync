import { ArrowUpRight, AlertCircle, CheckCircle2 } from 'lucide-react';

// DineSync mark: three QR-code corner squares, and a plate in the fourth corner ("scan" + "dine").
// Lines use currentColor; the plate centre uses the accent colour.
export function LogoMark({ size = 24, accent = '#d9814f', title }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
    <g stroke="currentColor" strokeWidth="1.8">
      <rect x="2" y="2" width="8" height="8" rx="2.2"/><rect x="14" y="2" width="8" height="8" rx="2.2"/><rect x="2" y="14" width="8" height="8" rx="2.2"/>
      <circle cx="18" cy="18" r="4.4"/>
    </g>
    <g fill="currentColor"><rect x="4.7" y="4.7" width="2.6" height="2.6" rx=".7"/><rect x="16.7" y="4.7" width="2.6" height="2.6" rx=".7"/><rect x="4.7" y="16.7" width="2.6" height="2.6" rx=".7"/></g>
    <circle cx="18" cy="18" r="1.9" fill={accent}/>
  </svg>;
}

export function Brand({ compact = false, light = false }) {
  return <span className={`ds-brand ${light ? 'ds-brand-light' : ''}`}><span className="ds-brand-mark"><LogoMark size={24} accent={light ? '#b2643c' : '#e08a55'}/></span>{!compact && <span>Dine<span className="ds-brand-accent">Sync</span><small>GOOD SERVICE, TOGETHER.</small></span>}</span>;
}
export function PageHeading({ eyebrow, title, description, children }) {
  return <div className="ds-page-heading"><div>{eyebrow && <p className="ds-eyebrow">{eyebrow}</p>}<h1>{title}</h1>{description && <p className="ds-description">{description}</p>}</div>{children && <div className="ds-heading-actions">{children}</div>}</div>;
}
export function Metric({ label, value, detail, icon: Icon, accent = false }) {
  return <article className={`ds-metric ${accent ? 'ds-metric-accent' : ''}`}><div className="ds-metric-label"><span>{label}</span>{Icon && <Icon size={18}/>}</div><strong>{value}</strong>{detail && <p>{detail}</p>}</article>;
}
export function EmptyState({ icon: Icon = ArrowUpRight, title, children, action }) {
  return <div className="ds-empty"><span className="ds-empty-icon"><Icon size={28} strokeWidth={1.5}/></span><h3>{title}</h3>{children && <p>{children}</p>}{action}</div>;
}
export function Notice({ children, success = false }) {
  const Icon = success ? CheckCircle2 : AlertCircle;
  return <div role={success ? 'status' : 'alert'} className={`ds-notice ${success ? 'ds-notice-success' : ''}`}><Icon size={18}/><span>{children}</span></div>;
}
export function LoadingCards({ count = 3 }) {
  return <div className="ds-loading-grid" role="status" aria-label="Loading"><span className="sr-only">Loading...</span>{Array.from({length:count},(_,i)=><div className="ds-skeleton-card" key={i}><div className="ds-skeleton ds-skeleton-line"/><div className="ds-skeleton ds-skeleton-title"/><div className="ds-skeleton ds-skeleton-line"/></div>)}</div>;
}
