import { ArrowRight, MapPin, ShieldCheck } from 'lucide-react';

export function PharmacyCard({ name, area, description, initials = 'DP' }) {
  return <article className="pharmacy-card">
    <div className="pharmacy-card-top"><div className="pharmacy-monogram" aria-hidden="true">{initials}</div><span className="demo-badge">DEMO CONTENT</span></div>
    <div className="pharmacy-demo-label"><ShieldCheck size={14} /> Sample profile · not a real pharmacy</div>
    <h3>{name}</h3><p className="pharmacy-area"><MapPin size={14} /> {area}</p>
    <p className="pharmacy-description">{description}</p>
    <div className="pharmacy-card-bottom"><span>Preview only · no live stock</span><ArrowRight size={17} /></div>
  </article>;
}
