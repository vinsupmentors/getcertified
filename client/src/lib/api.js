import axios from 'axios';

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || 'http://localhost:4000/api' });

export function setToken(role, token) {
  if (token) localStorage.setItem(`gc_token_${role}`, token);
  else localStorage.removeItem(`gc_token_${role}`);
}
export function getToken(role) {
  return localStorage.getItem(`gc_token_${role}`);
}

export function setAdminRole(role) {
  if (role) localStorage.setItem('gc_admin_role', role);
  else localStorage.removeItem('gc_admin_role');
}
export function getAdminRole() {
  return localStorage.getItem('gc_admin_role');
}
export function isSuperAdmin() {
  return getAdminRole() === 'super_admin';
}

api.interceptors.request.use((config) => {
  const isAdmin = config.url?.startsWith('/admin');
  const token = getToken(isAdmin ? 'admin' : 'student');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Render's free tier spins the API down after inactivity; the instance that
// wakes it back up can take 50+ seconds, and the very first request to hit a
// cold instance commonly fails outright (connection refused/reset, or a 502/
// 503/504 from the platform's own proxy while the process is still booting)
// rather than just being slow. None of the admin/student pages' data-loading
// calls have a .catch — a single dropped GET during that window leaves a
// page's state at its initial empty value with no error shown, which looks
// exactly like "the data is gone" when it's really just a missed request.
// Retry idempotent GETs a couple of times with a short backoff before giving
// up, so a cold-start blip resolves itself instead of surfacing as empty.
const RETRY_DELAYS_MS = [1000, 3000];

function isRetryableError(err) {
  // No response at all = the request never reached the server (DNS/connection
  // failure, timeout) — exactly what a cold, still-booting instance looks like.
  if (!err.response) return true;
  return [502, 503, 504].includes(err.response.status);
}

api.interceptors.response.use(
  (res) => res,
  async (err) => {
    const config = err.config;
    if (config && config.method === 'get' && isRetryableError(err)) {
      config.__retryCount = config.__retryCount || 0;
      if (config.__retryCount < RETRY_DELAYS_MS.length) {
        const delay = RETRY_DELAYS_MS[config.__retryCount];
        config.__retryCount += 1;
        await new Promise((resolve) => setTimeout(resolve, delay));
        return api(config);
      }
    }

    const url = err.config?.url || '';
    // Login requests themselves can legitimately 401 on wrong credentials —
    // that should show an error on the login form, not bounce the user away
    // from it. Only treat a 401 as "your session expired" for requests to
    // already-authenticated endpoints.
    const isLoginRequest = url.includes('/auth/login') || url.includes('/auth/admin-login');
    if (err.response?.status === 401 && !isLoginRequest) {
      const isAdmin = url.startsWith('/admin');
      setToken(isAdmin ? 'admin' : 'student', null);
      window.location.href = isAdmin ? '/admin/login' : '/login';
    }
    return Promise.reject(err);
  }
);

export default api;
