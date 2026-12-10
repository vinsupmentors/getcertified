import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import api, { setToken } from '../lib/api';
import { IconCamera, IconNotes, IconLaptop, IconLock } from '../components/Icon';

export default function Login() {
  const [rollNumber, setRollNumber] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/login', { rollNumber, password });
      setToken('student', data.token);
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.error || 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen w-full flex flex-wrap">
      {/* LEFT BRAND PANEL */}
      <div className="flex-1 min-w-[360px] bg-gradient-to-br from-indigo-600 to-indigo-900 px-16 py-18 flex flex-col justify-between relative overflow-hidden min-h-[420px]">
        <div className="absolute -top-28 -right-28 w-80 h-80 rounded-full bg-white/10" />
        <div className="absolute -bottom-36 -left-20 w-72 h-72 rounded-full bg-white/5" />

        <div className="relative z-10 flex items-center gap-2.5">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none"><rect x="2" y="3" width="20" height="14" rx="2" stroke="#fff" strokeWidth="1.8"/><path d="M8 21h8M12 17v4" stroke="#fff" strokeWidth="1.8" strokeLinecap="round"/></svg>
          <span className="text-white font-bold text-xl tracking-tight">GetCertified</span>
        </div>

        <div className="relative z-10">
          <h1 className="text-white text-4xl font-extrabold leading-tight mb-4 tracking-tight">AI‑Proctored Technical Assessments</h1>
          <p className="text-indigo-100 text-base leading-relaxed max-w-md mb-8">Face‑tracked, fullscreen‑enforced exams with a live coding practical and an audit trail your admins can trust.</p>
          <ul className="flex flex-col gap-3.5 text-sm text-white">
            <li className="flex items-center gap-3"><span className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center"><IconCamera className="w-4 h-4 text-white" /></span>Live webcam &amp; AI face‑presence monitoring</li>
            <li className="flex items-center gap-3"><span className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center"><IconNotes className="w-4 h-4 text-white" /></span>Randomized MCQ sets, auto‑graded server‑side</li>
            <li className="flex items-center gap-3"><span className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center"><IconLaptop className="w-4 h-4 text-white" /></span>Live coding practicals with instant preview</li>
          </ul>
        </div>
        <p className="relative z-10 text-white/60 text-xs">© 2025 Devishree Paramanatham</p>
      </div>

      {/* RIGHT FORM PANEL */}
      <div className="flex-1 min-w-[360px] flex items-center justify-center p-8">
        <form onSubmit={onSubmit} className="w-full max-w-sm">
          <h2 className="text-2xl font-bold text-gray-900 mb-1 tracking-tight">Student Login</h2>
          <p className="text-gray-500 text-sm mb-7">Enter your roll number and password to continue</p>

          {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-3 py-2 mb-4">{error}</div>}

          <label className="block text-sm font-semibold text-gray-700 mb-1.5">Roll Number</label>
          <input value={rollNumber} onChange={e => setRollNumber(e.target.value)} type="text" placeholder="e.g. 101"
            className="w-full px-3.5 py-3 border border-gray-300 rounded-lg text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-indigo-500" />

          <label className="block text-sm font-semibold text-gray-700 mb-1.5">Password</label>
          <input value={password} onChange={e => setPassword(e.target.value)} type="password" placeholder="••••••••"
            className="w-full px-3.5 py-3 border border-gray-300 rounded-lg text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-indigo-500" />

          <div className="flex items-center gap-2 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-2.5 mb-5">
            <IconCamera className="w-4 h-4 text-indigo-700 flex-shrink-0" />
            <span className="text-xs text-indigo-800">Camera access will be required to begin your assessment.</span>
          </div>

          <button disabled={loading} type="submit"
            className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-center py-3 rounded-lg font-semibold text-sm">
            {loading ? 'Signing in…' : 'Login & Continue'}
          </button>

          <div className="flex items-center gap-2.5 my-6">
            <div className="flex-1 h-px bg-gray-200" /><span className="text-gray-400 text-xs">or</span><div className="flex-1 h-px bg-gray-200" />
          </div>

          <Link to="/admin/login" className="flex items-center justify-center gap-2 w-full border border-gray-300 text-gray-700 text-center py-3 rounded-lg font-semibold text-sm">
            <IconLock className="w-4 h-4" /> Admin Dashboard
          </Link>
        </form>
      </div>
    </div>
  );
}
