import assert from 'node:assert/strict';
import test from 'node:test';
import { dashboardPathForRole, registrationRoleForAccountType } from './roleRouting.js';

test('the actual backend role maps to its own dashboard', () => {
  assert.equal(dashboardPathForRole('CUSTOMER'), '/account');
  assert.equal(dashboardPathForRole('SELLER'), '/seller/dashboard');
  assert.equal(dashboardPathForRole('ADMIN'), '/admin');
});

test('public registration permits only customer and seller account types', () => {
  assert.equal(registrationRoleForAccountType('CUSTOMER'), 'CUSTOMER');
  assert.equal(registrationRoleForAccountType('SELLER'), 'SELLER');
  assert.throws(() => registrationRoleForAccountType('ADMIN'));
  assert.throws(() => registrationRoleForAccountType('UNKNOWN'));
});
