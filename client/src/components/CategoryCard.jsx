import { ArrowUpRight } from 'lucide-react';

export function CategoryCard({ title, detail, icon: Icon, tone = 'green', onClick }) {
  return <button type="button" className="category-card" onClick={onClick}>
    <span className={`category-icon category-${tone}`}><Icon size={23} strokeWidth={1.7} /></span>
    <span className="category-description"><strong>{title}</strong><small>{detail}</small></span>
    <ArrowUpRight className="category-arrow" size={18} />
  </button>;
}
