import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateCartTotal, canAddToSinglePharmacyCart, getLocationErrorMessage, hasApprovedMapCoordinates, looksLikeEmergencySymptoms } from './customerShop.js';

test('cart totals use quantity and current displayed PKR prices', () => {
  assert.equal(calculateCartTotal([{ pricePkr: '32.50', quantity: 2 }, { pricePkr: 10, quantity: 3 }]), 95);
});

test('cart accepts one pharmacy and blocks a second pharmacy', () => {
  const cart = [{ pharmacyId: 8 }];
  assert.equal(canAddToSinglePharmacyCart(cart, { pharmacyId: 8 }), true);
  assert.equal(canAddToSinglePharmacyCart(cart, { pharmacyId: 9 }), false);
});

test('map coordinate gate requires admin-approved valid coordinates', () => {
  assert.equal(hasApprovedMapCoordinates({ locationStatus: 'PENDING', latitude: 33.7, longitude: 73.0 }), false);
  assert.equal(hasApprovedMapCoordinates({ locationStatus: 'APPROVED', latitude: null, longitude: null }), false);
  assert.equal(hasApprovedMapCoordinates({ locationStatus: 'APPROVED', latitude: 33.7, longitude: 73.0 }), true);
  assert.equal(hasApprovedMapCoordinates({ locationStatus: 'APPROVED', latitude: 92, longitude: 73 }), false);
});

test('denied geolocation keeps a manual city and area search path', () => {
  assert.match(getLocationErrorMessage(1), /permission was denied/);
  assert.match(getLocationErrorMessage(3), /timed out/);
  assert.match(getLocationErrorMessage(2), /search by city or area/);
});

test('emergency symptom text is routed to urgent-care messaging', () => {
  assert.equal(looksLikeEmergencySymptoms('I cannot breathe properly'), true);
  assert.equal(looksLikeEmergencySymptoms('Severe chest pain'), true);
  assert.equal(looksLikeEmergencySymptoms('Mild headache'), false);
});
