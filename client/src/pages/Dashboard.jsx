import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api, { setToken } from '../lib/api';
import { IconCheck, IconParty, IconLock } from '../components/Icon';

const STATUS_STYLES = {
  locked: { badge: 'bg-gray-100 text-gray-500', label: 'LOCKED' },
  unlocked: { badge: 'bg-blue-100 text-blue-700', label: 'IN PROGRESS' },
  passed: { badge: 'bg-green-100 text-green-700', label: 'PASSED' },
  failed: { badge: 'bg-red-100 text-red-700', label: 'FAILED' },
};

export default function Dashboard() {
  const [me, setMe] = useState(null);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    api.get('/student/me').then(({ data }) => setMe(data)).catch(() => setError('Could not load your dashboard.'));
  }, []);

  function logout() {
    setToken('student', null);
    navigate('/login');
  }

  if (error) return <div className="p-10 text-red-600">{error}</div>;
  if (!me) return <div className="p-10 text-gray-400">Loading…</div>;

  return (
    <div className="min-h-screen w-full">
      <div className="flex items-center justify-between px-10 py-4 bg-white border-b border-gray-200">
        <div className="flex items-center gap-2.5">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none"><rect x="2" y="3" width="20" height="14" rx="2" stroke="#4F46E5" strokeWidth="1.8"/><path d="M8 21h8M12 17v4" stroke="#4F46E5" strokeWidth="1.8" strokeLinecap="round"/></svg>
          <span className="font-bold text-lg text-gray-900">GetCertified</span>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-sm text-gray-500">Roll <b className="text-gray-900">{me.user.rollNumber}</b> · {me.domain.name}</span>
          <div className="w-px h-5 bg-gray-200" />
          <div className="w-8 h-8 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold text-sm">
            {me.user.name.split(' ').map(w => w[0]).slice(0, 2).join('')}
          </div>
          <span className="text-sm font-semibold text-gray-900">{me.user.name}</span>
          <button onClick={logout} className="text-xs text-gray-500 border border-gray-300 px-3 py-1.5 rounded-lg">Logout</button>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 py-10">
        {me.courseCompleted && (
          <div className="flex items-center justify-between bg-gradient-to-r from-green-50 to-emerald-50 border border-green-200 rounded-2xl px-6 py-4 mb-7">
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-green-600 flex items-center justify-center text-white"><IconCheck className="w-5 h-5" /></div>
              <div>
                <div className="font-bold text-green-800 text-sm flex items-center gap-1.5">{me.domain.name} track — all modules cleared <IconParty className="w-4 h-4 text-green-700" /></div>
                <div className="text-green-700 text-xs">Your certificate of completion is ready to download.</div>
              </div>
            </div>
            <Link to="/certificate" className="bg-green-600 text-white text-sm font-semibold px-4.5 py-2.5 rounded-lg">View Certificate</Link>
          </div>
        )}

        <h1 className="text-xl font-bold text-gray-900 mb-1">Welcome back, {me.user.name.split(' ')[0]}</h1>
        <p className="text-gray-500 text-sm mb-7">{me.domain.name} track · complete each subject's assessment, then its practical task, in order.</p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {me.subjects.map(s => {
            const st = STATUS_STYLES[s.status];
            return (
              <div key={s.id} className={`bg-white border border-gray-200 rounded-2xl p-5.5 ${s.status === 'locked' ? 'opacity-65' : ''}`}>
                <div className="flex items-center justify-between mb-3.5">
                  <div className="w-9.5 h-9.5 rounded-lg bg-indigo-50 flex items-center justify-center font-extrabold text-indigo-600 text-xs">
                    {s.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}
                  </div>
                  <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${st.badge}`}>{st.label}</span>
                </div>
                <div className="font-bold text-gray-900 text-[15.5px] mb-0.5">{s.name}</div>
                <div className="text-gray-400 text-xs mb-3.5">50 Questions</div>

                {s.status === 'passed' || s.status === 'failed' ? (
                  <>
                    <div className="h-1.5 bg-gray-100 rounded-full mb-1.5">
                      <div className={`h-full rounded-full ${s.status === 'passed' ? 'bg-green-600' : 'bg-red-600'}`} style={{ width: `${s.percentage}%` }} />
                    </div>
                    <div className="text-gray-500 text-xs mb-4">{s.percentage}% {s.status === 'failed' ? '— Retake required' : 'Score'}</div>
                  </>
                ) : <div className="h-1.5 bg-gray-100 rounded-full mb-5" />}

                {s.status === 'locked' && (
                  <div className="flex items-center justify-center gap-1.5 bg-gray-100 text-gray-400 font-semibold text-sm py-2 rounded-lg"><IconLock className="w-3.5 h-3.5" /> Locked</div>
                )}
                {s.status === 'unlocked' && (
                  <Link to={`/test/${s.id}`} className="block text-center bg-indigo-600 text-white font-semibold text-sm py-2 rounded-lg">Start Assessment</Link>
                )}
                {s.status === 'failed' && (
                  <div className="flex gap-2">
                    <Link to={`/result/${s.id}`} className="flex-1 text-center bg-gray-100 text-gray-700 font-semibold text-xs py-2 rounded-lg">View Result</Link>
                    <Link to={`/test/${s.id}`} className="flex-1 text-center bg-red-600 text-white font-semibold text-xs py-2 rounded-lg">Retake</Link>
                  </div>
                )}
                {s.status === 'passed' && (
                  <>
                    <Link to={`/result/${s.id}`} className="block text-center bg-gray-100 text-gray-700 font-semibold text-sm py-2 rounded-lg mb-2">View Result</Link>
                    {s.practicalStatus === 'unlocked' && (
                      <div className="flex items-center justify-between bg-indigo-50 rounded-lg px-3 py-2">
                        <span className="text-xs text-indigo-800 font-semibold">Practical Pending</span>
                        <Link to={`/practical/${s.id}`} className="bg-indigo-600 text-white text-[11.5px] font-semibold px-2.5 py-1 rounded-md">Start</Link>
                      </div>
                    )}
                    {s.practicalStatus === 'completed' && (
                      <div className="flex items-center justify-center bg-gray-100 text-gray-400 text-xs font-semibold px-3 py-2 rounded-lg">Practical Completed</div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
