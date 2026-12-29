import { useState } from 'react';
import { Activity, Bell, Building2, ChevronDown, ClipboardList, FileBarChart2, LayoutDashboard, Menu, MessageSquareWarning, Pill, Settings2, ShieldCheck, Star, Users, X } from 'lucide-react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Brand } from '../components/Navbar.jsx';
import { useAuth } from '../auth/AuthContext.jsx';

const adminNav = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/users', label: 'Users', icon: Users },
  { to: '/admin/pharmacies', label: 'Pharmacies', icon: Building2 },
  { to: '/admin/medicines', label: 'Medicines', icon: Pill },
  { to: '/admin/orders', label: 'Orders', icon: ClipboardList },
  { to: '/admin/complaints', label: 'Complaints', icon: MessageSquareWarning },
  { to: '/admin/reviews', label: 'Reviews', icon: Star },
  { to: '/admin/notifications', label: 'Notifications', icon: Bell },
  { to: '/admin/reports', label: 'Reports', icon: FileBarChart2 },
  { to: '/admin/audit-logs', label: 'Audit logs', icon: Activity },
  { to: '/admin/settings', label: 'Settings', icon: Settings2 },
];

export function AdminLayout() {
  const { profile } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const current = adminNav.find((item) => item.end ? location.pathname === item.to : location.pathname.startsWith(item.to));
  const close = () => setMenuOpen(false);
  return <div className="admin-shell">
    <aside className={`admin-sidebar ${menuOpen ? 'admin-sidebar-open' : ''}`}>
      <div className="admin-brand"><Brand light /><small>ADMIN CONSOLE</small></div>
      <div className="admin-nav-heading">WORKSPACE</div>
      <nav className="admin-nav" aria-label="Admin navigation">
        {adminNav.map(({ to, label, icon: Icon, end }) => <NavLink key={to} to={to} end={end} onClick={close} className={({ isActive }) => `admin-nav-link ${isActive ? 'is-active' : ''}`}><Icon size={17} /><span>{label}</span></NavLink>)}
      </nav>
      <div className="admin-sidebar-bottom"><span className="admin-sidebar-shield"><ShieldCheck size={17} /></span><b>Access controlled</b><small>Production access must be verified by the server.</small></div>
    </aside>
    {menuOpen && <button className="admin-sidebar-scrim" aria-label="Close admin navigation" onClick={close} />}
    <div className="admin-main-shell">
      <header className="admin-topbar"><button className="admin-menu-toggle" aria-label={menuOpen ? 'Close admin menu' : 'Open admin menu'} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X size={20} /> : <Menu size={20} />}</button><div className="admin-breadcrumb"><span>Workspace</span><span>/</span><b>{current?.label || 'Overview'}</b></div><div className="admin-top-actions"><span className="admin-preview-chip"><span /> ADMIN</span><div className="admin-profile"><span className="admin-avatar">{(profile?.displayName || 'Admin').slice(0, 2).toUpperCase()}</span><span><b>{profile?.displayName || 'Administrator'}</b><small>Super Admin</small></span><ChevronDown size={14} /></div></div></header>
      <main className="admin-content"><Outlet /></main>
    </div>
  </div>;
}
