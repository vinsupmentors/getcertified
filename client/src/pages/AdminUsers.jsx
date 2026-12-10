import { useEffect, useState } from 'react';
import api from '../lib/api';
import AdminNav from '../components/AdminNav';

export default function AdminUsers() {
  const [admins, setAdmins] = useState([]);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('questions_editor');
  const [error, setError] = useState('');

  function load() {
    api.get('/admin/admins').then(({ data }) => setAdmins(data));
  }
  useEffect(load, []);

  async function createAdmin(e) {
    e.preventDefault();
    setError('');
    try {
      await api.post('/admin/admins', { username, password, role });
      setUsername(''); setPassword('');
      load();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not create admin.');
    }
  }

  async function removeAdmin(id) {
    if (!confirm('Remove this admin account?')) return;
    try {
      await api.delete(`/admin/admins/${id}`);
      load();
    } catch (err) {
      alert(err.response?.data?.error || 'Could not remove admin.');
    }
  }

  return (
    <div className="min-h-screen w-full">
      <AdminNav active="admins" />
      <div className="max-w-4xl mx-auto px-6 py-8">
        <h1 className="text-[19px] font-bold text-gray-900 mb-1">Admin Users</h1>
        <p className="text-gray-500 text-[13.5px] mb-6">
          <b className="text-gray-700">Super Admin</b> sees everything — scores, violations, students, exports.
          <b className="text-gray-700"> Questions Editor</b> can only manage the question bank.
        </p>

        <form onSubmit={createAdmin} className="bg-white border border-gray-200 rounded-2xl p-5.5 mb-6.5 flex flex-wrap gap-3 items-end">
          {error && <div className="w-full bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-3 py-2">{error}</div>}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Username</label>
            <input value={username} onChange={e => setUsername(e.target.value)} required
              className="border border-gray-300 rounded-lg px-3 py-2.5 text-sm w-48" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Password</label>
            <input value={password} onChange={e => setPassword(e.target.value)} type="password" required
              className="border border-gray-300 rounded-lg px-3 py-2.5 text-sm w-48" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Role</label>
            <select value={role} onChange={e => setRole(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-2.5 text-sm w-48">
              <option value="questions_editor">Questions Editor</option>
              <option value="super_admin">Super Admin</option>
            </select>
          </div>
          <button className="bg-indigo-600 text-white font-semibold text-sm px-5 py-2.5 rounded-lg">Add Admin</button>
        </form>

        <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
          <table className="w-full text-[13px]">
            <thead><tr className="bg-gray-50 text-gray-500 text-left">
              <th className="px-5 py-2.5 font-semibold">Username</th><th className="px-5 py-2.5 font-semibold">Role</th><th className="px-5 py-2.5 font-semibold"></th>
            </tr></thead>
            <tbody>
              {admins.map(a => (
                <tr key={a.id} className="border-t border-gray-100">
                  <td className="px-5 py-3 font-semibold text-gray-900">{a.username}</td>
                  <td className="px-5 py-3">
                    <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full uppercase ${a.role === 'super_admin' ? 'bg-indigo-100 text-indigo-700' : 'bg-gray-100 text-gray-600'}`}>
                      {a.role === 'super_admin' ? 'Super Admin' : 'Questions Editor'}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button onClick={() => removeAdmin(a.id)} className="text-red-600 text-xs font-semibold">Remove</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
