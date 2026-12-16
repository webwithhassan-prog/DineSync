import React from 'react';
import { NavLink } from 'react-router-dom';
import { QrCode, BookOpen, Palette } from 'lucide-react';

// Switches between the guest menu design and the two print pages.
export default function PrintTabs() {
  const tab = ({ isActive }) => isActive ? 'is-on' : '';
  return <nav className="qp-tabs" aria-label="Menu and QR">
    <NavLink to="/menu-design" className={tab}><Palette size={16} />Menu design</NavLink>
    <NavLink to="/menu-print" className={tab}><BookOpen size={16} />Printed menu</NavLink>
    <NavLink to="/qr-print" className={tab}><QrCode size={16} />Table QR cards</NavLink>
  </nav>;
}
