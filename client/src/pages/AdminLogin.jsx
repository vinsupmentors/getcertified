import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import api, { setToken, setAdminRole } from '../lib/api';

export default function AdminLogin() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/admin-login', { username, password });
      setToken('admin', data.token);
      setAdminRole(data.admin.role);
      navigate(data.admin.role === 'super_admin' ? '/admin' : '/admin/questions');
    } catch (err) {
      setError(err.response?.data?.error || 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-gray-900 p-6">
      <form onSubmit={onSubmit} className="w-full max-w-sm bg-white rounded-2xl p-8">
        <div className="flex items-center gap-2 mb-6">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none"><rect x="5" y="11" width="14" height="10" rx="2" stroke="#111827" strokeWidth="1.8"/><path d="M8 11V7a4 4 0 118 0v4" stroke="#111827" strokeWidth="1.8"/></svg>
          <span className="font-bold text-lg text-gray-900">GetCertified Admin</span>
        </div>
        {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-3 py-2 mb-4">{error}</div>}
        <label className="block text-sm font-semibold text-gray-700 mb-1.5">Username</label>
        <input value={username} onChange={e => setUsername(e.target.value)} type="text"
          className="w-full px-3.5 py-3 border border-gray-300 rounded-lg text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
        <label className="block text-sm font-semibold text-gray-700 mb-1.5">Password</label>
        <input value={password} onChange={e => setPassword(e.target.value)} type="password"
          className="w-full px-3.5 py-3 border border-gray-300 rounded-lg text-sm mb-6 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
        <button disabled={loading} className="w-full bg-gray-900 hover:bg-black disabled:opacity-60 text-white py-3 rounded-lg font-semibold text-sm">
          {loading ? 'Signing in…' : 'Login to Admin Panel'}
        </button>
        <Link to="/login" className="block text-center text-xs text-gray-400 mt-5">← Back to student login</Link>
      </form>
    </div>
  );
}
