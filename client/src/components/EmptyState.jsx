import { SearchX } from 'lucide-react';

export function EmptyState({ title = 'Nothing to show just yet', description = 'This part of MediSeek is still taking shape.', icon: Icon = SearchX }) {
  return <div className="empty-state"><span className="empty-state-icon"><Icon size={22} /></span><h3>{title}</h3><p>{description}</p></div>;
}
