import { useEffect, useRef, useState } from 'react';
import api, { getToken } from '../lib/api';
import AdminNav from '../components/AdminNav';
import { IconDownload, IconChart } from '../components/Icon';

const DIFFICULTY_STYLES = {
  easy: 'bg-green-100 text-green-700',
  medium: 'bg-amber-100 text-amber-800',
  hard: 'bg-red-100 text-red-700',
};

export default function AdminQuestions() {
  const [domains, setDomains] = useState([]);
  const [domainId, setDomainId] = useState(null);
  const [subjectId, setSubjectId] = useState(null);
  const [sets, setSets] = useState([]);
  const [selectedSetNo, setSelectedSetNo] = useState(null);
  const [preview, setPreview] = useState(null);
  const [uploadMsg, setUploadMsg] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [poolMode, setPoolMode] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState(null);
  const [addingDomain, setAddingDomain] = useState(false);
  const [newDomainName, setNewDomainName] = useState('');
  const [addingSubject, setAddingSubject] = useState(false);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [structureErr, setStructureErr] = useState('');
  const fileRef = useRef(null);

  useEffect(() => {
    api.get('/admin/domains').then(({ data }) => {
      setDomains(data);
      const first = data[0];
      setDomainId(first?.id ?? null);
      setSubjectId(first?.subjects?.[0]?.id ?? null);
    });
  }, []);

  function loadSets(sid) {
    if (!sid) return;
    api.get(`/admin/subjects/${sid}/sets`).then(({ data }) => {
      setSets(data);
      setSelectedSetNo(null);
      setPreview(null);
    });
  }
  useEffect(() => { loadSets(subjectId); }, [subjectId]);

  const domain = domains.find(d => d.id === domainId);
  const subject = domain?.subjects.find(s => s.id === subjectId);
  const uploadedCount = sets.filter(s => s.status !== 'empty').length;

  async function openSet(setNo) {
    const set = sets.find(s => s.set_no === setNo);
    setSelectedSetNo(setNo);
    setEditingId(null);
    if (!set || set.status === 'empty') { setPreview(null); return; }
    const { data } = await api.get(`/admin/sets/${set.id}`);
    setPreview(data);
  }

  async function doUpload(file) {
    if (!file || !subjectId) return;
    if (poolMode && !confirm('Pool mode auto-distributes these rows across all 20 sets by difficulty, replacing the content of any set it writes to. Continue?')) return;
    setUploadMsg('Uploading…');
    const form = new FormData();
    form.append('file', file);
    form.append('mode', poolMode ? 'pool' : 'fixed');
    try {
      const { data } = await api.post(`/admin/subjects/${subjectId}/upload`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
      setUploadMsg(`Parsed ${data.totalQuestions} rows across ${data.setsAffected.length} set(s)${data.errors.length ? ` — ${data.errors.length} row(s) skipped` : ''}.`);
      loadSets(subjectId);
    } catch (e) {
      setUploadMsg(e.response?.data?.error || 'Upload failed.');
    }
  }

  async function publishSet(setNo) {
    const set = sets.find(s => s.set_no === setNo);
    if (!set) return;
    await api.post(`/admin/sets/${set.id}/publish`);
    loadSets(subjectId);
  }
  async function discardSet(setNo) {
    const set = sets.find(s => s.set_no === setNo);
    if (!set) return;
    if (!confirm(`Clear Set ${setNo}? This removes its questions.`)) return;
    await api.delete(`/admin/sets/${set.id}`);
    loadSets(subjectId);
  }

  function downloadTemplate() {
    const token = getToken('admin');
    fetch(`${api.defaults.baseURL}/admin/template`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.blob()).then(blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'question-bank-template.xlsx'; a.click();
        URL.revokeObjectURL(url);
      });
  }

  function startEdit(q) {
    setEditingId(q.id);
    setEditDraft({
      question: q.question, optionA: q.option_a, optionB: q.option_b,
      optionC: q.option_c, optionD: q.option_d, correctOption: q.correct_option,
      explanation: q.explanation || '', difficulty: q.difficulty || 'medium',
    });
  }

  async function saveEdit(id) {
    const { data } = await api.patch(`/admin/questions/${id}`, editDraft);
    setPreview(p => ({ ...p, questions: p.questions.map(q => q.id === id ? data.question : q) }));
    setEditingId(null);
  }

  function reloadDomains(selectDomainId, selectSubjectId) {
    api.get('/admin/domains').then(({ data }) => {
      setDomains(data);
      const d = selectDomainId ? data.find(x => x.id === selectDomainId) : data[0];
      setDomainId(d?.id ?? null);
      setSubjectId(selectSubjectId ?? d?.subjects?.[0]?.id ?? null);
    });
  }

  async function createDomain() {
    if (!newDomainName.trim()) return;
    setStructureErr('');
    try {
      const { data } = await api.post('/admin/domains', { name: newDomainName.trim() });
      setNewDomainName('');
      setAddingDomain(false);
      reloadDomains(data.id, null);
    } catch (e) {
      setStructureErr(e.response?.data?.error || 'Could not create domain');
    }
  }

  async function createSubject() {
    if (!newSubjectName.trim() || !domainId) return;
    setStructureErr('');
    try {
      const { data } = await api.post('/admin/subjects', { domainId, name: newSubjectName.trim() });
      setNewSubjectName('');
      setAddingSubject(false);
      reloadDomains(domainId, data.id);
    } catch (e) {
      setStructureErr(e.response?.data?.error || 'Could not create module');
    }
  }

  return (
    <div className="min-h-screen w-full">
      <AdminNav active="questions" />

      <div className="max-w-6xl mx-auto px-6 py-8">
        <div className="flex items-start justify-between flex-wrap gap-4 mb-5.5">
          <div>
            <h1 className="text-[19px] font-bold text-gray-900 mb-1">Question Bank</h1>
            <p className="text-gray-500 text-[13.5px]">Upload one Excel file per subject. Students are assigned a published set at random.</p>
          </div>
          <div className="flex gap-2.5">
            <button onClick={downloadTemplate} className="flex items-center gap-1.5 border border-gray-300 text-gray-700 font-semibold text-[13px] px-4 py-2.5 rounded-lg"><IconDownload className="w-4 h-4" /> Download Template</button>
          </div>
        </div>

        <div className="flex gap-5 flex-wrap mb-6.5">
          <div className="flex-1 min-w-[220px] bg-white border border-gray-200 rounded-2xl p-5">
            <div className="text-[11.5px] text-gray-400 font-bold tracking-wide mb-2.5">DOMAIN &amp; SUBJECT</div>

            <div className="flex gap-1.5 mb-2.5">
              <select value={domainId ?? ''} onChange={e => { const id = Number(e.target.value); setDomainId(id); const d = domains.find(x => x.id === id); setSubjectId(d?.subjects?.[0]?.id ?? null); }}
                className="flex-1 border border-gray-300 rounded-lg px-3 py-2.5 text-sm">
                {domains.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <button onClick={() => { setAddingDomain(v => !v); setStructureErr(''); }}
                title="Add a new domain" className="border border-gray-300 text-gray-600 font-bold text-sm px-3 rounded-lg">+</button>
            </div>
            {addingDomain && (
              <div className="flex gap-1.5 mb-2.5">
                <input autoFocus value={newDomainName} onChange={e => setNewDomainName(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && createDomain()}
                  placeholder="New domain name" className="flex-1 border border-indigo-300 rounded-lg px-2.5 py-1.5 text-[12.5px]" />
                <button onClick={createDomain} className="bg-indigo-600 text-white font-semibold text-xs px-3 rounded-lg">Add</button>
              </div>
            )}

            <div className="flex gap-1.5 mb-1">
              <select value={subjectId ?? ''} onChange={e => setSubjectId(Number(e.target.value))}
                className="flex-1 border border-gray-300 rounded-lg px-3 py-2.5 text-sm">
                {domain?.subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                {domain && domain.subjects.length === 0 && <option value="">No modules yet</option>}
              </select>
              <button onClick={() => { setAddingSubject(v => !v); setStructureErr(''); }}
                title="Add a new module to this domain" className="border border-gray-300 text-gray-600 font-bold text-sm px-3 rounded-lg">+</button>
            </div>
            {addingSubject && (
              <div className="flex gap-1.5 mb-2.5">
                <input autoFocus value={newSubjectName} onChange={e => setNewSubjectName(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && createSubject()}
                  placeholder="New module name" className="flex-1 border border-indigo-300 rounded-lg px-2.5 py-1.5 text-[12.5px]" />
                <button onClick={createSubject} className="bg-indigo-600 text-white font-semibold text-xs px-3 rounded-lg">Add</button>
              </div>
            )}
            {structureErr && <div className="text-red-600 text-[11.5px] font-semibold mb-2.5">{structureErr}</div>}

            <div className="flex flex-col gap-2 text-[12.5px] mt-3">
              <div className="flex justify-between"><span className="text-gray-500">Sets uploaded</span><span className="font-bold text-gray-900">{uploadedCount} / 20</span></div>
            </div>
          </div>

          <div className="flex-[2] min-w-[360px] flex flex-col gap-2.5">
            <div
              onDragOver={e => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={e => { e.preventDefault(); setDragOver(false); doUpload(e.dataTransfer.files?.[0]); }}
              onClick={() => fileRef.current?.click()}
              className={`bg-white border-[1.5px] border-dashed rounded-2xl p-6.5 flex items-center gap-5 cursor-pointer ${dragOver ? 'border-indigo-500 bg-indigo-50' : 'border-indigo-200'}`}>
              <div className="w-13 h-13 rounded-xl bg-indigo-50 flex items-center justify-center flex-shrink-0"><IconChart className="w-6 h-6 text-indigo-600" /></div>
              <div className="flex-1">
                <div className="font-bold text-gray-900 text-sm mb-0.5">Drag &amp; drop an .xlsx file, or click to browse</div>
                <div className="text-gray-400 text-xs">
                  {poolMode
                    ? 'Pool mode: Question · Option A–D · Correct Answer · Explanation · Difficulty (Set No ignored).'
                    : 'Fixed mode: Set No · Question · Option A–D · Correct Answer · Explanation · Difficulty.'}
                </div>
                {uploadMsg && <div className="text-indigo-700 text-xs font-semibold mt-1.5">{uploadMsg}</div>}
              </div>
              <input ref={fileRef} type="file" accept=".xlsx" className="hidden" onChange={e => doUpload(e.target.files?.[0])} />
              <span className="bg-gray-900 text-white font-semibold text-xs px-4 py-2.5 rounded-lg whitespace-nowrap">Choose File</span>
            </div>
            <label className="flex items-center gap-2 bg-white border border-gray-200 rounded-xl px-4 py-2.5 text-[12.5px] text-gray-700 cursor-pointer w-fit">
              <input type="checkbox" checked={poolMode} onChange={e => setPoolMode(e.target.checked)} className="accent-indigo-600" />
              <b>Auto-distribute into 20 sets</b> by difficulty (pool mode)
            </label>
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-2xl p-5.5 mb-6.5">
          <div className="flex items-center justify-between mb-4">
            <span className="font-bold text-sm text-gray-900">Question Sets · {subject?.name}</span>
            <div className="flex gap-3.5 text-[11.5px] text-gray-500">
              <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm bg-green-600" /> Published</span>
              <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm bg-amber-500" /> Draft</span>
              <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm bg-gray-200 border border-gray-300" /> Empty</span>
            </div>
          </div>
          <div className="grid grid-cols-10 gap-2.5">
            {sets.map(s => {
              const isSelected = selectedSetNo === s.set_no;
              const cls = s.status === 'published' ? 'bg-green-50 border border-green-200 text-green-700' :
                s.status === 'draft' ? 'bg-amber-50 border border-amber-200 text-amber-700' :
                'bg-gray-50 border border-dashed border-gray-300 text-gray-400';
              return (
                <button key={s.set_no} onClick={() => openSet(s.set_no)}
                  className={`aspect-square rounded-lg flex flex-col items-center justify-center ${cls} ${isSelected ? 'ring-2 ring-indigo-500' : ''}`}>
                  <span className="text-[13px] font-bold">{String(s.set_no).padStart(2, '0')}</span>
                  <span className="text-[9px] opacity-75">{s.status === 'empty' ? 'Empty' : `${s.question_count} Qs`}</span>
                </button>
              );
            })}
          </div>
        </div>

        {selectedSetNo && (
          <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
              <span className="font-bold text-sm text-gray-900">
                Set {String(selectedSetNo).padStart(2, '0')}
                {preview && <span className="text-gray-400 font-normal"> · {preview.set.status}</span>}
              </span>
              {preview && (
                <div className="flex gap-2">
                  <button onClick={() => discardSet(selectedSetNo)} className="border border-gray-300 text-gray-700 font-semibold text-xs px-3.5 py-1.5 rounded-lg">Discard</button>
                  {preview.set.status === 'draft' && <button onClick={() => publishSet(selectedSetNo)} className="bg-green-600 text-white font-bold text-xs px-4 py-1.5 rounded-lg">Publish Set</button>}
                </div>
              )}
            </div>
            {!preview && <div className="px-5 py-6 text-gray-400 text-sm">This set is empty — upload an Excel file with this Set No to fill it.</div>}
            {preview && (
              <table className="w-full text-[12.5px]">
                <thead><tr className="bg-gray-50 text-gray-500 text-left">
                  <th className="px-5 py-2.5 font-semibold w-10">#</th><th className="px-2.5 py-2.5 font-semibold">Question</th>
                  <th className="px-2.5 py-2.5 font-semibold">Options (A–D)</th><th className="px-2.5 py-2.5 font-semibold">Correct</th>
                  <th className="px-2.5 py-2.5 font-semibold">Difficulty</th><th className="px-2.5 py-2.5 font-semibold w-16"></th>
                </tr></thead>
                <tbody>
                  {preview.questions.map(q => editingId === q.id ? (
                    <tr key={q.id} className="border-t border-gray-100 bg-indigo-50/40">
                      <td className="px-5 py-2.5 text-gray-400 align-top">{q.idx}</td>
                      <td className="px-2.5 py-2.5 align-top" colSpan={5}>
                        <div className="flex flex-col gap-2">
                          <textarea value={editDraft.question} onChange={e => setEditDraft(d => ({ ...d, question: e.target.value }))}
                            className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 text-[12.5px]" rows={2} />
                          <div className="grid grid-cols-2 gap-2">
                            {['optionA', 'optionB', 'optionC', 'optionD'].map((key, i) => (
                              <input key={key} value={editDraft[key]} onChange={e => setEditDraft(d => ({ ...d, [key]: e.target.value }))}
                                placeholder={`Option ${String.fromCharCode(65 + i)}`}
                                className="border border-gray-300 rounded-lg px-2.5 py-1.5 text-[12.5px]" />
                            ))}
                          </div>
                          <div className="flex gap-2 flex-wrap items-center">
                            <select value={editDraft.correctOption} onChange={e => setEditDraft(d => ({ ...d, correctOption: e.target.value }))}
                              className="border border-gray-300 rounded-lg px-2.5 py-1.5 text-[12.5px]">
                              {['A', 'B', 'C', 'D'].map(o => <option key={o} value={o}>Correct: {o}</option>)}
                            </select>
                            <select value={editDraft.difficulty} onChange={e => setEditDraft(d => ({ ...d, difficulty: e.target.value }))}
                              className="border border-gray-300 rounded-lg px-2.5 py-1.5 text-[12.5px]">
                              {['easy', 'medium', 'hard'].map(d => <option key={d} value={d}>{d}</option>)}
                            </select>
                            <input value={editDraft.explanation} onChange={e => setEditDraft(d => ({ ...d, explanation: e.target.value }))}
                              placeholder="Explanation" className="flex-1 min-w-[160px] border border-gray-300 rounded-lg px-2.5 py-1.5 text-[12.5px]" />
                          </div>
                          <div className="flex gap-2">
                            <button onClick={() => saveEdit(q.id)} className="bg-indigo-600 text-white font-semibold text-xs px-4 py-1.5 rounded-lg">Save</button>
                            <button onClick={() => setEditingId(null)} className="border border-gray-300 text-gray-600 font-semibold text-xs px-4 py-1.5 rounded-lg">Cancel</button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    <tr key={q.id} className="border-t border-gray-100">
                      <td className="px-5 py-2.5 text-gray-400">{q.idx}</td>
                      <td className="px-2.5 py-2.5 text-gray-900">{q.question}</td>
                      <td className="px-2.5 py-2.5 text-gray-500">{q.option_a} · {q.option_b} · {q.option_c} · {q.option_d}</td>
                      <td className="px-2.5 py-2.5"><span className="bg-green-100 text-green-700 text-[11px] font-bold px-2 py-0.5 rounded-full">{q[`option_${q.correct_option.toLowerCase()}`]}</span></td>
                      <td className="px-2.5 py-2.5"><span className={`text-[11px] font-bold px-2 py-0.5 rounded-full uppercase ${DIFFICULTY_STYLES[q.difficulty] || DIFFICULTY_STYLES.medium}`}>{q.difficulty}</span></td>
                      <td className="px-2.5 py-2.5"><button onClick={() => startEdit(q)} className="text-indigo-600 font-semibold text-xs">Edit</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
