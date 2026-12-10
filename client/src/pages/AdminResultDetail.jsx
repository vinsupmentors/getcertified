import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import api, { getToken } from '../lib/api';
import AdminNav from '../components/AdminNav';
import { IconArrowLeft, IconCheck, IconDownload } from '../components/Icon';

const PROGRESS_STYLES = {
  passed: 'bg-green-100 text-green-700',
  failed: 'bg-red-100 text-red-700',
  unlocked: 'bg-indigo-100 text-indigo-700',
  locked: 'bg-gray-100 text-gray-500',
};

export default function AdminResultDetail() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setData(null);
    setError('');
    api.get(`/admin/results/${id}`)
      .then(({ data }) => setData(data))
      .catch(e => setError(e.response?.data?.error || 'Could not load this student.'));
  }, [id]);

  function downloadRecording(attemptId) {
    const token = getToken('admin');
    fetch(`${api.defaults.baseURL}/admin/attempts/${attemptId}/recording`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => { if (!r.ok) throw new Error('No recording'); return r.blob(); })
      .then(blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = `attempt-${attemptId}-recording.webm`; a.click();
        URL.revokeObjectURL(url);
      })
      .catch(() => alert('No screen recording was captured for this attempt.'));
  }

  return (
    <div className="min-h-screen w-full">
      <AdminNav active="results" />

      <div className="max-w-6xl mx-auto px-6 py-9">
        <Link to="/admin/results" className="flex items-center gap-1.5 text-indigo-600 text-[13px] font-semibold mb-4"><IconArrowLeft className="w-3.5 h-3.5" /> Back to Results</Link>

        {error && <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-5 py-4 text-sm">{error}</div>}
        {!data && !error && <div className="text-gray-400 text-sm py-10 text-center">Loading…</div>}

        {data && (
          <>
            <div className="bg-white border border-gray-200 rounded-2xl p-6 mb-6.5 flex items-start justify-between flex-wrap gap-4">
              <div>
                <h1 className="text-[20px] font-bold text-gray-900 mb-1">{data.student.name}</h1>
                <div className="text-gray-500 text-[13.5px] flex flex-wrap gap-x-4 gap-y-1">
                  <span>Roll: <b className="text-gray-700">{data.student.rollNumber}</b></span>
                  <span>Course: <b className="text-gray-700">{data.student.domain}</b></span>
                  {data.student.batch && <span>Batch: <b className="text-gray-700">{data.student.batch}</b></span>}
                  {data.student.email && <span>Email: <b className="text-gray-700">{data.student.email}</b></span>}
                </div>
              </div>
              <div className="flex gap-3">
                <MiniStat label="Tests taken" value={data.attempts.length} />
                <MiniStat label="Violations" value={data.totalViolations} bad={data.totalViolations > 0} />
              </div>
            </div>

            {data.progress.length > 0 && (
              <div className="bg-white border border-gray-200 rounded-2xl p-5 mb-6.5">
                <div className="font-bold text-sm text-gray-900 mb-3.5">Course Progress</div>
                <div className="flex flex-wrap gap-2.5">
                  {data.progress.map(p => (
                    <div key={p.subject_id} className="border border-gray-200 rounded-xl px-3.5 py-2.5 min-w-[150px]">
                      <div className="text-[12.5px] font-semibold text-gray-800 mb-1">{p.subject_name}</div>
                      <span className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full uppercase ${PROGRESS_STYLES[p.status] || PROGRESS_STYLES.locked}`}>{p.status}</span>
                      {p.practical_status === 'completed' && <span className="ml-1.5 text-[10.5px] font-bold text-indigo-600 inline-flex items-center gap-0.5">· Practical <IconCheck className="w-3 h-3" /></span>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="font-bold text-sm text-gray-900 mb-3.5">All Test Attempts</div>
            {data.attempts.length === 0 && (
              <div className="bg-white border border-dashed border-gray-300 rounded-2xl px-5 py-8 text-center text-gray-400 text-sm">
                No tests submitted yet.
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.attempts.map(a => (
                <div key={a.id} className="bg-white border border-gray-200 rounded-2xl p-5">
                  <div className="flex items-start justify-between mb-2.5">
                    <div>
                      <div className="font-bold text-gray-900 text-[14.5px]">{a.subject}</div>
                      <div className="text-gray-400 text-[11.5px]">Set {String(a.set_no).padStart(2, '0')} · {new Date(a.submitted_at).toLocaleString()}</div>
                    </div>
                    <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${a.status === 'PASS' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>{a.status}</span>
                  </div>
                  <div className="text-[26px] font-extrabold text-gray-900 mb-3">{a.percentage}%</div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-gray-500 mb-3">
                    <span>Violations: <b className={a.violationCount > 0 ? 'text-red-600' : 'text-gray-700'}>{a.violationCount}</b></span>
                    <span>2nd device: <b className="text-gray-700">{a.pairingStatus ? `${a.pairingStatus} (${a.pairingSnapshots})` : 'not used'}</b></span>
                  </div>
                  {a.hasRecording && (
                    <button onClick={() => downloadRecording(a.id)} className="flex items-center gap-1.5 text-indigo-600 font-semibold text-xs"><IconDownload className="w-3.5 h-3.5" /> Download screen recording</button>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function MiniStat({ label, value, bad }) {
  return (
    <div className="border border-gray-200 rounded-xl px-4 py-2.5 text-center min-w-[90px]">
      <div className={`text-xl font-extrabold ${bad ? 'text-red-600' : 'text-gray-900'}`}>{value}</div>
      <div className="text-[11px] text-gray-400">{label}</div>
    </div>
  );
}
