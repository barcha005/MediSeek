import { useState } from 'react';
import { Cross, LogOut, Menu, X } from 'lucide-react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Button } from './Button.jsx';
import { useAuth } from '../auth/AuthContext.jsx';

const links = [
  { to: '/', label: 'Home', end: true },
  { to: '/about', label: 'About' },
  { to: '/faq', label: 'FAQs' },
  { to: '/contact', label: 'Contact' },
];

export function Brand({ light = false }) {
  return <Link className={`brand ${light ? 'brand-light' : ''}`} to="/" aria-label="MediSeek home">
    <span className="brand-mark"><Cross size={19} strokeWidth={3} /></span>
    <span>Medi<span>Seek</span></span>
  </Link>;
}

export function Navbar() {
  const [open, setOpen] = useState(false);
  const { user, profile, logout } = useAuth();
  const location = useLocation();
  const close = () => setOpen(false);
  return <>
    <div className="announcement"><span className="announcement-dot" /> A more thoughtful way to find your care</div>
    <header className="site-header">
      <div className="container nav-inner">
        <Brand />
        <button className="mobile-menu-button" aria-label={open ? 'Close navigation' : 'Open navigation'} aria-expanded={open} aria-controls="primary-navigation" onClick={() => setOpen(!open)}>{open ? <X size={21} /> : <Menu size={21} />}</button>
        <nav id="primary-navigation" className={`primary-navigation ${open ? 'is-open' : ''}`} aria-label="Primary navigation">
          {links.map((link) => <NavLink key={link.to} to={link.to} end={link.end} onClick={close} className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>{link.label}</NavLink>)}
          <div className="mobile-nav-actions">{user ? <><Button to={profile?.role === 'ADMIN' ? '/admin' : profile?.role === 'SELLER' ? '/seller/dashboard' : '/account'} variant="quiet" onClick={close}>My account</Button><Button onClick={() => { close(); logout(); }}>Sign out</Button></> : <><Button to="/login" variant="quiet" onClick={close}>Log in</Button><Button to="/register" onClick={close}>Create account</Button></>}</div>
        </nav>
        <div className="desktop-nav-actions">{user ? <><Link className="login-link" to={profile?.role === 'ADMIN' ? '/admin' : profile?.role === 'SELLER' ? '/seller/dashboard' : '/account'}>{profile?.displayName || 'My account'}</Link><Button variant="quiet" onClick={logout}><LogOut size={14} /> Sign out</Button></> : <><Link className="login-link" to="/login">Log in</Link><Button to="/register">Get started</Button></>}</div>
      </div>
    </header>
    <span className="sr-only" aria-live="polite">{location.pathname === '/' ? 'Home page' : `${location.pathname.slice(1)} page`}</span>
  </>;
}
