import { Search } from 'lucide-react';
import { useState } from 'react';

export function SearchBar({ onSearch, compact = false }) {
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState('');
  const submit = (event) => {
    event.preventDefault();
    if (!query.trim()) {
      setMessage('Enter a medicine or health product to start your search.');
      return;
    }
    onSearch?.(query.trim());
    setMessage('Search listings are coming soon. No products or pharmacy availability are shown yet.');
  };
  return <div className={`search-wrap ${compact ? 'search-compact' : ''}`}>
    <form className="search-bar" onSubmit={submit} role="search">
      <Search size={19} aria-hidden="true" />
      <label className="sr-only" htmlFor="medicine-search">Search medicines and health products</label>
      <input id="medicine-search" value={query} onChange={(event) => { setQuery(event.target.value); setMessage(''); }} placeholder="Search medicines, vitamins, and more" />
      <button type="submit">Search <span aria-hidden="true">→</span></button>
    </form>
    <p className="search-feedback" aria-live="polite">{message || 'Search listings are not available in this preview.'}</p>
  </div>;
}
