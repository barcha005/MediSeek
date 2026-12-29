import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '',
  timeout: 10000,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

const stateChangingMethods = new Set(['post', 'put', 'patch', 'delete']);
const sessionRotatingPaths = new Set([
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/logout',
  '/api/auth/password-reset/confirm',
  '/api/auth/password/change',
]);
let csrfToken = null;
let csrfRequest = null;

export async function getCsrfToken({ refresh = false } = {}) {
  if (refresh) csrfToken = null;
  if (csrfToken) return csrfToken;
  if (!csrfRequest) {
    csrfRequest = api.get('/api/auth/csrf').then(({ data }) => {
      csrfToken = data.csrfToken;
      return csrfToken;
    }).finally(() => { csrfRequest = null; });
  }
  return csrfRequest;
}

api.interceptors.request.use(async (config) => {
  if (!stateChangingMethods.has((config.method || 'get').toLowerCase())) return config;
  const token = await getCsrfToken();
  config.headers['X-CSRF-Token'] = token;
  return config;
});

api.interceptors.response.use((response) => {
  const path = response.config.url?.split('?')[0];
  if (sessionRotatingPaths.has(path)) csrfToken = null;
  return response;
});

export default api;
