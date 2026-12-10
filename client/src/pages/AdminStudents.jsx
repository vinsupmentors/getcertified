import { useEffect, useRef, useState } from 'react';
import api, { getToken } from '../lib/api';
import AdminNav from '../components/AdminNav';
import { IconDownload, IconUsers } from '../components/Icon';

const BLANK_FORM = { rollNumber: '', name: '', password: '', domainId: '', batch: '', email: '' };

export default function AdminStudents() {
  const [students, setStudents] = useState([]);
  const [domains, setDomains] = useState([]);
  const [uploadMsg, setUploadMsg] = useState('');
  const [query, setQuery] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [showSingleForm, setShowSingleForm] = useState(false);
  const [form, setForm] = useState(BLANK_FORM);
  const [formErr, setFormErr] = useState('');
  const fileRef = useRef(null);

  function load() {
    api.get('/admin/students').then(({ data }) => setStudents(data));
    api.get('/admin/domains').then(({ data }) => {
      setDomains(data);
      setForm(f => ({ ...f, domainId: f.domainId || data[0]?.id || '' }));
    });
  }
  useEffect(load, []);

  async function createSingleStudent() {
    setFormErr('');
    try {
      await api.post('/admin/students', form);
      setForm(f => ({ ...BLANK_FORM, domainId: f.domainId }));
      setShowSingleForm(false);
      load();
    } catch (e) {
      setFormErr(e.response?.data?.error || 'Could not create student');
    }
  }

  async function deleteStudent(s) {
    if (!confirm(`Delete ${s.name} (${s.roll_number})? This removes all their progress, test attempts and violations too.`)) return;
    await api.delete(`/admin/students/${s.id}`);
    load();
  }

  async function doUpload(file) {
    if (!file) return;
    setUploadMsg('Uploading…');
    const form = new FormData();
    form.append('file', file);
    try {
      const { data } = await api.post('/admin/students/upload', form, { headers: { 'Content-Type': 'multipart/form-data' } });
      setUploadMsg(`${data.created} created, ${data.updated} updated${data.errors.length ? ` — ${data.errors.length} row(s) skipped` : ''}.`);
      load();
    } catch (e) {
      setUploadMsg(e.response?.data?.error || 'Upload failed.');
    }
  }

  function downloadTemplate() {
    const token = getToken('admin');
    fetch(`${api.defaults.baseURL}/admin/students/template`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.blob()).then(blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'student-import-template.xlsx'; a.click();
        URL.revokeObjectURL(url);
      });
  }

  const q = query.trim().toLowerCase();
  const filtered = students.filter(s => !q || s.roll_number.includes(q) || s.name.toLowerCase().includes(q) || (s.batch || '').toLowerCase().includes(q));

  return (
    <div className="min-h-screen w-full">
      <AdminNav active="students" />
      <div className="max-w-6xl mx-auto px-6 py-8">
        <div className="flex items-start justify-between flex-wrap gap-4 mb-5.5">
          <div>
            <h1 className="text-[19px] font-bold text-gray-900 mb-1">Students</h1>
            <p className="text-gray-500 text-[13.5px]">Bulk-create or update student accounts via Excel instead of seeding manually.</p>
          </div>
          <div className="flex gap-2.5">
            <button onClick={() => { setShowSingleForm(v => !v); setFormErr(''); }}
              className="flex items-center gap-1.5 bg-gray-900 text-white font-semibold text-[13px] px-4 py-2.5 rounded-lg">+ Add Single Student</button>
            <button onClick={downloadTemplate} className="flex items-center gap-1.5 border border-gray-300 text-gray-700 font-semibold text-[13px] px-4 py-2.5 rounded-lg"><IconDownload className="w-4 h-4" /> Download Template</button>
          </div>
        </div>

        {showSingleForm && (
          <div className="bg-white border border-gray-200 rounded-2xl p-5.5 mb-6.5">
            <div className="font-bold text-sm text-gray-900 mb-4">Add Single Student</div>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3.5 mb-3.5">
              <Field label="Roll Number"><input value={form.rollNumber} onChange={e => setForm(f => ({ ...f, rollNumber: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" /></Field>
              <Field label="Name"><input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" /></Field>
              <Field label="Password"><input value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" /></Field>
              <Field label="Domain">
                <select value={form.domainId} onChange={e => setForm(f => ({ ...f, domainId: Number(e.target.value) }))}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm">
                  {domains.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </Field>
              <Field label="Batch (optional)"><input value={form.batch} onChange={e => setForm(f => ({ ...f, batch: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" /></Field>
              <Field label="Email (optional)"><input value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" /></Field>
            </div>
            {formErr && <div className="text-red-600 text-[12.5px] font-semibold mb-3">{formErr}</div>}
            <div className="flex gap-2">
              <button onClick={createSingleStudent} className="bg-indigo-600 text-white font-semibold text-xs px-4 py-2 rounded-lg">Create Student</button>
              <button onClick={() => { setShowSingleForm(false); setFormErr(''); }} className="border border-gray-300 text-gray-600 font-semibold text-xs px-4 py-2 rounded-lg">Cancel</button>
            </div>
          </div>
        )}

        <div
          onDragOver={e => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={e => { e.preventDefault(); setDragOver(false); doUpload(e.dataTransfer.files?.[0]); }}
          onClick={() => fileRef.current?.click()}
          className={`bg-white border-[1.5px] border-dashed rounded-2xl p-6.5 flex items-center gap-5 cursor-pointer mb-6.5 ${dragOver ? 'border-indigo-500 bg-indigo-50' : 'border-indigo-200'}`}>
          <div className="w-13 h-13 rounded-xl bg-indigo-50 flex items-center justify-center flex-shrink-0"><IconUsers className="w-6 h-6 text-indigo-600" /></div>
          <div className="flex-1">
            <div className="font-bold text-gray-900 text-sm mb-0.5">Drag &amp; drop an .xlsx file, or click to browse</div>
            <div className="text-gray-400 text-xs">Columns: Roll Number · Name · Password · Domain Slug · Batch · Email. Existing roll numbers are updated, not duplicated.</div>
            {uploadMsg && <div className="text-indigo-700 text-xs font-semibold mt-1.5">{uploadMsg}</div>}
          </div>
          <input ref={fileRef} type="file" accept=".xlsx" className="hidden" onChange={e => doUpload(e.target.files?.[0])} />
          <span className="bg-gray-900 text-white font-semibold text-xs px-4 py-2.5 rounded-lg whitespace-nowrap">Choose File</span>
        </div>

        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by roll number, name or batch…"
          className="max-w-[360px] w-full border border-gray-300 rounded-lg px-3.5 py-2.5 text-sm mb-6 outline-none focus:ring-2 focus:ring-indigo-500" />

        <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
          <table className="w-full text-[13px]">
            <thead><tr className="bg-gray-50 text-gray-500 text-left">
              <th className="px-5 py-2.5 font-semibold">Roll</th><th className="px-5 py-2.5 font-semibold">Name</th>
              <th className="px-5 py-2.5 font-semibold">Domain</th><th className="px-5 py-2.5 font-semibold">Batch</th>
              <th className="px-5 py-2.5 font-semibold">Email</th><th className="px-5 py-2.5 font-semibold">Added</th>
              <th className="px-5 py-2.5 font-semibold w-16"></th>
            </tr></thead>
            <tbody>
              {filtered.map(s => (
                <tr key={s.id} className="border-t border-gray-100">
                  <td className="px-5 py-3 font-semibold text-gray-900">{s.roll_number}</td>
                  <td className="px-5 py-3 text-gray-700">{s.name}</td>
                  <td className="px-5 py-3 text-gray-700">{s.domain}</td>
                  <td className="px-5 py-3 text-gray-400">{s.batch || '—'}</td>
                  <td className="px-5 py-3 text-gray-400">{s.email || '—'}</td>
                  <td className="px-5 py-3 text-gray-400">{new Date(s.created_at).toLocaleDateString()}</td>
                  <td className="px-5 py-3"><button onClick={() => deleteStudent(s)} className="text-red-600 font-semibold text-xs">Delete</button></td>
                </tr>
              ))}
              {filtered.length === 0 && <tr><td className="px-5 py-5 text-gray-400 text-sm" colSpan={7}>No students yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <div className="text-[11.5px] text-gray-500 font-semibold mb-1">{label}</div>
      {children}
    </label>
  );
}
