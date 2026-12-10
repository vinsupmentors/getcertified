import { Link, useNavigate } from 'react-router-dom';
import { setToken, isSuperAdmin } from '../lib/api';

export default function AdminNav({ active }) {
  const navigate = useNavigate();
  const superAdmin = isSuperAdmin();

  function logout() {
    setToken('admin', null);
    navigate('/admin/login');
  }

  const tabs = [
    { key: 'overview', label: 'Overview', to: '/admin', visible: superAdmin },
    { key: 'results', label: 'Results', to: '/admin/results', visible: superAdmin },
    { key: 'questions', label: 'Question Bank', to: '/admin/questions', visible: true },
    { key: 'students', label: 'Students', to: '/admin/students', visible: superAdmin },
    { key: 'admins', label: 'Admin Users', to: '/admin/admins', visible: superAdmin },
  ];

  return (
    <>
      <div className="flex items-center justify-between px-10 py-4 bg-gray-900">
        <div className="flex items-center gap-2.5">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none"><rect x="5" y="11" width="14" height="10" rx="2" stroke="#fff" strokeWidth="1.8"/><path d="M8 11V7a4 4 0 118 0v4" stroke="#fff" strokeWidth="1.8"/></svg>
          <span className="font-bold text-[17px] text-white">GetCertified Admin</span>
          {!superAdmin && <span className="bg-gray-700 text-gray-300 text-[10.5px] font-bold px-2 py-0.5 rounded-full ml-1">QUESTIONS EDITOR</span>}
        </div>
        <button onClick={logout} className="text-[13px] text-gray-300 border border-gray-700 px-3.5 py-1.5 rounded-lg">Logout</button>
      </div>
      <div className="flex gap-1 px-10 bg-white border-b border-gray-200">
        {tabs.filter(t => t.visible).map(t => (
          <Link key={t.key} to={t.to}
            className={`px-1.5 py-3.5 mr-4 text-[13.5px] font-bold border-b-2 ${active === t.key ? 'text-gray-900 border-indigo-600' : 'text-gray-500 border-transparent font-semibold'}`}>
            {t.label}
          </Link>
        ))}
      </div>
    </>
  );
}
