export function calculateCartTotal(items) {
  return items.reduce((sum, item) => sum + Number(item.pricePkr) * Number(item.quantity), 0);
}

export function canAddToSinglePharmacyCart(items, medicine) {
  return items.length === 0 || items.every((item) => item.pharmacyId === medicine.pharmacyId);
}

export function hasApprovedMapCoordinates(pharmacy) {
  return pharmacy.locationStatus === 'APPROVED'
    && pharmacy.latitude != null && pharmacy.longitude != null
    && Number.isFinite(Number(pharmacy.latitude))
    && Number(pharmacy.latitude) >= -90 && Number(pharmacy.latitude) <= 90
    && Number.isFinite(Number(pharmacy.longitude))
    && Number(pharmacy.longitude) >= -180 && Number(pharmacy.longitude) <= 180;
}

export function getLocationErrorMessage(code) {
  if (code === 1) return 'Location permission was denied or unavailable. You can search by city or area instead.';
  if (code === 3) return 'Your location request timed out. You can search by city or area instead.';
  return 'Your location is unavailable. You can search by city or area instead.';
}

export function looksLikeEmergencySymptoms(value) {
  return /\b(can(?:not|'t) breathe|difficulty breathing|trouble breathing|severe chest pain|unconscious|loss of consciousness|face droop(?:ing)?|slurred speech|one[- ]sided weakness|severe allergic reaction|anaphylaxis|throat swelling|severe bleeding|uncontrolled bleeding)\b/i.test(String(value || ''));
}
