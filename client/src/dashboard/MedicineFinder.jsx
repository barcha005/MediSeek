import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, LocateFixed, MapPin, MessageCircle, Navigation, Pill, Search, ShieldAlert } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useAuth } from '../auth/AuthContext.jsx';
import api from '../lib/api.js';
import { Button } from '../components/Button.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { LoadingSpinner } from '../components/LoadingSpinner.jsx';
import { getLocationErrorMessage, hasApprovedMapCoordinates, looksLikeEmergencySymptoms } from './customerShop.js';

async function customerRequest(user, method, path, data) {
  return (await api.request({ method, url: path, data })).data;
}

export function FindNearbyMedicinePage() {
  const { user } = useAuth(); const navigate = useNavigate();
  const [query, setQuery] = useState(''); const [suggestions, setSuggestions] = useState([]); const [suggesting, setSuggesting] = useState(false);
  const [selected, setSelected] = useState(null); const [quantity, setQuantity] = useState('1');
  const [city, setCity] = useState(''); const [area, setArea] = useState(''); const [coords, setCoords] = useState(null);
  const [data, setData] = useState(null); const [radiusKm, setRadiusKm] = useState(10); const [sort, setSort] = useState('DISTANCE'); const [page, setPage] = useState(1); const [view, setView] = useState('list'); const [highlightedPharmacyId, setHighlightedPharmacyId] = useState(null);
  const mapRef = useRef(null); const markerRefs = useRef(new Map());
  const [loading, setLoading] = useState(false); const [error, setError] = useState(''); const [locationNote, setLocationNote] = useState('Device location is off. Search by city and area instead.');

  useEffect(() => {
    if (query.trim().length < 2 || selected) { setSuggestions([]); return undefined; }
    let alive = true;
    const timer = setTimeout(async () => {
      setSuggesting(true);
      try {
        const params = new URLSearchParams({ q: query.trim(), limit: '10' });
        const result = await customerRequest(user, 'get', `/api/customer/medicines/suggestions?${params}`);
        if (alive) setSuggestions(result.suggestions);
      } catch (e) { if (alive) setError(e.response?.data?.error?.message || 'Medicine suggestions are unavailable.'); }
      finally { if (alive) setSuggesting(false); }
    }, 250);
    return () => { alive = false; clearTimeout(timer); };
  }, [user, query, selected]);

  const locate = () => {
    if (!navigator.geolocation) { setLocationNote('This browser does not provide device location. Use city and area.'); return; }
    setLocationNote('Requesting device permission…');
    navigator.geolocation.getCurrentPosition(({ coords: current }) => {
      setCoords({ lat: current.latitude, lng: current.longitude });
      setLocationNote('Device location is active for this search only. MediSeek does not save it.');
    }, (locationError) => setLocationNote(getLocationErrorMessage(locationError.code)), { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
  };

  const find = async ({ radius = radiusKm, wide = false, nextPage = 1 } = {}) => {
    if (!selected) { setError('Select a medicine from the database suggestions first.'); return; }
    setLoading(true); setError(''); setData(null); setHighlightedPharmacyId(null); setPage(nextPage); setRadiusKm(radius);
    const params = new URLSearchParams({ quantity, radiusKm: String(radius), sort, page: String(nextPage), limit: '20', ...(wide ? {} : { city, area }), ...(coords || {}) });
    try {
      const result = await customerRequest(user, 'get', `/api/customer/medicines/${selected.medicineId}/nearby?${params}`);
      setData(result);
      setView(result.pharmacies?.length ? 'map' : 'list');
    }
    catch (e) { setError(e.response?.data?.error?.message || 'Nearby medicine search is unavailable.'); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    if (view !== 'map') return undefined;
    const node = document.getElementById('nearby-medicine-map');
    if (!node) return undefined;
    const map = L.map(node, { scrollWheelZoom: false, zoomControl: true }).setView(coords ? [coords.lat, coords.lng] : [30.3753, 69.3451], coords ? 11 : 5);
    mapRef.current = map;
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenStreetMap contributors', maxZoom: 19 }).addTo(map);
    return () => { markerRefs.current.clear(); map.remove(); mapRef.current = null; };
  }, [view]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return undefined;
    markerRefs.current.forEach((marker) => map.removeLayer(marker));
    markerRefs.current.clear();
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
    const pharmacies = (data?.pharmacies || []).filter(hasApprovedMapCoordinates);
    const bounds = [];
    pharmacies.forEach((pharmacy) => {
      const id = String(pharmacy.pharmacyId);
      const directions = `https://www.openstreetmap.org/directions?to=${encodeURIComponent(`${pharmacy.latitude},${pharmacy.longitude}`)}`;
      const price = pharmacy.pricePkr == null || !Number.isFinite(Number(pharmacy.pricePkr)) ? '' : `<br>Price: PKR ${escapeHtml(Number(pharmacy.pricePkr).toLocaleString())}`;
      const distance = pharmacy.distanceKm == null || !Number.isFinite(Number(pharmacy.distanceKm)) ? '' : `<br>Distance: ${escapeHtml(Number(pharmacy.distanceKm).toFixed(1))} km`;
      const popup = `<div class="nearby-map-popup"><strong>${escapeHtml(pharmacy.pharmacyName)}</strong><br>${escapeHtml(pharmacy.name)}<br>Available stock: ${escapeHtml(pharmacy.stockQuantity)}${price}${distance}<div class="nearby-map-popup-links"><a href="/account/pharmacies/${encodeURIComponent(pharmacy.pharmacyId)}">View pharmacy details</a><a target="_blank" rel="noopener noreferrer" href="${directions}">Get directions</a></div></div>`;
      const marker = L.marker([Number(pharmacy.latitude), Number(pharmacy.longitude)], { icon: L.divIcon({ className: 'nearby-marker-wrap', html: '<span class="nearby-map-marker" aria-hidden="true"></span>', iconSize: [28, 36], iconAnchor: [14, 34], popupAnchor: [0, -30] }) }).addTo(map).bindPopup(popup);
      marker.on('click', () => {
        setHighlightedPharmacyId(id);
        window.requestAnimationFrame(() => document.getElementById(`nearby-pharmacy-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
      });
      markerRefs.current.set(id, marker);
    });
    if (coords) {
      L.circleMarker([coords.lat, coords.lng], { radius: 8, color: '#172b3a', fillColor: '#256b9a', fillOpacity: 1, weight: 2 }).addTo(map).bindPopup('Your current location (this search only)');
      bounds.push([coords.lat, coords.lng]);
    }
    pharmacies.forEach((pharmacy) => bounds.push([Number(pharmacy.latitude), Number(pharmacy.longitude)]));
    if (bounds.length > 1) map.fitBounds(L.latLngBounds(bounds).pad(0.18), { maxZoom: 15 });
    else if (bounds.length === 1) map.setView(bounds[0], 14);
    else map.setView(coords ? [coords.lat, coords.lng] : [30.3753, 69.3451], coords ? 11 : 5);
    map.invalidateSize();
    return undefined;
  }, [view, data, coords]);

  useEffect(() => {
    markerRefs.current.forEach((marker, id) => {
      const element = marker.getElement();
      if (element) element.classList.toggle('is-highlighted', id === String(highlightedPharmacyId));
    });
  }, [highlightedPharmacyId]);

  const selectPharmacy = (pharmacy) => {
    const id = String(pharmacy.pharmacyId);
    setHighlightedPharmacyId(id);
    if (hasApprovedMapCoordinates(pharmacy)) {
      setView('map');
      window.setTimeout(() => markerRefs.current.get(id)?.openPopup(), 100);
    }
  };

  const totalPages = Math.max(1, Math.ceil((data?.totalCount || 0) / (data?.pageSize || 20)));
  return <>
    <div className="workspace-page-heading"><div><div className="eyebrow">MEDICINE FINDER</div><h1>Find nearby medicine</h1><p>Search current pharmacy listings and check stock for the quantity you need.</p></div></div>
    {error && <p className="workspace-alert workspace-alert-error" role="alert">{error}</p>}
    <section className="workspace-panel nearby-search-panel">
      <label className="workspace-field"><span>Medicine name, brand, generic text, strength, or formulation</span><input value={query} onChange={(event) => { setQuery(event.target.value); setSelected(null); setData(null); }} autoComplete="off" aria-controls="medicine-suggestions" aria-expanded={suggestions.length > 0} /></label>
      {!suggesting && query.trim().length >= 2 && !selected && suggestions.length === 0 && !error && <small role="status">No matching medicine found in the current MediSeek catalog. Try the brand, ingredient text, or another spelling.</small>}
      {suggesting && <small>Searching actual catalog records…</small>}
      {suggestions.length > 0 && <div id="medicine-suggestions" className="nearby-suggestions" role="listbox">{suggestions.map((item) => <button type="button" role="option" aria-selected="false" key={`${item.medicineId}-${item.name}-${item.strength}`} onClick={() => { setSelected(item); setQuery(`${item.name}${item.strength ? ` · ${item.strength}` : ''}${item.dosageForm ? ` · ${item.dosageForm}` : ''}`); setSuggestions([]); setData(null); }}><b>{item.name}</b><small>{[item.genericName, item.strength, item.dosageForm, item.category].filter(Boolean).join(' · ')}</small></button>)}</div>}
      {selected && <p className="workspace-muted-note">Catalog listing: {selected.name} · ingredient text: {selected.genericName || 'Not provided'} · {selected.strength || 'Strength not provided'} · {selected.dosageForm || 'Form not provided'}. Catalog details are seller-entered, not clinical verification.</p>}
      <div className="nearby-search-fields">
        <label className="workspace-field"><span>Radius from device location</span><select value={radiusKm} onChange={(event) => setRadiusKm(Number(event.target.value))}><option value="5">5 km</option><option value="10">10 km</option><option value="20">20 km</option><option value="50">50 km</option></select></label>
        <label className="workspace-field"><span>Sort results</span><select value={sort} onChange={(event) => setSort(event.target.value)}><option value="DISTANCE">Nearest first</option><option value="PRICE_ASC">Lowest price first</option></select></label><label className="workspace-field"><span>Quantity</span><input type="number" min="1" max="50" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label><label className="workspace-field"><span>Manual city</span><input value={city} onChange={(event) => setCity(event.target.value)} /></label><label className="workspace-field"><span>Manual area</span><input value={area} onChange={(event) => setArea(event.target.value)} /></label><Button type="button" variant="outline" onClick={locate}><LocateFixed size={15} /> {coords ? 'Update current location' : 'Use My Current Location'}</Button><Button type="button" disabled={!selected || loading} onClick={() => find({ radius: radiusKm, nextPage: 1 })}><Search size={15} /> {loading ? 'Searching…' : 'Find medicine'}</Button>{coords && <button type="button" className="workspace-text-button" onClick={() => { setCoords(null); setLocationNote('Device location cleared. Search using city and area instead.'); }}>Clear device location</button>}</div>
      <small className="nearby-location-note">{locationNote}</small>
    </section>

    {loading && !data && <div className="workspace-loading"><LoadingSpinner label="Checking pharmacy stock…" /></div>}
    {data && <><div className="nearby-selected-heading"><div><h2>{data.medicine.name}{data.medicine.strength ? ` · ${data.medicine.strength}` : ''}</h2><p>{data.totalCount} matching pharmacy listing{data.totalCount === 1 ? '' : 's'} · quantity {quantity}{data.locationUsed ? ` · within ${data.radiusKm} km of device location` : (city || area) ? ` · ${[area, city].filter(Boolean).join(', ')}` : ''}</p></div><div className="commerce-view-tabs"><button className={view === 'list' ? 'active' : ''} onClick={() => setView('list')}>List</button><button className={view === 'map' ? 'active' : ''} disabled={!data.pharmacies.length} onClick={() => setView('map')}>Map</button></div></div>
      {view === 'map' && data.pharmacies.length > 0 && (data.pharmacies.some(hasApprovedMapCoordinates) ? <div id="nearby-medicine-map" className="commerce-map nearby-medicine-map" aria-label="Interactive map of pharmacies with the selected medicine in stock" /> : <div className="workspace-panel nearby-map-empty" role="status"><MapPin size={20} /><p>Pharmacy results were found, but none have Admin-approved map coordinates yet. Use the verified pharmacy list below.</p></div>)}
      {loading ? <div className="workspace-loading"><LoadingSpinner label="Checking pharmacy stock…" /></div> : data.pharmacies.length ? <div className="nearby-pharmacy-results">{data.pharmacies.map((pharmacy) => <article id={`nearby-pharmacy-${pharmacy.pharmacyId}`} className={`workspace-panel nearby-pharmacy-card${String(highlightedPharmacyId) === String(pharmacy.pharmacyId) ? ' is-highlighted' : ''}`} key={`${pharmacy.pharmacyId}-${pharmacy.medicineId}`} onClick={() => selectPharmacy(pharmacy)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectPharmacy(pharmacy); } }} tabIndex={0} aria-label={`${pharmacy.pharmacyName}, ${pharmacy.name}, ${pharmacy.stockQuantity} available`}><div className="nearby-pharmacy-title"><div><h3>{pharmacy.pharmacyName}</h3><span className="commerce-verified">Verified pharmacy</span></div><b>{pharmacy.distanceKm == null ? 'Distance unavailable' : `${Number(pharmacy.distanceKm).toFixed(1)} km`}</b></div><p>{pharmacy.address}, {pharmacy.city}</p><div className="nearby-medicine-line"><Pill size={16} /><div><b>{pharmacy.name}</b><small>Ingredient text: {pharmacy.genericName || 'Not provided'} · {[pharmacy.strength, pharmacy.dosageForm].filter(Boolean).join(' · ') || 'Strength/form not provided'}</small>{pharmacy.prescriptionStatus === 'REQUIRED' && <small className="commerce-prescription">Prescription required. Ask a licensed pharmacist.</small>}{pharmacy.prescriptionStatus === 'UNKNOWN' && <small className="commerce-prescription">Prescription status not confirmed.</small>}</div><b>{pharmacy.pricePkr == null ? 'Price unavailable' : `PKR ${Number(pharmacy.pricePkr).toLocaleString()}`}</b></div><div className="nearby-pharmacy-bottom"><span>{pharmacy.stockQuantity} listed in stock · updated {new Date(pharmacy.stockUpdatedAt).toLocaleString()}</span>{pharmacy.contactPhone ? <a href={`tel:${encodeURIComponent(pharmacy.contactPhone)}`} onClick={(event) => event.stopPropagation()}>{pharmacy.contactPhone}</a> : <span>Phone not provided</span>}<Link to={`/account/pharmacies/${pharmacy.pharmacyId}`} onClick={(event) => event.stopPropagation()}>Pharmacy details</Link>{hasApprovedMapCoordinates(pharmacy) && <a href={`https://www.openstreetmap.org/directions?to=${encodeURIComponent(`${pharmacy.latitude},${pharmacy.longitude}`)}`} target="_blank" rel="noopener noreferrer" onClick={(event) => event.stopPropagation()}><Navigation size={13} /> Directions</a>}</div></article>)}</div> : <section className="workspace-panel nearby-unavailable"><AlertTriangle size={22} /><div><h2>Your requested medicine is currently unavailable in nearby pharmacies.</h2><p>No verified, approved-location listing had the exact catalog name, strength, and formulation with stock for your requested quantity. This is not a recommendation to substitute.</p><div><Button type="button" variant="outline" onClick={() => find({ radius: 250, wide: true, nextPage: 1 })}>Search in a wider area</Button><Button type="button" onClick={() => navigate('/account/medicine-assistant', { state: { medicineName: selected?.name || data.medicine.name, strength: selected?.strength || data.medicine.strength || '' } })}><MessageCircle size={15} /> Explore with MediSeek AI</Button></div></div></section>}
      {!loading && data.pharmacies.length > 0 && <div className="commerce-pagination"><button disabled={page <= 1} onClick={() => find({ nextPage: page - 1 })}>Previous</button><span>Page {page} of {totalPages}</span><button disabled={page >= totalPages} onClick={() => find({ nextPage: page + 1 })}>Next</button></div>}
    </>}
  </>;
}

const emptyAssistantForm = { medicineName: '', strength: '', symptoms: '', duration: '', ageGroup: '', allergies: '', conditions: '', currentMedications: '', pregnancyBreastfeeding: '', followUp: '', consent: false };
export function CustomerMedicineAssistantPage() {
  const { user } = useAuth(); const location = useLocation();
  const [form, setForm] = useState({ ...emptyAssistantForm, medicineName: location.state?.medicineName || '', strength: location.state?.strength || '' });
  const [messages, setMessages] = useState([]); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const update = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value }));
  const send = async (event) => {
    event.preventDefault(); setError('');
    const emergency = looksLikeEmergencySymptoms(form.symptoms);
    if (!emergency && (!form.medicineName || !form.duration || !form.ageGroup || !form.allergies || !form.pregnancyBreastfeeding)) { setError('Complete the medicine, symptom duration, age group, allergy, and pregnancy/breastfeeding fields. You may answer “unsure” or “prefer not to say.”'); return; }
    if (!emergency && !form.consent) { setError('Review and accept the privacy notice before sharing these details.'); return; }
    setBusy(true);
    try {
      const result = await customerRequest(user, 'post', '/api/customer/medicine-assistant', form);
      setMessages((current) => [...current, { role: 'customer', text: form.followUp || `About ${form.medicineName || 'these symptoms'}: ${form.symptoms}` }, { role: 'assistant', ...result }]);
      setForm((current) => ({ ...current, followUp: '' }));
    } catch (e) { setError(e.response?.data?.error?.message || 'The assistant is unavailable. No alternative was generated.'); }
    finally { setBusy(false); }
  };
  return <><div className="workspace-page-heading"><div><div className="eyebrow">MEDISEEK AI · SAFETY FIRST</div><h1>Alternative medicine assistant</h1><p>This assistant does not diagnose, prescribe, or automatically replace a medicine.</p></div><Link className="workspace-heading-link" to="/account/find-medicine"><Search size={15} /> Return to medicine finder</Link></div>
    <div className="workspace-info-banner"><ShieldAlert size={17} /><p><b>Clinical verification is not connected.</b> Gemini cannot verify generic or therapeutic alternatives here. No alternative will be suggested; a licensed pharmacist or doctor must confirm any medicine change.</p></div>
    {messages.length > 0 && <section className="workspace-panel assistant-chat" aria-live="polite">{messages.map((message, index) => <article className={`assistant-message ${message.role}`} key={index}><b>{message.role === 'customer' ? 'You' : 'MediSeek assistant'}</b><p>{message.text || message.message}</p>{message.followUpQuestions?.length > 0 && <ul>{message.followUpQuestions.map((question) => <li key={question}>{question}</li>)}</ul>}{message.outcome === 'EMERGENCY' && <p className="assistant-emergency">Emergency response · seek immediate medical attention.</p>}{message.outcome === 'NO_SUITABLE_ALTERNATIVE' && <><span className="assistant-not-verified">Not verified</span><p><b>No suitable alternative could be safely verified. Please consult a licensed pharmacist or doctor.</b></p></>}{message.safetyNotes?.length > 0 && <ul>{message.safetyNotes.map((note) => <li key={note}>{note}</li>)}</ul>}{message.verificationNotice && <small>{message.verificationNotice}</small>}</article>)}</section>}
    <section className="workspace-panel"><h2 className="commerce-section-title">Share only what is needed</h2><p className="assistant-privacy-copy">The assistant may ask about symptoms, duration, age group, allergies, relevant conditions, other medicines, and pregnancy or breastfeeding when relevant. Your entries stay in this page’s memory and are not saved by MediSeek. On submit, they are sent to Google Gemini for this request.</p>{error && <p className="workspace-alert workspace-alert-error" role="alert">{error}</p>}
      <form className="workspace-form assistant-intake" onSubmit={send}><label className="workspace-field"><span>Requested medicine</span><input maxLength="120" value={form.medicineName} onChange={update('medicineName')} /></label><label className="workspace-field"><span>Strength (if known)</span><input maxLength="80" value={form.strength} onChange={update('strength')} /></label><label className="workspace-field"><span>Symptoms</span><textarea required minLength="5" maxLength="1000" value={form.symptoms} onChange={update('symptoms')} /></label><label className="workspace-field"><span>How long have symptoms been present?</span><input maxLength="160" value={form.duration} onChange={update('duration')} /></label><label className="workspace-field"><span>Age group</span><select value={form.ageGroup} onChange={update('ageGroup')}><option value="">Choose</option><option value="CHILD">Child</option><option value="TEEN">Teen</option><option value="ADULT">Adult</option><option value="OLDER_ADULT">Older adult</option><option value="UNSURE">Unsure</option></select></label><label className="workspace-field"><span>Known medicine allergies</span><input maxLength="300" value={form.allergies} onChange={update('allergies')} placeholder="List, none known, or unsure" /></label><label className="workspace-field"><span>Relevant conditions (optional)</span><textarea maxLength="500" value={form.conditions} onChange={update('conditions')} /></label><label className="workspace-field"><span>Current medicines (if interaction review is needed)</span><textarea maxLength="500" value={form.currentMedications} onChange={update('currentMedications')} /></label><label className="workspace-field"><span>Pregnancy or breastfeeding (if relevant)</span><select value={form.pregnancyBreastfeeding} onChange={update('pregnancyBreastfeeding')}><option value="">Choose</option><option value="NOT_APPLICABLE">Not applicable</option><option value="PREGNANT">Pregnant</option><option value="BREASTFEEDING">Breastfeeding</option><option value="UNSURE">Unsure</option><option value="PREFER_NOT_TO_SAY">Prefer not to say</option></select></label><p className="assistant-privacy-copy">Allergies and current medicines may be relevant to a pharmacist’s safety review. Pregnancy or breastfeeding can affect medicine-safety considerations; you may choose “prefer not to say.”</p><label className="workspace-field"><span>Follow-up answer (optional)</span><textarea maxLength="700" value={form.followUp} onChange={update('followUp')} /></label><label className="workspace-checkbox"><input type="checkbox" checked={form.consent} onChange={update('consent')} /> I understand these details will be sent to Google Gemini for this request.</label><Button type="submit" disabled={busy}>{busy ? 'Checking safely…' : <><MessageCircle size={15} /> Ask MediSeek AI</>}</Button></form>
    </section>
  </>;
}
