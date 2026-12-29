import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Building2, ClipboardList, Pill, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { LoadingSpinner } from '../components/LoadingSpinner.jsx';
import api from '../lib/api.js';

function dateLabel(value) {
  return value ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
}

export function AdminOverview() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    (async () => {
      try {
        const response = await api.get('/api/admin/overview');
        if (active) setData(response.data);
      } catch (e) { if (active) setError(e.response?.data?.error?.message || 'Admin dashboard data could not be loaded.'); }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [user, revision]);
  const summary = data?.summary || {};
  const cards = [
    ['Registered accounts', summary.totalUsers, Users, '/admin/users'],
    ['Pharmacy applications', summary.totalPharmacies, Building2, '/admin/pharmacies'],
    ['Pending verification', summary.pendingPharmacies, Building2, '/admin/pharmacies'],
    ['Orders', summary.totalOrders, ClipboardList, '/admin/orders'],
    ['Medicine listings', summary.totalMedicines, Pill, '/admin/medicines'],
  ];
  return <section className="admin-page">
    <div className="admin-page-heading"><div><div className="admin-eyebrow">PLATFORM OVERVIEW <span>·</span> LIVE DATA</div><h1>Welcome to the admin overview</h1><p>Current account, pharmacy, inventory and order records from MediSeek.</p></div><button type="button" className="admin-row-action" onClick={refresh}>Refresh data</button></div>
    {error && <div className="admin-load-error" role="alert"><p>{error}</p><button type="button" onClick={refresh}>Try again</button></div>}
    {loading ? <div className="admin-loading"><LoadingSpinner label="Loading admin dashboard…" /></div> : error ? null : <>
      <div className="admin-stat-grid">{cards.map(([label, value, Icon, route]) => <Link to={route} className="admin-stat-card" key={label}><div className="admin-stat-top"><span className="admin-stat-icon"><Icon size={18} /></span><span className="admin-stat-note">Database</span></div><span className="admin-stat-label">{label}</span><b className="admin-stat-value">{value ?? 0}</b><span className="admin-stat-change">View records</span></Link>)}</div>
      <div className="admin-overview-grid"><section className="admin-panel queue-panel"><div className="admin-panel-heading"><div><h2>Needs attention</h2><p>Live pharmacy verification queue</p></div><span className="queue-indicator">{summary.pendingPharmacies ?? 0}</span></div>
        {(data?.recentPharmacies || []).filter((pharmacy) => pharmacy.status === 'PENDING').length ? (data.recentPharmacies.filter((pharmacy) => pharmacy.status === 'PENDING').map((pharmacy) => <Link to="/admin/pharmacies" className="queue-row" key={pharmacy.id}><span className="queue-icon queue-pharmacy"><Building2 size={16} /></span><span><b>{pharmacy.name}</b><small>{pharmacy.sellerName} · {pharmacy.city} · {dateLabel(pharmacy.createdAt)}</small></span><strong>Review</strong></Link>)) : <p className="admin-empty-note">No pending pharmacy submissions.</p>}
      </section><section className="admin-panel queue-panel"><div className="admin-panel-heading"><div><h2>Database totals</h2><p>Current account and activity counts</p></div></div><div className="admin-total-list"><span>Customers <b>{summary.customers ?? 0}</b></span><span>Sellers <b>{summary.sellers ?? 0}</b></span><span>Verified pharmacies <b>{summary.verifiedPharmacies ?? 0}</b></span><span>Rejected pharmacies <b>{summary.rejectedPharmacies ?? 0}</b></span><span>Active orders <b>{summary.activeOrders ?? 0}</b></span><span>Notifications <b>{summary.totalNotifications ?? 0}</b></span></div></section></div>
      <section className="admin-panel admin-activity-table"><div className="admin-panel-heading"><div><h2>Recent pharmacy submissions</h2><p>Most recently created pharmacy records</p></div><Link className="admin-view-all" to="/admin/pharmacies">View pharmacies <ArrowRight size={14} /></Link></div><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>PHARMACY</th><th>SELLER</th><th>LOCATION</th><th>SUBMITTED</th><th>STATUS</th></tr></thead><tbody>{(data?.recentPharmacies || []).map((pharmacy) => <tr key={pharmacy.id}><td><b>{pharmacy.name}</b><small>#{pharmacy.id}</small></td><td>{pharmacy.sellerName}</td><td>{pharmacy.city}</td><td>{dateLabel(pharmacy.createdAt)}</td><td><span className="admin-status admin-status-review">{pharmacy.status}</span></td></tr>)}{!data?.recentPharmacies?.length && <tr><td className="admin-empty-row" colSpan="5">No pharmacy submissions yet.</td></tr>}</tbody></table></div></section>
    </>}
  </section>;
}
