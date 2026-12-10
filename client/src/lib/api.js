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

api.interceptors.response.use(
  (res) => res,
  (err) => {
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
