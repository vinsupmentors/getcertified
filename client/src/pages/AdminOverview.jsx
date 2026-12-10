import { useEffect, useState } from 'react';
import api, { getToken } from '../lib/api';
import AdminNav from '../components/AdminNav';
import { PassRateTrendChart, SubjectDifficultyBars } from '../components/Charts';

export default function AdminOverview() {
  const [overview, setOverview] = useState(null);
  const [scores, setScores] = useState([]);
  const [violations, setViolations] = useState([]);
  const [riskScores, setRiskScores] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [batches, setBatches] = useState([]);
  const [batch, setBatch] = useState('');
  const [query, setQuery] = useState('');

  function load(batchValue = batch) {
    const params = batchValue ? { batch: batchValue } : {};
    api.get('/admin/overview', { params }).then(({ data }) => setOverview(data));
    api.get('/admin/scores', { params }).then(({ data }) => setScores(data));
    api.get('/admin/violations', { params }).then(({ data }) => setViolations(data));
    api.get('/admin/risk-scores', { params }).then(({ data }) => setRiskScores(data));
    api.get('/admin/analytics').then(({ data }) => setAnalytics(data));
    api.get('/admin/batches').then(({ data }) => setBatches(data));
  }
  useEffect(load, []);

  function onBatchChange(e) {
    const v = e.target.value;
    setBatch(v);
    load(v);
  }

  async function clearHistory() {
    if (!confirm('This permanently deletes all submitted scores and violation logs. Continue?')) return;
    await api.delete('/admin/history');
    load();
  }

  function downloadExport(kind) {
    const token = getToken('admin');
    fetch(`${api.defaults.baseURL}/admin/export/${kind}.xlsx`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.blob()).then(blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = `${kind}-export.xlsx`; a.click();
        URL.revokeObjectURL(url);
      });
  }

  function downloadRecording(attemptId) {
    const token = getToken('admin');
    fetch(`${api.defaults.baseURL}/admin/attempts/${attemptId}/recording`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => {
        if (!r.ok) throw new Error('No recording');
        return r.blob();
      })
      .then(blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = `attempt-${attemptId}-recording.webm`; a.click();
        URL.revokeObjectURL(url);
      })
      .catch(() => alert('No screen recording was captured for this attempt.'));
  }

  const [pairingModal, setPairingModal] = useState(null); // { attemptId, status, snapshots: [{filename, url}] }
  async function openPairing(attemptId) {
    const { data } = await api.get(`/admin/attempts/${attemptId}/pairing`);
    const token = getToken('admin');
    const snapshots = await Promise.all(data.snapshots.map(async filename => {
      const res = await fetch(`${api.defaults.baseURL}/admin/attempts/${attemptId}/pairing/${filename}`, { headers: { Authorization: `Bearer ${token}` } });
      const blob = await res.blob();
      return { filename, url: URL.createObjectURL(blob) };
    }));
    setPairingModal({ attemptId, status: data.status, snapshots });
  }
  function closePairing() {
    pairingModal?.snapshots.forEach(s => URL.revokeObjectURL(s.url));
    setPairingModal(null);
  }

  const q = query.trim().toLowerCase();
  const filteredScores = scores.filter(s => !q || s.roll_number.includes(q) || s.name.toLowerCase().includes(q));
  const filteredViolations = violations.filter(v => !q || v.roll_number.includes(q) || v.name.toLowerCase().includes(q));

  const RISK_STYLES = {
    high: 'bg-red-100 text-red-700',
    medium: 'bg-amber-100 text-amber-800',
    low: 'bg-gray-100 text-gray-600',
  };

  return (
    <div className="min-h-screen w-full">
      <AdminNav active="overview" />

      <div className="max-w-6xl mx-auto px-6 py-9">
        <div className="flex items-center justify-between flex-wrap gap-3 mb-5">
          <select value={batch} onChange={onBatchChange} className="border border-gray-300 rounded-lg px-3.5 py-2.5 text-sm">
            <option value="">All batches</option>
            {batches.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
          <div className="flex gap-2">
            <button onClick={() => downloadExport('scores')} className="border border-gray-300 text-gray-700 font-semibold text-xs px-3.5 py-2 rounded-lg">⬇ Export Scores</button>
            <button onClick={() => downloadExport('violations')} className="border border-gray-300 text-gray-700 font-semibold text-xs px-3.5 py-2 rounded-lg">⬇ Export Violations</button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4.5 mb-7">
          <Kpi label="Total Students" value={overview?.totalStudents ?? '—'} />
          <Kpi label="Average Score" value={overview ? `${overview.averageScore}%` : '—'} />
          <Kpi label="Pass Rate" value={overview ? `${overview.passRate}%` : '—'} good />
          <Kpi label="Violations Today" value={overview?.violationsToday ?? '—'} bad />
        </div>

        {overview?.riskSummary && (
          <div className="flex gap-3 mb-7 flex-wrap">
            <RiskChip label="High risk" count={overview.riskSummary.high} cls="bg-red-50 border-red-200 text-red-700" />
            <RiskChip label="Medium risk" count={overview.riskSummary.medium} cls="bg-amber-50 border-amber-200 text-amber-700" />
            <RiskChip label="Low risk" count={overview.riskSummary.low} cls="bg-gray-50 border-gray-200 text-gray-600" />
            <RiskChip label="No violations" count={overview.riskSummary.none} cls="bg-green-50 border-green-200 text-green-700" />
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-7">
          <div className="bg-white border border-gray-200 rounded-2xl p-5">
            <div className="font-bold text-sm text-gray-900 mb-3">Pass Rate Trend (14 days)</div>
            {analytics ? <PassRateTrendChart data={analytics.passRateTrend} /> : <div className="text-gray-400 text-sm py-10 text-center">Loading…</div>}
          </div>
          <div className="bg-white border border-gray-200 rounded-2xl p-5">
            <div className="font-bold text-sm text-gray-900 mb-4">Per-Subject Difficulty</div>
            {analytics ? <SubjectDifficultyBars data={analytics.subjectDifficulty} /> : <div className="text-gray-400 text-sm py-10 text-center">Loading…</div>}
          </div>
        </div>

        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by roll number or name…"
          className="max-w-[360px] w-full border border-gray-300 rounded-lg px-3.5 py-2.5 text-sm mb-6 outline-none focus:ring-2 focus:ring-indigo-500" />

        {riskScores.length > 0 && (
          <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden mb-6.5">
            <div className="px-5 py-4 border-b border-gray-200 font-bold text-sm text-gray-900">Student Risk Scores</div>
            <table className="w-full text-[13px]">
              <thead><tr className="bg-gray-50 text-gray-500 text-left">
                <Th>Roll</Th><Th>Name</Th><Th>Batch</Th><Th>Violations</Th><Th>Risk Score</Th><Th>Risk</Th>
              </tr></thead>
              <tbody>
                {riskScores.map(r => (
                  <tr key={r.id} className="border-t border-gray-100">
                    <Td bold>{r.roll_number}</Td><Td>{r.name}</Td><Td muted>{r.batch || '—'}</Td>
                    <Td>{r.violationCount}</Td><Td bold>{r.riskScore}</Td>
                    <Td><span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full uppercase ${RISK_STYLES[r.riskLabel] || ''}`}>{r.riskLabel}</span></Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden mb-6.5">
          <div className="px-5 py-4 border-b border-gray-200 font-bold text-sm text-gray-900">Assessment Scores</div>
          <table className="w-full text-[13px]">
            <thead><tr className="bg-gray-50 text-gray-500 text-left">
              <Th>Roll</Th><Th>Name</Th><Th>Batch</Th><Th>Subject</Th><Th>Score</Th><Th>Status</Th><Th>Submitted</Th><Th>Recording</Th><Th>2nd Device</Th>
            </tr></thead>
            <tbody>
              {filteredScores.map(s => (
                <tr key={s.id} className="border-t border-gray-100">
                  <Td bold>{s.roll_number}</Td><Td>{s.name}</Td><Td muted>{s.batch || '—'}</Td><Td>{s.subject}</Td><Td bold>{s.percentage}%</Td>
                  <Td><span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${s.status === 'PASS' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>{s.status}</span></Td>
                  <Td muted>{new Date(s.submitted_at).toLocaleString()}</Td>
                  <Td>{s.hasRecording ? <button onClick={() => downloadRecording(s.id)} className="text-indigo-600 font-semibold text-xs">⬇ Download</button> : <span className="text-gray-300">—</span>}</Td>
                  <Td><button onClick={() => openPairing(s.id)} className="text-indigo-600 font-semibold text-xs">View</button></Td>
                </tr>
              ))}
              {filteredScores.length === 0 && <tr><td className="px-5 py-5 text-gray-400 text-sm" colSpan={9}>No submitted assessments yet.</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
            <span className="font-bold text-sm text-gray-900">Security Infractions</span>
            <button onClick={clearHistory} className="text-red-600 border border-red-200 bg-red-50 font-semibold text-xs px-3.5 py-1.5 rounded-lg">Clear History</button>
          </div>
          <table className="w-full text-[13px]">
            <thead><tr className="bg-gray-50 text-gray-500 text-left">
              <Th>Time</Th><Th>Roll</Th><Th>Name</Th><Th>Event</Th><Th>Severity</Th><Th>Description</Th>
            </tr></thead>
            <tbody>
              {filteredViolations.map(v => (
                <tr key={v.id} className="border-t border-gray-100">
                  <Td muted>{new Date(v.created_at).toLocaleTimeString()}</Td><Td bold>{v.roll_number}</Td><Td>{v.name}</Td>
                  <Td><span className="bg-amber-100 text-amber-800 text-[11px] font-bold px-2.5 py-0.5 rounded-full uppercase">{v.event_type.replaceAll('_', ' ')}</span></Td>
                  <Td>{v.severity}</Td>
                  <Td muted>{v.description}</Td>
                </tr>
              ))}
              {filteredViolations.length === 0 && <tr><td className="px-5 py-5 text-gray-400 text-sm" colSpan={6}>No security events logged.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {pairingModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-6 z-50" onClick={closePairing}>
          <div className="bg-white rounded-2xl p-6 max-w-2xl w-full max-h-[80vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <div>
                <div className="font-bold text-gray-900 text-sm">Secondary-Device Check-ins</div>
                <div className="text-gray-400 text-xs mt-0.5">
                  Status: <span className={pairingModal.status === 'connected' ? 'text-green-600 font-semibold' : 'text-gray-500'}>{pairingModal.status}</span>
                  {' · '}{pairingModal.snapshots.length} photo{pairingModal.snapshots.length === 1 ? '' : 's'}
                </div>
              </div>
              <button onClick={closePairing} className="text-gray-400 font-bold text-lg px-2">×</button>
            </div>
            {pairingModal.snapshots.length === 0 && (
              <p className="text-gray-400 text-sm py-6 text-center">No secondary-device photos — the student either skipped it or never connected a phone.</p>
            )}
            <div className="grid grid-cols-3 gap-3">
              {pairingModal.snapshots.map(s => (
                <img key={s.filename} src={s.url} alt="Secondary device check-in" className="w-full aspect-[3/4] object-cover rounded-lg border border-gray-200" />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Kpi({ label, value, good, bad }) {
  return (
    <div className={`bg-white border rounded-2xl px-5 py-4.5 ${bad ? 'border-red-200' : 'border-gray-200'}`}>
      <div className={`text-xs mb-1.5 ${bad ? 'text-red-600' : 'text-gray-400'}`}>{label}</div>
      <div className={`text-2xl font-extrabold ${good ? 'text-green-600' : bad ? 'text-red-600' : 'text-gray-900'}`}>{value}</div>
    </div>
  );
}
function RiskChip({ label, count, cls }) {
  return (
    <div className={`border rounded-xl px-4 py-2.5 ${cls}`}>
      <span className="font-extrabold text-lg mr-1.5">{count}</span>
      <span className="text-[12.5px] font-semibold">{label}</span>
    </div>
  );
}
function Th({ children }) { return <th className="px-5 py-2.5 font-semibold">{children}</th>; }
function Td({ children, bold, muted }) { return <td className={`px-5 py-3 ${bold ? 'font-semibold text-gray-900' : muted ? 'text-gray-400' : 'text-gray-700'}`}>{children}</td>; }
