import { ArrowRight, Mail, MapPin, Phone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Brand } from './Navbar.jsx';

export function Footer() {
  return <footer className="site-footer">
    <div className="container footer-main">
      <div className="footer-intro"><Brand light /><p>Your Health, Just a Search Away.</p><span className="footer-location"><MapPin size={15} /> Built for communities across Pakistan</span></div>
      <div className="footer-links"><h2>Explore</h2><Link to="/">Home</Link><Link to="/about">About MediSeek</Link><Link to="/faq">Frequently asked questions</Link><Link to="/contact">Contact</Link></div>
      <div className="footer-contact"><h2>Need a hand?</h2><p>Questions or feedback? We’re happy to hear from you.</p><a href="mailto:hello@mediseek.pk"><Mail size={15} /> hello@mediseek.pk</a><a href="tel:+920000000000"><Phone size={15} /> +92 (000) 000 0000 <small>placeholder</small></a></div>
      <Link className="footer-cta" to="/contact">Let’s talk <ArrowRight size={16} /></Link>
    </div>
    <div className="container footer-bottom"><span>© 2026 MediSeek. Made with care in Pakistan.</span><span>Everyday wellbeing, a little closer <span className="footer-star">✳</span></span></div>
  </footer>;
}
