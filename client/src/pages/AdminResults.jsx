import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../lib/api';
import AdminNav from '../components/AdminNav';

export default function AdminResults() {
  const [results, setResults] = useState([]);
  const [batches, setBatches] = useState([]);
  const [batch, setBatch] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  function load(batchValue = batch) {
    setLoading(true);
    const params = batchValue ? { batch: batchValue } : {};
    api.get('/admin/results', { params }).then(({ data }) => { setResults(data); setLoading(false); });
    api.get('/admin/batches').then(({ data }) => setBatches(data));
  }
  useEffect(load, []);

  function onBatchChange(e) {
    const v = e.target.value;
    setBatch(v);
    load(v);
  }

  const q = query.trim().toLowerCase();
  const filtered = results.filter(r => !q || r.roll_number.toLowerCase().includes(q) || r.name.toLowerCase().includes(q));

  return (
    <div className="min-h-screen w-full">
      <AdminNav active="results" />

      <div className="max-w-6xl mx-auto px-6 py-9">
        <div className="flex items-start justify-between flex-wrap gap-4 mb-5.5">
          <div>
            <h1 className="text-[19px] font-bold text-gray-900 mb-1">Results</h1>
            <p className="text-gray-500 text-[13.5px]">Every student's latest result. Click a name to see their full test history.</p>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap mb-6">
          <select value={batch} onChange={onBatchChange} className="border border-gray-300 rounded-lg px-3.5 py-2.5 text-sm">
            <option value="">All batches</option>
            {batches.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by roll number or name…"
            className="max-w-[320px] flex-1 border border-gray-300 rounded-lg px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500" />
        </div>

        <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
          <table className="w-full text-[13px]">
            <thead><tr className="bg-gray-50 text-gray-500 text-left">
              <Th>Roll</Th><Th>Name</Th><Th>Course</Th><Th>Batch</Th><Th>Latest Test</Th><Th>Latest Score</Th><Th>Status</Th><Th>Submitted</Th><Th>Total Tests</Th>
            </tr></thead>
            <tbody>
              {!loading && filtered.map(r => (
                <tr key={r.id} className="border-t border-gray-100 hover:bg-gray-50">
                  <td className="px-5 py-3 font-semibold text-gray-900">{r.roll_number}</td>
                  <td className="px-5 py-3">
                    <Link to={`/admin/results/${r.id}`} className="text-indigo-600 font-semibold hover:underline">{r.name}</Link>
                  </td>
                  <td className="px-5 py-3 text-gray-700">{r.domain}</td>
                  <td className="px-5 py-3 text-gray-400">{r.batch || '—'}</td>
                  {r.latest ? (
                    <>
                      <td className="px-5 py-3 text-gray-700">{r.latest.subject}</td>
                      <td className="px-5 py-3 font-semibold text-gray-900">{r.latest.percentage}%</td>
                      <td className="px-5 py-3"><span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${r.latest.status === 'PASS' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>{r.latest.status}</span></td>
                      <td className="px-5 py-3 text-gray-400">{new Date(r.latest.submitted_at).toLocaleString()}</td>
                    </>
                  ) : (
                    <td className="px-5 py-3 text-gray-300" colSpan={4}>No tests taken yet</td>
                  )}
                  <td className="px-5 py-3 text-gray-700">{r.totalAttempts}</td>
                </tr>
              ))}
              {!loading && filtered.length === 0 && <tr><td className="px-5 py-6 text-gray-400 text-sm" colSpan={9}>No students found.</td></tr>}
              {loading && <tr><td className="px-5 py-6 text-gray-400 text-sm" colSpan={9}>Loading…</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Th({ children }) { return <th className="px-5 py-2.5 font-semibold">{children}</th>; }
