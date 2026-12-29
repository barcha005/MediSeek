import { ArrowRight, Pill } from 'lucide-react';

// Use only with explicitly labelled preview content until real catalogue data exists.
export function MedicineCard({ name, type, price, note = 'Preview only · not available to order' }) {
  return <article className="medicine-card">
    <span className="medicine-demo-label">DEMO PRODUCT</span>
    <div className="medicine-art"><span><Pill size={28} /></span></div>
    <div className="medicine-meta"><span>{type}</span><h3>{name}</h3><p>{note}</p></div>
    {price && <div className="medicine-price">PKR {price}</div>}
    <button type="button" className="medicine-link" disabled aria-label={`${name} preview only`}>Preview only <ArrowRight size={15} /></button>
  </article>;
}
