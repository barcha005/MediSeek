const dashboardByRole = Object.freeze({
  CUSTOMER: '/account',
  SELLER: '/seller/dashboard',
  ADMIN: '/admin',
});

export function dashboardPathForRole(role) {
  if (!Object.hasOwn(dashboardByRole, role)) throw new Error('Your MediSeek account role is not recognized.');
  return dashboardByRole[role];
}

export function registrationRoleForAccountType(accountType) {
  if (accountType === 'CUSTOMER' || accountType === 'SELLER') return accountType;
  throw new Error('This account type is not available for public registration.');
}
