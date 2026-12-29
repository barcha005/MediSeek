import { csrfSync } from 'csrf-sync';

const csrf = csrfSync({
  ignoredMethods: ['GET', 'HEAD', 'OPTIONS'],
  errorConfig: {
    statusCode: 403,
    message: 'A valid CSRF token is required for this request.',
    code: 'CSRF_INVALID',
  },
});

export const csrfSynchronisedProtection = csrf.csrfSynchronisedProtection;
export const generateCsrfToken = csrf.generateToken;
