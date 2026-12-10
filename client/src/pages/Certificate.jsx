import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../lib/api';
import { IconArrowLeft, IconPrinter } from '../components/Icon';

export default function Certificate() {
  const [me, setMe] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/student/me').then(({ data }) => setMe(data)).catch(() => setError('Could not load your certificate.'));
  }, []);

  if (error) return <div className="min-h-screen flex items-center justify-center text-red-600 p-10">{error}</div>;
  if (!me) return <div className="min-h-screen flex items-center justify-center text-gray-400">Loading…</div>;
  if (!me.courseCompleted) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-10 text-center">
        <p className="text-gray-600">Your certificate unlocks once every subject's assessment and practical task is complete.</p>
        <Link to="/dashboard" className="flex items-center gap-1.5 text-indigo-600 font-semibold"><IconArrowLeft className="w-4 h-4" /> Back to Dashboard</Link>
      </div>
    );
  }

  const certId = `GC‑${me.user.rollNumber}‑${me.domain.slug.split('-')[0].toUpperCase()}‑${new Date().getFullYear()}`;

  return (
    <div className="min-h-screen w-full flex flex-col items-center p-11 bg-[#EEF0F6] print:bg-white print:p-0">
      <div className="w-full max-w-[980px] flex justify-end mb-4 print:hidden">
        <button onClick={() => window.print()} className="flex items-center gap-1.5 bg-gray-900 text-white font-semibold text-sm px-5 py-2.5 rounded-lg"><IconPrinter className="w-4 h-4" /> Print Certificate</button>
      </div>

      <div className="w-full max-w-[980px] bg-white rounded p-2.5 shadow-2xl print:shadow-none">
        <div className="border-2 border-indigo-600 rounded p-14 text-center relative">
          <div className="inline-flex items-center gap-2.5 mb-5">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none"><rect x="2" y="3" width="20" height="14" rx="2" stroke="#4F46E5" strokeWidth="1.8"/><path d="M8 21h8M12 17v4" stroke="#4F46E5" strokeWidth="1.8" strokeLinecap="round"/></svg>
            <span className="font-extrabold text-[17px] text-gray-900 tracking-widest">GETCERTIFIED</span>
          </div>
          <div className="text-gray-400 text-xs tracking-[3px] font-bold mb-2">CERTIFICATE OF COMPLETION</div>
          <div className="text-gray-500 text-sm mb-7">This certifies that</div>
          <div className="font-serif text-4xl font-bold text-gray-900 mb-1.5">{me.user.name}</div>
          <div className="text-gray-400 text-[13px] mb-7">Roll Number {me.user.rollNumber}</div>
          <div className="text-gray-700 text-[14.5px] leading-relaxed max-w-xl mx-auto mb-8">
            has successfully completed all technical assessments and practical evaluations of the<br />
            <b className="text-gray-900">{me.domain.name}</b> track — covering {me.subjects.map(s => s.name).join(', ')} —<br />
            administered under AI‑proctored examination conditions.
          </div>
          <div className="flex justify-center gap-4 flex-wrap mb-8">
            {me.subjects.map(s => (
              <span key={s.id} className="bg-gray-100 text-gray-700 text-xs font-semibold px-3.5 py-1.5 rounded-full">{s.name} · {s.percentage}%</span>
            ))}
          </div>
          <div className="flex justify-between items-end max-w-xl mx-auto">
            <div className="text-left">
              <div className="font-serif text-lg text-gray-900 border-b border-gray-300 pb-1 mb-1">Devishree Paramanatham</div>
              <div className="text-[11px] text-gray-400">Course Director</div>
            </div>
            <div className="w-16 h-16 rounded-full border-2 border-dashed border-amber-600 flex items-center justify-center text-amber-600 text-[10px] font-bold text-center">VERIFIED<br />SEAL</div>
            <div className="text-right">
              <div className="text-sm text-gray-900 border-b border-gray-300 pb-1 mb-1">{new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</div>
              <div className="text-[11px] text-gray-400">Certificate ID: {certId}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
