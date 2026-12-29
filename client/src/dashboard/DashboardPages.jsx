import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  ArrowDownRight, ArrowRight, Bell, Building2, Check, ChevronRight, CircleAlert,
  ClipboardList, Compass, LayoutDashboard, LogOut, MapPin, Package, Pencil, Pill,
  Plus, Search, Settings2, ShieldCheck, ShoppingBag, Store, Trash2, UserRound,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext.jsx';
import api from '../lib/api.js';
import { Button } from '../components/Button.jsx';
import { Brand } from '../components/Navbar.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { LoadingSpinner } from '../components/LoadingSpinner.jsx';
import './dashboard.css';
import { CartProvider } from './CustomerCommerce.jsx';

async function apiRequest(user, method, url, data) {
  const response = await api.request({ method, url, data });
  return response.data;
}

function dateLabel(value) {
  return value ? new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
}

function Status({ value }) {
  return <span className={`workspace-status status-${String(value || '').toLowerCase().replaceAll('_', '-')}`}>{String(value || '—').replaceAll('_', ' ')}</span>;
}

function Message({ error, success }) {
  if (error) return <p className="workspace-alert workspace-alert-error" role="alert"><CircleAlert size={16} />{error}</p>;
  if (success) return <p className="workspace-alert workspace-alert-success" role="status"><Check size={16} />{success}</p>;
  return null;
}

function PasswordChangeForm() {
  const { changePassword } = useAuth();
  const [form, setForm] = useState({ currentPassword: '', password: '', confirmPassword: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const submit = async (event) => {
    event.preventDefault(); setError(''); setSuccess('');
    if (form.password !== form.confirmPassword) { setError('Your new passwords do not match.'); return; }
    setBusy(true);
    try {
      await changePassword(form);
      setForm({ currentPassword: '', password: '', confirmPassword: '' });
      setSuccess('Your password was changed. Other active sessions were signed out.');
    } catch (failure) { setError(failure.response?.data?.error?.message || 'Your password could not be changed.'); }
    finally { setBusy(false); }
  };
  return <section className="workspace-panel workspace-settings-panel"><div className="workspace-panel-heading compact"><div><span className="workspace-panel-kicker">ACCOUNT SECURITY</span><h2>Change password</h2></div></div><Message error={error} success={success} /><form className="workspace-form" onSubmit={submit}><label className="workspace-field"><span>Current password</span><input type="password" autoComplete="current-password" required maxLength="128" value={form.currentPassword} onChange={(event) => setForm({ ...form, currentPassword: event.target.value })} /></label><label className="workspace-field"><span>New password</span><input type="password" autoComplete="new-password" required minLength="12" maxLength="128" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /><small>Use at least 12 characters and three character types.</small></label><label className="workspace-field"><span>Confirm new password</span><input type="password" autoComplete="new-password" required minLength="12" maxLength="128" value={form.confirmPassword} onChange={(event) => setForm({ ...form, confirmPassword: event.target.value })} /></label><Button type="submit" disabled={busy}>{busy ? 'Changing…' : 'Change password'}</Button></form></section>;
}

function DashboardLayout({ kind, children }) {
  const { profile, logout } = useAuth();
  const seller = kind === 'seller';
  const settingsPath = seller ? '/seller/dashboard/settings' : '/account/settings';
  const nav = seller ? [
    ['/seller/dashboard', 'Overview', LayoutDashboard, true],
    ['/seller/dashboard/inventory', 'Medicine inventory', Pill],
    ['/seller/dashboard/orders', 'Order requests', ClipboardList],
    ['/seller/dashboard/settings', 'Pharmacy details', Store],
  ] : [
    ['/account', 'Overview', LayoutDashboard, true],
    ['/account/find-medicine', 'Find nearby medicine', Compass],
    ['/account/search', 'Search medicines', Search],
    ['/account/pharmacies', 'Pharmacies', MapPin],
    ['/account/cart', 'Shopping cart', ShoppingBag],
    ['/account/orders', 'Order history', ClipboardList],
    ['/account/addresses', 'Saved addresses', MapPin],
    ['/account/settings', 'Account settings', Settings2],
  ];
  return <div className="workspace-shell">
    <aside className="workspace-sidebar">
      <Brand light />
      <div className="workspace-sidebar-label">{seller ? 'PHARMACY WORKSPACE' : 'CUSTOMER ACCOUNT'}</div>
      <nav className="workspace-nav" aria-label={`${seller ? 'Seller' : 'Customer'} dashboard navigation`}>
        {nav.map(([to, label, Icon, end]) => <NavLink key={to} to={to} end={end} className={({ isActive }) => `workspace-nav-link${isActive ? ' is-active' : ''}`}><Icon size={17} /><span>{label}</span><ChevronRight className="workspace-nav-chevron" size={14} /></NavLink>)}
      </nav>
      <div className="workspace-side-note"><ShieldCheck size={16} /><span><b>Secure account</b><small>Protected by MediSeek sessions.</small></span></div>
      <button type="button" className="workspace-logout" onClick={logout}><LogOut size={16} /> Sign out</button>
    </aside>
    <div className="workspace-main">
      <header className="workspace-topbar"><div><span>MEDISEEK</span><ChevronRight size={13} /><b>{seller ? 'Seller workspace' : 'Customer account'}</b></div><Link to={settingsPath} className="workspace-user"><span className="workspace-avatar">{(profile?.displayName || 'M').slice(0, 1).toUpperCase()}</span><span><b>{profile?.displayName || 'Your account'}</b><small>{seller ? 'Pharmacy seller' : 'Customer'}</small></span></Link></header>
      <main className="workspace-content">{children || <Outlet />}</main>
    </div>
  </div>;
}

export function CustomerDashboardLayout() { const { user } = useAuth(); return <CartProvider uid={user?.id || 'signed-in'}><DashboardLayout kind="customer" /></CartProvider>; }
export function SellerDashboardLayout() { return <DashboardLayout kind="seller" />; }

function PageHeading({ eyebrow, title, description, action }) {
  return <div className="workspace-page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}

function Metric({ icon: Icon, label, value, note, to }) {
  const content = <><span className="workspace-metric-icon"><Icon size={18} /></span><small>{label}</small><b>{value ?? '—'}</b><span className="workspace-metric-note">{note}</span></>;
  return to ? <Link className="workspace-metric" to={to}>{content}<ArrowRight className="workspace-metric-arrow" size={15} /></Link> : <article className="workspace-metric">{content}</article>;
}

function OrderRows({ orders, customer = false, onCancel, busyId }) {
  if (!orders?.length) return <EmptyState icon={ShoppingBag} title="No order requests yet" description={customer ? 'When you request medicine from a verified pharmacy, it will appear here.' : 'Customer order requests will appear here when submitted.'} />;
  return <div className="workspace-order-list">{orders.map((order) => <article className="workspace-order-row" key={order.id}>
    <span className="workspace-order-icon"><Package size={18} /></span>
    <div className="workspace-order-copy"><div><b>Request #{order.id}</b><Status value={order.status} /></div><p>{customer ? `${order.pharmacyName} · ${order.city}` : `${order.customerName || 'Customer'} · ${order.deliveryAddress}`}</p><small>{(order.items || []).map((item) => `${item.name} × ${item.quantity}`).join(', ')} · {dateLabel(order.createdAt)}</small>{order.trackingReference && <small className="workspace-tracking">Tracking: {order.trackingReference}{order.deliveryProvider ? ` · ${order.deliveryProvider}` : ''}</small>}</div>
    {customer && order.sellerDeliveryNotes && <small className="workspace-order-update-note">{order.sellerDeliveryNotes}</small>}
    {customer && order.status === 'REQUESTED' && <button type="button" className="workspace-text-button danger" disabled={busyId === order.id} onClick={() => onCancel(order.id)}>{busyId === order.id ? 'Cancelling…' : 'Cancel request'}</button>}
  </article>)}</div>;
}

export function CustomerOverview() {
  const { user, profile } = useAuth();
  const [data, setData] = useState({ summary: null, medicines: [], pharmacies: [], orders: [], notifications: [] });
  const [query, setQuery] = useState('');
  const [city, setCity] = useState('');
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState(null);
  const [requestForm, setRequestForm] = useState({ quantity: '1', deliveryAddress: '', deliveryPhone: profile?.phoneNumber || '', deliveryNotes: '' });

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [summary, medicines, pharmacies, orders, notifications] = await Promise.all([
        apiRequest(user, 'get', '/api/customer/summary'), apiRequest(user, 'get', '/api/customer/medicines'),
        apiRequest(user, 'get', '/api/customer/pharmacies'), apiRequest(user, 'get', '/api/customer/orders'),
        apiRequest(user, 'get', '/api/customer/notifications'),
      ]);
      setData({ summary: summary.summary, medicines: medicines.medicines, pharmacies: pharmacies.pharmacies, orders: orders.orders, notifications: notifications.notifications });
    } catch (requestError) { setError(requestError.response?.data?.error?.message || 'We could not load your dashboard. Try again.'); }
    finally { setLoading(false); }
  }, [user]);
  useEffect(() => { load(); }, [load]);

  const search = async (event) => {
    event.preventDefault(); setSearching(true); setError('');
    try {
      const params = new URLSearchParams({ q: query, city });
      const [medicines, pharmacies] = await Promise.all([
        apiRequest(user, 'get', `/api/customer/medicines?${params}`),
        apiRequest(user, 'get', `/api/customer/pharmacies?${new URLSearchParams({ city })}`),
      ]);
      setData((current) => ({ ...current, medicines: medicines.medicines, pharmacies: pharmacies.pharmacies }));
    } catch (requestError) { setError(requestError.response?.data?.error?.message || 'Search could not be completed.'); }
    finally { setSearching(false); }
  };
  const submitRequest = async (event) => {
    event.preventDefault(); if (!selected) return;
    setError(''); setNotice('');
    try {
      const result = await apiRequest(user, 'post', '/api/customer/orders', {
        pharmacyId: selected.pharmacyId, deliveryAddress: requestForm.deliveryAddress,
        deliveryPhone: requestForm.deliveryPhone, deliveryNotes: requestForm.deliveryNotes,
        items: [{ medicineId: selected.id, quantity: Number(requestForm.quantity) }],
      });
      setNotice(`${result.message} Reference #${result.order.id}.`); setSelected(null); await load();
    } catch (requestError) { setError(requestError.response?.data?.error?.message || 'The order request could not be submitted.'); }
  };
  const cancelRequest = async (id) => {
    setError('');
    try { await apiRequest(user, 'patch', `/api/customer/orders/${id}/cancel`); await load(); }
    catch (requestError) { setError(requestError.response?.data?.error?.message || 'The request could not be cancelled.'); }
  };
  const markRead = async (notification) => {
    try {
      await apiRequest(user, 'patch', `/api/customer/notifications/${notification.id}/read`);
      setData((current) => ({ ...current, notifications: current.notifications.map((item) => item.id === notification.id ? { ...item, readAt: new Date().toISOString() } : item) }));
    } catch (requestError) { setError(requestError.response?.data?.error?.message || 'Notification could not be updated.'); }
  };

  return <>
    <PageHeading eyebrow="CUSTOMER DASHBOARD" title={`Hello, ${(profile?.displayName || 'there').split(' ')[0]}.`} description="Search verified pharmacy listings and keep track of your order requests." action={<Link className="workspace-heading-link" to="/account/settings"><UserRound size={15} /> Account settings</Link>} />
    <Message error={error} success={notice} />
    {loading ? <div className="workspace-loading"><LoadingSpinner label="Loading your account…" /></div> : <>
      <section className="workspace-metrics-grid" aria-label="Account overview">
        <Metric icon={ShoppingBag} label="Order requests" value={data.summary?.order_count ?? 0} note={`${data.summary?.active_order_count ?? 0} in progress`} to="/account/orders" />
        <Metric icon={Bell} label="Unread updates" value={data.summary?.unread_notification_count ?? 0} note="Order and account notices" />
        <Metric icon={MapPin} label="Available pharmacies" value={data.pharmacies.length} note="Verified listings in results" />
      </section>
      <Link to="/account/find-medicine" className="workspace-panel find-medicine-promo"><span><Compass size={20} /></span><div><b>Find Nearby Medicine</b><p>Search for medicines and find the nearest pharmacies that have them available.</p></div><ArrowRight size={17} /></Link>
      <section className="workspace-panel customer-search-panel">
        <div className="workspace-panel-heading"><div><span className="workspace-panel-kicker">MEDICINE DIRECTORY</span><h2>Search medicines</h2><p>Availability shown here comes from seller listings in MediSeek.</p></div><span className="workspace-panel-mark"><Search size={19} /></span></div>
        <form className="workspace-search-form" onSubmit={search}>
          <label className="workspace-field"><span>Medicine or generic name</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search a medicine" /></label>
          <label className="workspace-field"><span>City</span><input value={city} onChange={(event) => setCity(event.target.value)} placeholder="Enter your city" /></label>
          <Button type="submit" disabled={searching}>{searching ? 'Searching…' : <><Search size={15} /> Search</>}</Button>
        </form>
        <div className="workspace-medicine-results">{data.medicines.length ? data.medicines.slice(0, 6).map((medicine) => <article className="workspace-medicine-card" key={`${medicine.id}-${medicine.pharmacyId}`}>
          <div className="workspace-medicine-glyph"><Pill size={18} /></div><div className="workspace-medicine-info"><b>{medicine.name}</b><span>{[medicine.genericName, medicine.strength, medicine.dosageForm].filter(Boolean).join(' · ') || medicine.category}</span><small><Store size={12} /> {medicine.pharmacyName} · {medicine.city}</small></div><div className="workspace-medicine-action"><b>PKR {Number(medicine.pricePkr).toLocaleString()}</b><small>{medicine.stockQuantity} listed in stock</small><button type="button" onClick={() => { setSelected(medicine); setRequestForm((form) => ({ ...form, quantity: '1' })); }}>Request</button></div>
        </article>) : <EmptyState icon={Pill} title="No matching medicines" description="Try another name or city. Only verified pharmacy listings with available stock are shown." />}</div>
      </section>
      <div className="workspace-two-column">
        <section className="workspace-panel"><div className="workspace-panel-heading compact"><div><span className="workspace-panel-kicker">YOUR AREA</span><h2>Pharmacies serving your search</h2></div><Compass size={18} /></div>
          {data.pharmacies.length ? <div className="workspace-pharmacy-list">{data.pharmacies.slice(0, 5).map((pharmacy) => <article key={pharmacy.id}><span><Building2 size={17} /></span><div><b>{pharmacy.name}</b><small>{pharmacy.city} · {pharmacy.address}</small></div><small>{pharmacy.availableMedicineCount} listed</small></article>)}</div> : <EmptyState icon={MapPin} title="No verified pharmacies in this search" description="Try a different city. This list does not use demo pharmacy data." />}
        </section>
        <section className="workspace-panel"><div className="workspace-panel-heading compact"><div><span className="workspace-panel-kicker">ACCOUNT UPDATES</span><h2>Notifications</h2></div><Bell size={18} /></div>
          {data.notifications.length ? <div className="workspace-notification-list">{data.notifications.slice(0, 4).map((item) => <article className={item.readAt ? '' : 'unread'} key={item.id}><span className="workspace-notification-dot" /><div><b>{item.title}</b><p>{item.message}</p><small>{dateLabel(item.createdAt)}</small></div>{!item.readAt && <button type="button" className="workspace-text-button" onClick={() => markRead(item)}>Mark read</button>}</article>)}</div> : <EmptyState icon={Bell} title="You’re all caught up" description="Updates about order requests will appear here." />}
        </section>
      </div>
      <section className="workspace-panel"><div className="workspace-panel-heading compact"><div><span className="workspace-panel-kicker">LATEST ACTIVITY</span><h2>Order tracking</h2></div><Link to="/account/orders" className="workspace-inline-link">View history <ArrowRight size={14} /></Link></div><OrderRows orders={data.orders.slice(0, 3)} customer /></section>
    </>}
    {selected && <div className="workspace-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}><section className="workspace-modal" role="dialog" aria-modal="true" aria-labelledby="request-title"><button className="workspace-modal-close" type="button" aria-label="Close order request" onClick={() => setSelected(null)}>×</button><span className="workspace-panel-kicker">NO PAYMENT REQUIRED</span><h2 id="request-title">Request {selected.name}</h2><p>This sends a request to {selected.pharmacyName}. The pharmacy must confirm availability and delivery.</p><form onSubmit={submitRequest} className="workspace-form">
      <label className="workspace-field"><span>Quantity</span><input type="number" min="1" max={selected.stockQuantity} required value={requestForm.quantity} onChange={(event) => setRequestForm({ ...requestForm, quantity: event.target.value })} /></label>
      <label className="workspace-field"><span>Delivery address</span><textarea required minLength="5" maxLength="500" value={requestForm.deliveryAddress} onChange={(event) => setRequestForm({ ...requestForm, deliveryAddress: event.target.value })} /></label>
      <label className="workspace-field"><span>Contact phone</span><input required type="tel" minLength="7" maxLength="32" value={requestForm.deliveryPhone} onChange={(event) => setRequestForm({ ...requestForm, deliveryPhone: event.target.value })} /></label>
      <label className="workspace-field"><span>Delivery notes (optional)</span><textarea maxLength="500" value={requestForm.deliveryNotes} onChange={(event) => setRequestForm({ ...requestForm, deliveryNotes: event.target.value })} /></label>
      <Button type="submit">Send order request <ArrowRight size={15} /></Button></form></section></div>}
  </>;
}

export function CustomerOrdersPage() {
  const { user } = useAuth(); const [orders, setOrders] = useState([]); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [busyId, setBusyId] = useState(null);
  const load = useCallback(async () => { setLoading(true); try { setOrders((await apiRequest(user, 'get', '/api/customer/orders')).orders); } catch (e) { setError(e.response?.data?.error?.message || 'Order history is unavailable.'); } finally { setLoading(false); } }, [user]);
  useEffect(() => { load(); }, [load]);
  const cancel = async (id) => { setBusyId(id); setError(''); try { await apiRequest(user, 'patch', `/api/customer/orders/${id}/cancel`); await load(); } catch (e) { setError(e.response?.data?.error?.message || 'Could not cancel this request.'); } finally { setBusyId(null); } };
  return <><PageHeading eyebrow="CUSTOMER ACCOUNT" title="Order history" description="Track order requests and delivery updates from pharmacies." action={<Link to="/account" className="workspace-heading-link"><Search size={15} /> Find medicine</Link>} /><Message error={error} />{loading ? <div className="workspace-loading"><LoadingSpinner label="Loading order history…" /></div> : <section className="workspace-panel"><OrderRows orders={orders} customer onCancel={cancel} busyId={busyId} /></section>}</>;
}

export function CustomerSettingsPage() {
  const { user, profile, refreshProfile } = useAuth(); const [displayName, setDisplayName] = useState(profile?.displayName || ''); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [success, setSuccess] = useState('');
  const save = async (event) => { event.preventDefault(); setBusy(true); setError(''); setSuccess(''); try { await apiRequest(user, 'patch', '/api/auth/profile', { displayName }); await refreshProfile(); setSuccess('Your profile was updated.'); } catch (e) { setError(e.response?.data?.error?.message || 'Profile settings could not be saved.'); } finally { setBusy(false); } };
  return <><PageHeading eyebrow="CUSTOMER ACCOUNT" title="Account settings" description="Manage the profile details saved by MediSeek." /><Message error={error} success={success} /><section className="workspace-panel workspace-settings-panel"><form className="workspace-form" onSubmit={save}><label className="workspace-field"><span>Display name</span><input required minLength="2" maxLength="120" value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></label><label className="workspace-field"><span>Email</span><input value={profile?.email || user?.email || ''} disabled /></label><label className="workspace-field"><span>Phone</span><input value={profile?.phoneNumber || user?.phoneNumber || 'Not provided'} disabled /></label><p className="workspace-muted-note"><ShieldCheck size={15} /> Your sign-in details are secured by MediSeek.</p><Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</Button></form></section><PasswordChangeForm /></>;
}

export function SellerOverview() {
  const { user } = useAuth(); const [data, setData] = useState(null); const [error, setError] = useState(''); const [loading, setLoading] = useState(true);
  const load = useCallback(async () => { setLoading(true); try { setData((await apiRequest(user, 'get', '/api/seller/dashboard'))); } catch (e) { setError(e.response?.data?.error?.message || 'Seller dashboard could not be loaded.'); } finally { setLoading(false); } }, [user]);
  useEffect(() => { load(); }, [load]);
  return <><PageHeading eyebrow="SELLER WORKSPACE" title={data?.pharmacy?.name || 'Pharmacy overview'} description="Manage your pharmacy listing, stock and customer order requests." action={<Link to="/seller/dashboard/inventory" className="workspace-heading-link"><Plus size={15} /> Manage inventory</Link>} /><Message error={error} />{loading ? <div className="workspace-loading"><LoadingSpinner label="Loading pharmacy dashboard…" /></div> : data && <>
    <section className="workspace-pharmacy-banner"><span className="workspace-pharmacy-banner-icon"><Store size={22} /></span><div><span className="workspace-panel-kicker">PHARMACY PROFILE</span><h2>{data.pharmacy.name}</h2><p><MapPin size={13} /> {data.pharmacy.city} · {data.pharmacy.address}</p></div><Status value={data.pharmacy.verificationStatus} /></section>
    <section className="workspace-metrics-grid seller-metrics"><Metric icon={Pill} label="Listed medicines" value={data.summary.listedMedicines} note="Items in your catalog" to="/seller/dashboard/inventory" /><Metric icon={ClipboardList} label="Pending requests" value={data.summary.pendingRequests} note="Need your review" to="/seller/dashboard/orders" /><Metric icon={Package} label="Active orders" value={data.summary.activeOrders} note="Currently being prepared or delivered" to="/seller/dashboard/orders" /><Metric icon={Check} label="Completed requests" value={data.summary.completedRequests} note="Marked delivered by your pharmacy" /></section>
    <div className="workspace-info-banner"><CircleAlert size={17} /><p><b>Payment and revenue reporting are not enabled.</b> These figures reflect order-request activity only and do not represent paid sales.</p></div>
    <section className="workspace-panel"><div className="workspace-panel-heading compact"><div><span className="workspace-panel-kicker">SELLER TOOLS</span><h2>Keep your pharmacy up to date</h2></div></div><div className="workspace-action-grid"><Link to="/seller/dashboard/inventory"><Pill size={18} /><b>Manage medicine inventory</b><small>Add listings, prices and stock.</small><ArrowRight size={15} /></Link><Link to="/seller/dashboard/orders"><ClipboardList size={18} /><b>Review order requests</b><small>Update progress and delivery details.</small><ArrowRight size={15} /></Link><Link to="/seller/dashboard/settings"><Building2 size={18} /><b>Pharmacy details</b><small>Update contact and location details.</small><ArrowRight size={15} /></Link></div></section>
  </>}</>;
}

const emptyMedicine = { name: '', genericName: '', strength: '', dosageForm: '', category: 'Other', pricePkr: '', stockQuantity: '0', isListed: true, prescriptionStatus: 'UNKNOWN' };

export function SellerInventoryPage() {
  const { user } = useAuth(); const [items, setItems] = useState([]); const [form, setForm] = useState(emptyMedicine); const [editing, setEditing] = useState(null); const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [success, setSuccess] = useState('');
  const load = useCallback(async () => { setLoading(true); try { setItems((await apiRequest(user, 'get', '/api/seller/inventory')).medicines); } catch (e) { setError(e.response?.data?.error?.message || 'Inventory could not be loaded.'); } finally { setLoading(false); } }, [user]);
  useEffect(() => { load(); }, [load]);
  const edit = (item) => { setEditing(item.id); setForm({ name: item.name, genericName: item.genericName || '', strength: item.strength || '', dosageForm: item.dosageForm || '', category: item.category, pricePkr: item.pricePkr, stockQuantity: String(item.stockQuantity), isListed: item.isListed, prescriptionStatus: item.prescriptionStatus || 'UNKNOWN' }); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const reset = () => { setEditing(null); setForm(emptyMedicine); };
  const save = async (event) => { event.preventDefault(); setBusy(true); setError(''); setSuccess(''); try { const payload = { ...form, pricePkr: Number(form.pricePkr), stockQuantity: Number(form.stockQuantity) }; if (editing) await apiRequest(user, 'patch', `/api/seller/inventory/${editing}`, payload); else await apiRequest(user, 'post', '/api/seller/inventory', payload); setSuccess(editing ? 'Medicine listing updated.' : 'Medicine listing added.'); reset(); await load(); } catch (e) { setError(e.response?.data?.error?.message || 'Inventory could not be saved.'); } finally { setBusy(false); } };
  const remove = async (item) => { if (!window.confirm(`Remove ${item.name} from your active listings?`)) return; setError(''); try { await apiRequest(user, 'delete', `/api/seller/inventory/${item.id}`); setItems((current) => current.map((row) => row.id === item.id ? { ...row, isListed: false } : row)); setSuccess('Medicine listing removed from customer search.'); } catch (e) { setError(e.response?.data?.error?.message || 'Medicine listing could not be removed.'); } };
  const update = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value }));
  return <><PageHeading eyebrow="SELLER WORKSPACE" title="Medicine inventory" description="Maintain your own pharmacy’s listings, prices and stock." /><Message error={error} success={success} />
    <section className="workspace-panel"><div className="workspace-panel-heading compact"><div><span className="workspace-panel-kicker">{editing ? 'EDIT LISTING' : 'NEW LISTING'}</span><h2>{editing ? 'Update medicine details' : 'Add a medicine'}</h2></div><Pill size={18} /></div><form className="workspace-inventory-form" onSubmit={save}>
      <label className="workspace-field"><span>Medicine name</span><input required minLength="2" maxLength="180" value={form.name} onChange={update('name')} /></label><label className="workspace-field"><span>Generic name (optional)</span><input maxLength="180" value={form.genericName} onChange={update('genericName')} /></label><label className="workspace-field"><span>Strength</span><input maxLength="80" placeholder="e.g. 250 mg" value={form.strength} onChange={update('strength')} /></label><label className="workspace-field"><span>Dosage form</span><input maxLength="80" placeholder="e.g. Tablet" value={form.dosageForm} onChange={update('dosageForm')} /></label><label className="workspace-field"><span>Category</span><input required minLength="2" maxLength="80" value={form.category} onChange={update('category')} /></label><label className="workspace-field"><span>Price (PKR)</span><input required type="number" min="0" step="0.01" max="99999999" value={form.pricePkr} onChange={update('pricePkr')} /></label><label className="workspace-field"><span>Stock quantity</span><input required type="number" min="0" max="1000000" step="1" value={form.stockQuantity} onChange={update('stockQuantity')} /></label><label className="workspace-checkbox"><input type="checkbox" checked={form.isListed} onChange={update('isListed')} /> Visible in customer search</label><label className="workspace-field"><span>Prescription status</span><select value={form.prescriptionStatus} onChange={update('prescriptionStatus')}><option value="UNKNOWN">Not confirmed</option><option value="REQUIRED">Prescription required</option><option value="NOT_REQUIRED">Not required</option></select></label><div className="workspace-form-actions"><Button type="submit" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : <><Plus size={15} /> Add listing</>}</Button>{editing && <Button type="button" variant="outline" onClick={reset}>Cancel edit</Button>}</div>
    </form></section>
    <section className="workspace-panel"><div className="workspace-panel-heading compact"><div><span className="workspace-panel-kicker">YOUR CATALOG</span><h2>Medicine listings <small>{items.length}</small></h2></div></div>{loading ? <div className="workspace-loading"><LoadingSpinner label="Loading inventory…" /></div> : items.length ? <div className="workspace-table-wrap"><table className="workspace-table"><thead><tr><th>Medicine</th><th>Price</th><th>Stock</th><th>Visibility</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{items.map((item) => <tr key={item.id} className={!item.isListed ? 'is-unlisted' : ''}><td><b>{item.name}</b><small>{[item.genericName, item.strength, item.dosageForm].filter(Boolean).join(' · ') || item.category}</small></td><td>PKR {Number(item.pricePkr).toLocaleString()}</td><td>{item.stockQuantity}</td><td><Status value={item.isListed ? 'LISTED' : 'HIDDEN'} /></td><td className="workspace-table-actions"><button type="button" aria-label={`Edit ${item.name}`} onClick={() => edit(item)}><Pencil size={15} /></button>{item.isListed && <button type="button" aria-label={`Remove ${item.name}`} onClick={() => remove(item)}><Trash2 size={15} /></button>}</td></tr>)}</tbody></table></div> : <EmptyState icon={Pill} title="Your inventory is empty" description="Add a listing above to begin managing your pharmacy catalog." />}</section>
  </>;
}

const nextStatuses = { REQUESTED: ['ACCEPTED', 'REJECTED'], ACCEPTED: ['PREPARING'], PREPARING: ['READY'], READY: ['OUT_FOR_DELIVERY', 'DELIVERED'], OUT_FOR_DELIVERY: ['DELIVERED'] };

export function SellerOrdersPage() {
  const { user } = useAuth(); const [orders, setOrders] = useState([]); const [drafts, setDrafts] = useState({}); const [loading, setLoading] = useState(true); const [busyId, setBusyId] = useState(null); const [error, setError] = useState(''); const [success, setSuccess] = useState('');
  const load = useCallback(async () => { setLoading(true); try { setOrders((await apiRequest(user, 'get', '/api/seller/orders')).orders); } catch (e) { setError(e.response?.data?.error?.message || 'Order requests could not be loaded.'); } finally { setLoading(false); } }, [user]);
  useEffect(() => { load(); }, [load]);
  const updateOrder = async (order) => { const draft = drafts[order.id] || {}; const status = draft.status || nextStatuses[order.status]?.[0]; if (!status) return; setBusyId(order.id); setError(''); setSuccess(''); try { await apiRequest(user, 'patch', `/api/seller/orders/${order.id}`, { status, deliveryProvider: draft.deliveryProvider || '', trackingReference: draft.trackingReference || '', deliveryNotes: draft.deliveryNotes || '' }); setSuccess(`Order request #${order.id} updated to ${status.replaceAll('_', ' ').toLowerCase()}.`); await load(); } catch (e) { setError(e.response?.data?.error?.message || 'Order request could not be updated.'); } finally { setBusyId(null); } };
  return <><PageHeading eyebrow="SELLER WORKSPACE" title="Order requests" description="Confirm requests, update preparation and add delivery tracking details." /><Message error={error} success={success} />{loading ? <div className="workspace-loading"><LoadingSpinner label="Loading order requests…" /></div> : orders.length ? <div className="workspace-seller-orders">{orders.map((order) => { const choices = nextStatuses[order.status] || []; const draft = drafts[order.id] || {}; return <article className="workspace-panel workspace-seller-order" key={order.id}><div className="workspace-seller-order-heading"><div><span className="workspace-panel-kicker">REQUEST #{order.id} · {dateLabel(order.createdAt)}</span><h2>{order.customerName || 'Customer'}</h2><p>{order.deliveryAddress} · {order.deliveryPhone}</p></div><Status value={order.status} /></div><div className="workspace-seller-order-items">{(order.items || []).map((item) => <span key={item.medicineId}>{item.name} <b>× {item.quantity}</b></span>)}</div><p className="workspace-order-subtotal">Request subtotal PKR {Number(order.requestTotalPkr).toLocaleString()} <small>· No payment has been taken</small></p>{order.deliveryNotes && <p className="workspace-order-note"><b>Customer delivery note:</b> {order.deliveryNotes}</p>}{choices.length > 0 && <div className="workspace-order-update"><label className="workspace-field"><span>Next status</span><select value={draft.status || choices[0]} onChange={(event) => setDrafts((current) => ({ ...current, [order.id]: { ...current[order.id], status: event.target.value } }))}>{choices.map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}</select></label><label className="workspace-field"><span>Delivery provider (optional)</span><input value={draft.deliveryProvider ?? order.deliveryProvider ?? ''} onChange={(event) => setDrafts((current) => ({ ...current, [order.id]: { ...current[order.id], deliveryProvider: event.target.value } }))} /></label><label className="workspace-field"><span>Tracking reference (optional)</span><input value={draft.trackingReference ?? order.trackingReference ?? ''} onChange={(event) => setDrafts((current) => ({ ...current, [order.id]: { ...current[order.id], trackingReference: event.target.value } }))} /></label><label className="workspace-field"><span>Delivery update</span><input value={draft.deliveryNotes ?? order.sellerDeliveryNotes ?? ''} onChange={(event) => setDrafts((current) => ({ ...current, [order.id]: { ...current[order.id], deliveryNotes: event.target.value } }))} /></label><Button type="button" disabled={busyId === order.id} onClick={() => updateOrder(order)}>{busyId === order.id ? 'Updating…' : 'Update request'} <ArrowRight size={14} /></Button></div>}</article>; })}</div> : <section className="workspace-panel"><EmptyState icon={ClipboardList} title="No order requests yet" description="Order requests submitted by customers will appear here. No sample orders are shown." /></section>}</>;
}

export function SellerSettingsPage() {
  const { user, profile, refreshProfile } = useAuth(); const pharmacy = profile?.pharmacy;
  const [form, setForm] = useState({ name: pharmacy?.name || '', city: pharmacy?.city || '', address: pharmacy?.address || '', licenseNumber: pharmacy?.licenseNumber || '', latitude: pharmacy?.latitude ?? '', longitude: pharmacy?.longitude ?? '' });
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [success, setSuccess] = useState('');
  useEffect(() => { if (pharmacy) setForm({ name: pharmacy.name || '', city: pharmacy.city || '', address: pharmacy.address || '', licenseNumber: pharmacy.licenseNumber || '', latitude: pharmacy.latitude ?? '', longitude: pharmacy.longitude ?? '' }); }, [pharmacy]);
  const update = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));
  const save = async (event) => { event.preventDefault(); if ((form.latitude === '') !== (form.longitude === '')) { setError('Enter both latitude and longitude, or leave both blank.'); return; } setBusy(true); setError(''); setSuccess(''); try { await apiRequest(user, 'patch', '/api/seller/pharmacy', { ...form, latitude: form.latitude === '' ? undefined : Number(form.latitude), longitude: form.longitude === '' ? undefined : Number(form.longitude) }); await refreshProfile(); setSuccess('Pharmacy details updated. Coordinates require administrator approval before they appear on the customer map.'); } catch (e) { setError(e.response?.data?.error?.message || 'Pharmacy details could not be saved.'); } finally { setBusy(false); } };
  return <><PageHeading eyebrow="SELLER WORKSPACE" title="Pharmacy details" description="Maintain the pharmacy information attached to your seller account." /><Message error={error} success={success} />{!pharmacy && <Message error="No pharmacy profile is attached to this account. Contact MediSeek support to complete seller onboarding." />}<section className="workspace-panel workspace-settings-panel"><form className="workspace-form" onSubmit={save}><label className="workspace-field"><span>Pharmacy name</span><input required minLength="2" maxLength="160" value={form.name} onChange={update('name')} /></label><label className="workspace-field"><span>City</span><input required minLength="2" maxLength="120" value={form.city} onChange={update('city')} /></label><label className="workspace-field"><span>Address</span><textarea required minLength="5" maxLength="500" value={form.address} onChange={update('address')} /></label><label className="workspace-field"><span>License reference</span><input maxLength="120" value={form.licenseNumber} onChange={update('licenseNumber')} /></label><label className="workspace-field"><span>Latitude (optional)</span><input type="number" step="any" min="-90" max="90" value={form.latitude} onChange={update('latitude')} placeholder="Genuine pharmacy coordinate" /></label><label className="workspace-field"><span>Longitude (optional)</span><input type="number" step="any" min="-180" max="180" value={form.longitude} onChange={update('longitude')} placeholder="Genuine pharmacy coordinate" /></label><div className="workspace-readonly-row"><span>Verification status</span><Status value={pharmacy?.verificationStatus || 'PROFILE REQUIRED'} /></div><div className="workspace-readonly-row"><span>Map location status</span><Status value={pharmacy?.locationStatus || 'PENDING'} /></div><p className="workspace-muted-note"><ShieldCheck size={15} /> Enter coordinates for this real pharmacy only. Coordinates are hidden from map results until an administrator approves them.</p><Button type="submit" disabled={busy || !pharmacy}>{busy ? 'Saving…' : 'Save pharmacy details'}</Button></form></section><PasswordChangeForm /></>;
}
