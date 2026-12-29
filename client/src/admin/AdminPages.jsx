import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, Filter, Search, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { LoadingSpinner } from '../components/LoadingSpinner.jsx';
import api from '../lib/api.js';

async function adminRequest(user, method, path, data) {
  const response = await api.request({ method, url: `/api/admin${path}`, data });
  return response.data;
}

function dateLabel(value) {
  return value ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
}

function Status({ value }) {
  return <span className={`admin-status ${['VERIFIED', 'DELIVERED', 'ACTIVE'].includes(String(value).toUpperCase()) ? 'admin-status-positive' : ['REJECTED', 'CANCELLED'].includes(String(value).toUpperCase()) ? 'admin-status-muted' : 'admin-status-review'}`}>{String(value || 'Unknown').replaceAll('_', ' ')}</span>;
}

function useAdminData(path) {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  useEffect(() => {
    if (!path) { setData(null); setLoading(false); setError(''); return undefined; }
    let active = true;
    setLoading(true);
    setError('');
    adminRequest(user, 'get', path).then((result) => { if (active) setData(result); })
      .catch((e) => { if (active) setError(e.response?.data?.error?.message || 'Admin data could not be loaded.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user, path, revision]);
  return { data, loading, error, refresh };
}

const pageConfig = {
  users: { title: 'Users', description: 'Customer and seller accounts saved in MediSeek.', path: '/users', key: 'users', columns: ['Account', 'Email', 'Role', 'Orders', 'Joined'] },
  pharmacies: { title: 'Pharmacies', description: 'Review seller pharmacy submissions and verification status.', path: '/pharmacies', key: 'pharmacies', columns: ['Pharmacy', 'Seller', 'Location', 'Submitted', 'Status', 'Actions'] },
  medicines: { title: 'Medicines', description: 'Medicine inventory records from registered pharmacies.', path: '/medicines', key: 'medicines', columns: ['Medicine', 'Pharmacy', 'Category', 'Stock', 'Price', 'Listed'] },
  orders: { title: 'Orders', description: 'Customer order requests. These records do not represent payment.', path: '/orders', key: 'orders', columns: ['Order', 'Customer', 'Pharmacy', 'Items', 'Total', 'Status', 'Submitted'] },
  notifications: { title: 'Notifications', description: 'Notifications persisted for customer and seller accounts.', path: '/notifications', key: 'notifications', columns: ['Notification', 'Recipient', 'Type', 'Created', 'Read'] },
};

function PharmacyDetails({ pharmacy, onClose, onReviewed }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const review = async (status) => {
    if (status === 'REJECTED' && reason.trim().length < 3) { setError('Enter a rejection reason (at least 3 characters).'); return; }
    setBusy(true); setError('');
    try {
      await adminRequest(user, 'patch', `/pharmacies/${pharmacy.id}/review`, status === 'REJECTED' ? { status, reason: reason.trim() } : { status });
      onReviewed();
    } catch (e) { setError(e.response?.data?.error?.message || 'The pharmacy review could not be saved.'); }
    finally { setBusy(false); }
  };
  return <div className="workspace-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="workspace-modal admin-pharmacy-modal" role="dialog" aria-modal="true" aria-labelledby="admin-pharmacy-title">
      <button className="workspace-modal-close" type="button" aria-label="Close pharmacy details" onClick={onClose}>×</button>
      <span className="workspace-panel-kicker">PHARMACY SUBMISSION · #{pharmacy.id}</span><h2 id="admin-pharmacy-title">{pharmacy.name}</h2>
      <div className="admin-detail-grid"><span>Seller</span><b>{pharmacy.sellerName}</b><span>Email</span><b>{pharmacy.sellerEmail || 'Not provided'}</b><span>Phone</span><b>{pharmacy.sellerPhone || 'Not provided'}</b><span>Address</span><b>{pharmacy.address}, {pharmacy.city}</b><span>License</span><b>{pharmacy.licenseNumber || 'Not provided'}</b><span>Submitted</span><b>{dateLabel(pharmacy.createdAt)}</b><span>Status</span><b><Status value={pharmacy.verificationStatus} /></b>
        {pharmacy.reviewReason && <><span>Rejection reason</span><b>{pharmacy.reviewReason}</b></>}
      </div>
      {pharmacy.verificationStatus === 'PENDING' && <label className="workspace-field admin-rejection-field"><span>Rejection reason (required only to reject)</span><textarea maxLength="1000" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Explain what the seller needs to correct." /></label>}
      {error && <p className="admin-inline-error" role="alert">{error}</p>}
      <div className="admin-detail-actions">{pharmacy.verificationStatus === 'PENDING' ? <><button type="button" className="admin-review-button admin-reject-button" disabled={busy} onClick={() => review('REJECTED')}>{busy ? 'Saving…' : 'Reject submission'}</button><button type="button" className="admin-review-button" disabled={busy} onClick={() => review('VERIFIED')}>{busy ? 'Saving…' : 'Approve pharmacy'}</button></> : <button type="button" className="admin-review-button" onClick={onClose}>Close details</button>}</div>
    </section>
  </div>;
}

export function AdminDataPage({ section }) {
  const { user } = useAuth();
  const config = pageConfig[section];
  const { data, loading, error, refresh } = useAdminData(config?.path || null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All statuses');
  const [selected, setSelected] = useState(null);
  const rows = data?.[config?.key] || [];
  const statuses = useMemo(() => ['All statuses', ...new Set(rows.map((row) => row.verificationStatus || row.status || (row.isListed ? 'Listed' : 'Hidden')))], [rows]);
  const filtered = useMemo(() => rows.filter((row) => {
    const status = row.verificationStatus || row.status || (row.isListed ? 'Listed' : 'Hidden');
    return JSON.stringify(row).toLowerCase().includes(query.toLowerCase()) && (filter === 'All statuses' || status === filter);
  }), [rows, query, filter]);
  const pending = section === 'pharmacies' ? rows.filter((row) => row.verificationStatus === 'PENDING').length : rows.length;
  const viewPharmacy = async (row) => {
    try { const result = await adminRequest(user, 'get', `/pharmacies/${row.id}`); setSelected(result.pharmacy); }
    catch (e) { setSelected(row); }
  };
  if (!config) return <section className="admin-page"><h1>Unavailable</h1><EmptyState title="This section is not available" description="No database-backed feature for this section exists yet." /></section>;
  return <section className="admin-page">
    <div className="admin-page-heading"><div><div className="admin-eyebrow">DATABASE RECORDS <span>·</span> LIVE</div><h1>{config.title}</h1><p>{config.description}</p></div></div>
    <div className="admin-module-summary"><span className="admin-summary-icon"><ShieldCheck size={18} /></span><div><span>{section === 'pharmacies' ? 'Pending applications' : 'Database records'}</span><b>{pending}</b></div><small>{loading ? 'Loading…' : `${rows.length} records returned`}</small></div>
    {error && <div className="admin-load-error" role="alert"><p>{error}</p><button type="button" onClick={refresh}>Try again</button></div>}
    <section className="admin-panel admin-list-panel"><div className="admin-list-toolbar"><div className="admin-search"><Search size={16} /><input aria-label={`Search ${config.title.toLowerCase()}`} placeholder={`Search ${config.title.toLowerCase()}`} value={query} onChange={(event) => setQuery(event.target.value)} /></div><label className="admin-filter"><Filter size={15} /><select aria-label="Filter by status" value={filter} onChange={(event) => setFilter(event.target.value)}>{statuses.map((status) => <option key={status}>{status}</option>)}</select><ChevronDown size={14} /></label></div>
      {loading ? <div className="admin-loading"><LoadingSpinner label={`Loading ${config.title.toLowerCase()}…`} /></div> : error ? null : <div className="admin-table-wrap"><table className="admin-table"><thead><tr>{config.columns.map((column) => <th key={column}>{column.toUpperCase()}</th>)}</tr></thead><tbody>
        {filtered.map((row) => <tr key={row.id}>
          {section === 'users' && <><td><b>{row.displayName}</b><small>{row.phoneNumber || 'No phone on file'}</small></td><td>{row.email || '—'}</td><td>{row.role}</td><td>{row.orderCount}</td><td>{dateLabel(row.createdAt)}</td></>}
          {section === 'pharmacies' && <><td><b>{row.name}</b><small>{row.licenseNumber ? `License ${row.licenseNumber}` : 'No license provided'}</small></td><td><b>{row.sellerName}</b><small>{[row.sellerEmail, row.sellerPhone].filter(Boolean).join(' · ') || 'No contact details'}</small></td><td>{row.address}, {row.city}</td><td>{dateLabel(row.createdAt)}</td><td><Status value={row.verificationStatus} /></td><td><button className="admin-row-action" type="button" onClick={() => viewPharmacy(row)}>View details</button></td></>}
          {section === 'medicines' && <><td><b>{row.name}</b><small>{row.genericName || `Listing #${row.id}`}</small></td><td>{row.pharmacyName}<small>{row.sellerName}</small></td><td>{row.category}</td><td>{row.stockQuantity}</td><td>PKR {Number(row.pricePkr).toLocaleString()}</td><td><Status value={row.isListed ? 'Listed' : 'Hidden'} /></td></>}
          {section === 'orders' && <><td><b>Request #{row.id}</b></td><td>{row.customerName}<small>{row.customerEmail || row.deliveryAddress}</small></td><td>{row.pharmacyName}</td><td>{row.items?.map((item) => `${item.name} × ${item.quantity}`).join(', ') || 'No items'}</td><td>PKR {Number(row.totalPkr).toLocaleString()}</td><td><Status value={row.status} /></td><td>{dateLabel(row.createdAt)}</td></>}
          {section === 'notifications' && <><td><b>{row.title}</b><small>{row.message}</small></td><td>{row.recipientName}<small>{row.recipientEmail || '—'}</small></td><td>{row.type}</td><td>{dateLabel(row.createdAt)}</td><td>{row.readAt ? dateLabel(row.readAt) : 'Unread'}</td></>}
        </tr>)}
        {!filtered.length && <tr><td className="admin-empty-row" colSpan={config.columns.length}>{query || filter !== 'All statuses' ? 'No records match these filters.' : section === 'pharmacies' ? 'There are no pharmacy submissions yet.' : `No ${config.title.toLowerCase()} records yet.`}</td></tr>}
      </tbody></table></div>}
      {!error && <div className="admin-list-footer"><span>Showing {loading ? '—' : filtered.length} of {rows.length} records</span>{section === 'orders' && <span>Order records are requests, not payments.</span>}</div>}
    </section>
    {selected && <PharmacyDetails pharmacy={selected} onClose={() => setSelected(null)} onReviewed={() => { setSelected(null); refresh(); }} />}
  </section>;
}

export function AdminReportsPage() {
  return <section className="admin-page"><div className="admin-page-heading"><div><div className="admin-eyebrow">PLATFORM INSIGHTS <span>·</span> LIVE COUNTS</div><h1>Reports & analytics</h1><p>Current totals from MediSeek database records.</p></div></div><AdminSummary /></section>;
}

function AdminSummary() {
  const { data, loading, error, refresh } = useAdminData('/overview');
  const summary = data?.summary || {};
  if (loading) return <div className="admin-loading"><LoadingSpinner label="Loading platform totals…" /></div>;
  if (error) return <div className="admin-load-error" role="alert"><p>{error}</p><button type="button" onClick={refresh}>Try again</button></div>;
  return <div className="reports-metrics">{[['Users', summary.totalUsers], ['Customers', summary.customers], ['Sellers', summary.sellers], ['Pharmacies', summary.totalPharmacies], ['Pending pharmacies', summary.pendingPharmacies], ['Medicines', summary.totalMedicines], ['Orders', summary.totalOrders], ['Active orders', summary.activeOrders], ['Notifications', summary.totalNotifications]].map(([label, value]) => <article key={label}><span>{label}</span><b>{value ?? 0}</b><small>Current database count</small></article>)}</div>;
}

export function AdminSettingsPage() {
  return <section className="admin-page"><div className="admin-page-heading"><div><div className="admin-eyebrow">ADMIN WORKSPACE</div><h1>Admin settings</h1><p>Administrator access is enforced by the server session and PostgreSQL role.</p></div></div><section className="admin-panel admin-list-panel"><div className="admin-panel-heading"><div><h2>Authorization</h2><p>Role is resolved from the existing users record for every admin API request.</p></div><ShieldCheck size={19} /></div></section><Link className="settings-audit-link" to="/admin">Back to dashboard <ArrowRight size={14} /></Link></section>;
}
