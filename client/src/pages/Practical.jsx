import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../lib/api';
import { IconCheck } from '../components/Icon';

const DURATION = 90 * 60;
const DEFAULT_HTML = `<div class="pricing">\n  <div class="card">Basic</div>\n  <div class="card featured">Pro</div>\n  <div class="card">Team</div>\n</div>`;
const DEFAULT_CSS = `.pricing { display: flex; gap: 16px; justify-content: center; padding: 24px; }\n.card { flex: 1; max-width: 140px; background: #F9FAFB; border: 1px solid #E5E7EB; border-radius: 12px; padding: 16px; text-align: center; }\n.card.featured { background: #4F46E5; color: #fff; }`;
const DEFAULT_JS = `// optional interactivity\nconsole.log('pricing card ready');`;

export default function Practical() {
  const { subjectId } = useParams();
  const navigate = useNavigate();
  const storageKey = `gc_practical_${subjectId}`;

  const saved = useMemo(() => {
    try { return JSON.parse(localStorage.getItem(storageKey)) || {}; } catch { return {}; }
  }, [storageKey]);

  const [tab, setTab] = useState('html');
  const [html, setHtml] = useState(saved.html ?? DEFAULT_HTML);
  const [css, setCss] = useState(saved.css ?? DEFAULT_CSS);
  const [js, setJs] = useState(saved.js ?? DEFAULT_JS);
  const [remaining, setRemaining] = useState(saved.remaining ?? DURATION);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const submittedRef = useRef(false);

  const srcDoc = useMemo(() => `<!doctype html><html><head><style>${css}</style></head><body>${html}<script>${js}<\/script></body></html>`, [html, css, js]);

  useEffect(() => {
    const id = setTimeout(() => {
      localStorage.setItem(storageKey, JSON.stringify({ html, css, js, remaining }));
    }, 500);
    return () => clearTimeout(id);
  }, [html, css, js, remaining, storageKey]);

  async function submit(isAuto = false) {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);
    try {
      await api.post('/student/practical/complete', { subjectId: Number(subjectId) });
      localStorage.removeItem(storageKey);
      navigate('/dashboard');
    } catch (e) {
      setError(e.response?.data?.error || 'Could not submit the practical task.');
      submittedRef.current = false;
      setSubmitting(false);
      if (isAuto) alert('Time is up, but submission failed — please click Submit Task manually.');
    }
  }

  useEffect(() => {
    const id = setInterval(() => {
      setRemaining(r => {
        if (r <= 1) { clearInterval(id); submit(true); return 0; }
        return r - 1;
      });
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mm = String(Math.floor(remaining / 60)).padStart(2, '0');
  const ss = String(remaining % 60).padStart(2, '0');

  return (
    <div className="min-h-screen w-full flex flex-col bg-slate-900">
      <div className="flex items-center justify-between px-7 py-3.5 bg-gray-900 border-b border-gray-800">
        <span className="text-white font-bold text-[14.5px]">Practical Task · Pricing Card Challenge</span>
        <div className="bg-gray-800 text-amber-400 font-extrabold text-[15px] px-4 py-1.5 rounded-lg tabular-nums">{mm}:{ss}</div>
        <button disabled={submitting} onClick={() => submit(false)} className="bg-indigo-600 disabled:opacity-60 text-white font-bold text-[13px] px-5 py-2 rounded-lg">
          {submitting ? 'Submitting…' : 'Submit Task'}
        </button>
      </div>
      {error && <div className="bg-red-600 text-white text-sm px-7 py-2">{error}</div>}

      <div className="flex-1 flex flex-wrap">
        <div className="flex-[1_1_280px] min-w-[260px] bg-gray-900 border-r border-gray-800 p-5.5 text-gray-200">
          <div className="text-[11px] text-gray-400 tracking-wide mb-2">TASK</div>
          <h3 className="text-[15.5px] font-bold text-white mb-2.5">Build a responsive pricing card</h3>
          <p className="text-[13px] text-gray-400 leading-relaxed mb-4.5">Recreate a three-tier pricing layout using HTML and CSS (flexbox or grid). JS is optional.</p>
          <div className="text-[11px] text-gray-400 tracking-wide mb-2.5">REQUIREMENTS</div>
          <ul className="flex flex-col gap-2 text-[12.5px]">
            <li className="flex gap-2"><IconCheck className="w-3.5 h-3.5 text-green-400 flex-shrink-0 mt-0.5" /> Three cards in a responsive row</li>
            <li className="flex gap-2"><IconCheck className="w-3.5 h-3.5 text-green-400 flex-shrink-0 mt-0.5" /> Middle card visually highlighted</li>
            <li className="flex gap-2"><span className="text-amber-400">○</span> Stacks to a single column on small screens</li>
          </ul>
        </div>

        <div className="flex-[1_1_420px] min-w-[320px] flex flex-col border-r border-gray-800">
          <div className="flex bg-gray-900 border-b border-gray-800">
            {['html', 'css', 'js'].map(t => (
              <button key={t} onClick={() => setTab(t)} className={`px-4.5 py-2.5 text-[12.5px] font-bold ${tab === t ? 'text-white border-b-2 border-orange-500' : 'text-gray-500'}`}>{t.toUpperCase()}</button>
            ))}
          </div>
          <textarea
            value={tab === 'html' ? html : tab === 'css' ? css : js}
            onChange={e => (tab === 'html' ? setHtml : tab === 'css' ? setCss : setJs)(e.target.value)}
            spellCheck={false}
            className="flex-1 bg-[#0B1220] text-gray-100 font-mono text-[12.5px] leading-relaxed p-4.5 outline-none resize-none"
          />
        </div>

        <div className="flex-[1_1_360px] min-w-[300px] bg-white flex flex-col">
          <div className="px-4 py-2.5 bg-gray-100 border-b border-gray-200 text-xs text-gray-500 font-semibold">LIVE PREVIEW</div>
          <iframe title="preview" srcDoc={srcDoc} sandbox="allow-scripts" className="flex-1 w-full" />
          <div className="px-4 py-2.5 border-t border-gray-200 text-[11px] text-gray-400">Autosaved locally</div>
        </div>
      </div>
    </div>
  );
}
