import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import api from '../lib/api';
import FaceMonitor from '../components/FaceMonitor';
import { IconArrowLeft, IconArrowRight, IconFlag } from '../components/Icon';

// How long a previously-connected secondary device can go quiet (missed
// snapshot check-ins) before it counts as a monitoring violation. Generous,
// since mobile networks/backgrounding can delay a single upload.
const SECONDARY_DEVICE_TIMEOUT_MS = 90000;

const HARD_VIOLATIONS = ['multiple_people', 'camera_interrupted'];
// phone_detected is intentionally a soft (strike-counted) violation, not hard —
// object detection is less reliable than face detection, so one false
// positive shouldn't auto-submit a student's test.
const SOFT_STRIKE_LIMIT = 3;

export default function Test() {
  const { subjectId } = useParams();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [answers, setAnswers] = useState({});
  const [states, setStates] = useState({}); // idx -> visited|answered|marked
  const [current, setCurrent] = useState(1);
  const [remaining, setRemaining] = useState(0);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [warning, setWarning] = useState('');
  const strikesRef = useRef(0);
  const submittingRef = useRef(false);
  const answersRef = useRef({});
  const remainingRef = useRef(0);
  const [ready, setReady] = useState(false);
  const [checklist, setChecklist] = useState({ phoneAway: false, oneScreen: false, quietRoom: false, recordingOk: false });
  const mediaRecorderRef = useRef(null);
  const recordedChunksRef = useRef([]);
  const screenStreamRef = useRef(null);
  const attemptIdRef = useRef(null);
  const [pairUrl, setPairUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [secondaryDeviceSkipped, setSecondaryDeviceSkipped] = useState(false);
  const [pairingStatus, setPairingStatus] = useState('none'); // none | pending | connected | ended
  const wasConnectedRef = useRef(false);
  const lastSnapshotAtRef = useRef(null);

  useEffect(() => { answersRef.current = answers; }, [answers]);
  useEffect(() => { remainingRef.current = remaining; }, [remaining]);

  // Browser lockdown: disable copy/cut/paste, right-click, and common
  // devtools/dev-shortcut combinations for the duration of the test page.
  useEffect(() => {
    const block = e => e.preventDefault();
    const blockKeys = e => {
      const k = e.key?.toLowerCase();
      if (e.key === 'F12') return e.preventDefault();
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c'].includes(k)) return e.preventDefault();
      if ((e.ctrlKey || e.metaKey) && ['c', 'x', 'v', 'u', 'p', 's'].includes(k)) return e.preventDefault();
    };
    document.addEventListener('contextmenu', block);
    document.addEventListener('copy', block);
    document.addEventListener('cut', block);
    document.addEventListener('paste', block);
    document.addEventListener('selectstart', block);
    document.addEventListener('keydown', blockKeys);
    return () => {
      document.removeEventListener('contextmenu', block);
      document.removeEventListener('copy', block);
      document.removeEventListener('cut', block);
      document.removeEventListener('paste', block);
      document.removeEventListener('selectstart', block);
      document.removeEventListener('keydown', blockKeys);
    };
  }, []);

  async function startScreenRecording() {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      screenStreamRef.current = stream;
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' });
      recordedChunksRef.current = [];
      recorder.ondataavailable = e => { if (e.data.size > 0) recordedChunksRef.current.push(e.data); };
      // If the student stops sharing the screen mid-test, treat it the same
      // as a camera interruption — it's a hard violation.
      stream.getVideoTracks()[0].onended = () => handleViolation('camera_interrupted', 'Screen sharing stopped');
      recorder.start(1000);
      mediaRecorderRef.current = recorder;
    } catch {
      // Recording is best-effort — if the student declines the screen-share
      // prompt, the test still proceeds without a recording.
    }
  }

  async function uploadRecording(attemptId) {
    try {
      const recorder = mediaRecorderRef.current;
      if (!recorder || !attemptId) return;
      await new Promise(resolve => {
        recorder.onstop = resolve;
        if (recorder.state !== 'inactive') recorder.stop(); else resolve();
      });
      screenStreamRef.current?.getTracks().forEach(t => t.stop());
      if (recordedChunksRef.current.length === 0) return;
      const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
      const form = new FormData();
      form.append('recording', blob, `attempt-${attemptId}.webm`);
      await api.post(`/student/attempts/${attemptId}/recording`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
    } catch {
      // Non-fatal — the assessment result itself does not depend on the recording upload succeeding.
    }
  }

  async function beginTest() {
    await startScreenRecording();
    setReady(true);
  }

  // Safety net: make sure the screen-share stream is released if the
  // student navigates away without going through the normal submit flow.
  useEffect(() => () => {
    screenStreamRef.current?.getTracks().forEach(t => t.stop());
  }, []);

  useEffect(() => {
    api.post('/student/test/start', { subjectId: Number(subjectId) })
      .then(({ data }) => {
        setData(data);
        attemptIdRef.current = data.attemptId || null;
        setAnswers(data.answers || {});
        setRemaining(data.remainingSeconds);
        const st = {};
        data.questions.forEach(q => { st[q.idx] = data.answers?.[q.idx] ? 'answered' : 'not_visited'; });
        st[1] = st[1] === 'answered' ? 'answered' : 'visited';
        setStates(st);
      })
      .catch(err => setError(err.response?.data?.error || 'Could not start this assessment.'));
  }, [subjectId]);

  // Secondary-device pairing: once we have an attempt, mint a pairing token
  // and render it as a QR code on the checklist screen for the student's
  // phone to scan. This is optional — declining it doesn't block the test.
  useEffect(() => {
    if (!attemptIdRef.current || ready) return;
    let cancelled = false;
    api.post(`/student/attempts/${attemptIdRef.current}/pairing`)
      .then(({ data }) => {
        if (cancelled) return;
        setPairUrl(data.pairUrl);
        return QRCode.toDataURL(data.pairUrl, { margin: 1, width: 180 });
      })
      .then(url => { if (url && !cancelled) setQrDataUrl(url); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [data, ready]);

  // Poll the pairing status while the test is active, and flag it as a soft
  // monitoring violation if a phone that was connected goes quiet for too
  // long — but never block/hard-fail on a secondary device that was never
  // connected in the first place (it's optional).
  useEffect(() => {
    if (!ready || !attemptIdRef.current) return;
    const id = setInterval(() => {
      api.get(`/student/attempts/${attemptIdRef.current}/pairing-status`).then(({ data }) => {
        setPairingStatus(data.status);
        if (data.status === 'connected') {
          wasConnectedRef.current = true;
          lastSnapshotAtRef.current = data.lastSnapshotAt ? new Date(data.lastSnapshotAt).getTime() : Date.now();
        } else if (wasConnectedRef.current && lastSnapshotAtRef.current) {
          if (Date.now() - lastSnapshotAtRef.current > SECONDARY_DEVICE_TIMEOUT_MS) {
            handleViolation('secondary_device_disconnected', 'The paired secondary device stopped sending check-in photos.');
            wasConnectedRef.current = false; // one flag per disconnection, not a repeat every poll
          }
        }
      }).catch(() => {});
    }, 15000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const doSubmit = useCallback(async (isAuto = false, reason = '') => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const { data: result } = await api.post('/student/test/submit', {
        subjectId: Number(subjectId),
        answers: answersRef.current,
      });
      const attemptId = attemptIdRef.current || result?.attemptId;
      await uploadRecording(attemptId);
      navigate(`/result/${subjectId}`, { state: { justSubmitted: true, isAuto, reason, result } });
    } catch (e) {
      setError(e.response?.data?.error || 'Submission failed.');
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [navigate, subjectId]);

  // Timer
  useEffect(() => {
    if (!data) return;
    const id = setInterval(() => {
      setRemaining(r => {
        if (r <= 1) {
          clearInterval(id);
          doSubmit(true, 'Time expired');
          return 0;
        }
        const next = r - 1;
        if (next % 10 === 0) {
          api.post('/student/test/save', { subjectId: Number(subjectId), answers: answersRef.current, remainingSeconds: next }).catch(() => {});
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [data, doSubmit, subjectId]);

  function selectAnswer(idx, option) {
    setAnswers(a => ({ ...a, [idx]: option }));
    setStates(s => ({ ...s, [idx]: 'answered' }));
  }

  function goTo(idx) {
    setCurrent(idx);
    setStates(s => ({ ...s, [idx]: s[idx] === 'answered' || s[idx] === 'marked' ? s[idx] : 'visited' }));
  }

  function toggleMark() {
    setStates(s => ({ ...s, [current]: s[current] === 'marked' ? (answers[current] ? 'answered' : 'visited') : 'marked' }));
  }

  const handleViolation = useCallback((eventType, description) => {
    api.post('/student/violations', { subjectId: Number(subjectId), eventType, description }).catch(() => {});
    if (HARD_VIOLATIONS.includes(eventType)) {
      setWarning(`Security violation detected (${eventType.replace('_', ' ')}). Submitting your test.`);
      doSubmit(true, eventType);
      return;
    }
    strikesRef.current += 1;
    if (strikesRef.current >= SOFT_STRIKE_LIMIT) {
      setWarning('Too many monitoring warnings. Submitting your test.');
      doSubmit(true, eventType);
    } else {
      setWarning(`Warning ${strikesRef.current}/${SOFT_STRIKE_LIMIT}: ${description}`);
      setTimeout(() => setWarning(''), 4000);
    }
  }, [doSubmit, subjectId]);

  if (error) return <div className="min-h-screen flex items-center justify-center p-10 text-center text-red-600">{error}</div>;
  if (!data) return <div className="min-h-screen flex items-center justify-center text-gray-400">Starting assessment…</div>;

  if (!ready) {
    const allChecked = Object.values(checklist).every(Boolean);
    const items = [
      { key: 'phoneAway', label: 'My phone and any other device are put away, out of arm\'s reach.' },
      { key: 'oneScreen', label: 'I am using a single display — no second monitor or mirrored screen.' },
      { key: 'quietRoom', label: 'I am alone in a quiet room, free from background conversation.' },
      { key: 'recordingOk', label: 'I understand this session records my camera, microphone, and screen for integrity review.' },
    ];
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-gray-900 p-6">
        <div className="w-full max-w-lg bg-white rounded-2xl p-8">
          <div className="text-lg font-bold text-gray-900 mb-1.5">Before you begin — {data.subject.name}</div>
          <p className="text-gray-500 text-[13.5px] mb-5">This is an AI-proctored assessment. Please confirm the following so we can keep the test fair for everyone.</p>
          <div className="flex flex-col gap-3 mb-6">
            {items.map(it => (
              <label key={it.key} className="flex items-start gap-3 text-[13.5px] text-gray-700 cursor-pointer">
                <input type="checkbox" checked={checklist[it.key]} onChange={e => setChecklist(c => ({ ...c, [it.key]: e.target.checked }))}
                  className="mt-0.5 accent-indigo-600" />
                {it.label}
              </label>
            ))}
          </div>
          <div className="border border-gray-200 rounded-xl p-4 mb-6">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-[12.5px] font-bold text-gray-700">Secondary device check (optional)</span>
              {secondaryDeviceSkipped
                ? <button onClick={() => setSecondaryDeviceSkipped(false)} className="text-indigo-600 text-[11.5px] font-semibold">Use it after all</button>
                : <button onClick={() => setSecondaryDeviceSkipped(true)} className="text-gray-400 text-[11.5px] font-semibold">Skip</button>}
            </div>
            {!secondaryDeviceSkipped && (
              qrDataUrl ? (
                <div className="flex items-center gap-4">
                  <img src={qrDataUrl} alt="Pairing QR code" className="w-[90px] h-[90px] rounded-lg border border-gray-200 flex-shrink-0" />
                  <p className="text-gray-500 text-[12px] leading-relaxed">
                    Scan with your phone's camera, then angle it to show your desk from the side. This is optional but gives the strongest integrity check.
                    {pairUrl && <span className="block text-gray-300 mt-1 break-all">{pairUrl}</span>}
                  </p>
                </div>
              ) : <p className="text-gray-400 text-[12px]">Generating pairing code…</p>
            )}
            {secondaryDeviceSkipped && <p className="text-gray-400 text-[12px]">Skipped — proceeding with the webcam/screen check only.</p>}
          </div>

          <button disabled={!allChecked} onClick={beginTest}
            className="w-full bg-gray-900 disabled:opacity-40 text-white font-bold text-sm py-3.5 rounded-xl">
            I'm Ready — Start Test
          </button>
          <p className="text-gray-400 text-[11.5px] mt-3 text-center">Your browser will ask you to share your screen — this is required to begin.</p>
        </div>
      </div>
    );
  }

  const q = data.questions.find(x => x.idx === current);
  const mm = String(Math.floor(remaining / 60)).padStart(2, '0');
  const ss = String(remaining % 60).padStart(2, '0');

  return (
    <div className="min-h-screen w-full flex flex-col">
      <div className="flex items-center justify-between px-8 py-3.5 bg-gray-900">
        <div className="flex items-center gap-3">
          <span className="text-white font-bold text-sm">{data.subject.name} Assessment</span>
          <span className="bg-gray-700 text-gray-300 text-[11.5px] px-2.5 py-0.5 rounded-full">Q {current} of {data.totalQuestions}</span>
        </div>
        {warning && <div className="bg-amber-500 text-white text-xs font-semibold px-3.5 py-1.5 rounded-full">{warning}</div>}
        <span className="text-gray-400 text-sm">Fullscreen recommended</span>
      </div>

      <div className="flex-1 flex flex-wrap">
        <div className="flex-[999_1_720px] min-w-0 p-10 bg-white">
          <div className="flex items-center gap-2.5 mb-4.5">
            <span className="bg-indigo-50 text-indigo-600 font-bold text-[13px] px-3 py-1.5 rounded-lg">Question {current}</span>
            <span className="text-gray-400 text-[13px]">Multiple choice · 1 point</span>
          </div>
          <h2 className="text-lg font-semibold text-gray-900 leading-relaxed mb-7">{q.question}</h2>

          <div className="flex flex-col gap-3 mb-9">
            {['A', 'B', 'C', 'D'].map(opt => {
              const selected = answers[current] === opt;
              return (
                <label key={opt} onClick={() => selectAnswer(current, opt)}
                  className={`flex items-center gap-3 rounded-xl px-4 py-3.5 text-[14.5px] cursor-pointer border-[1.5px] ${selected ? 'border-indigo-600 bg-indigo-50 text-gray-900' : 'border-gray-200 text-gray-700'}`}>
                  <span className={`w-[18px] h-[18px] rounded-full border-2 flex-shrink-0 ${selected ? 'border-indigo-600 bg-indigo-600' : 'border-gray-300'}`} />
                  {q.options[opt]}
                </label>
              );
            })}
          </div>

          <div className="flex items-center justify-between">
            <button onClick={() => current > 1 && goTo(current - 1)} className="flex items-center gap-1.5 bg-gray-100 text-gray-700 font-semibold text-sm px-5.5 py-2.5 rounded-lg"><IconArrowLeft className="w-4 h-4" /> Previous</button>
            <button onClick={toggleMark} className="flex items-center gap-1.5 bg-gray-100 text-amber-700 font-semibold text-sm px-5.5 py-2.5 rounded-lg"><IconFlag className="w-4 h-4" /> {states[current] === 'marked' ? 'Unmark' : 'Mark for Review'}</button>
            <button onClick={() => current < data.totalQuestions && goTo(current + 1)} className="flex items-center gap-1.5 bg-indigo-600 text-white font-semibold text-sm px-6.5 py-2.5 rounded-lg">Save &amp; Next <IconArrowRight className="w-4 h-4" /></button>
          </div>
        </div>

        <div className="flex-[1_1_320px] min-w-[280px] bg-gray-50 border-l border-gray-200 p-6 flex flex-col gap-4.5">
          <div className="bg-gray-900 rounded-xl p-4.5 text-center">
            <div className="text-gray-400 text-[11.5px] tracking-wide mb-1.5">TIME REMAINING</div>
            <div className="text-white text-3xl font-extrabold tracking-wide tabular-nums">{mm}:{ss}</div>
          </div>

          <FaceMonitor active={true} onViolation={handleViolation} />

          {!secondaryDeviceSkipped && (
            <div className="flex items-center justify-between bg-white border border-gray-200 rounded-xl px-3.5 py-2.5 text-[11.5px]">
              <span className="text-gray-500">Secondary device</span>
              <span className={`font-bold px-2 py-0.5 rounded-full ${pairingStatus === 'connected' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                {pairingStatus === 'connected' ? 'Connected' : pairingStatus === 'pending' ? 'Waiting…' : 'Not connected'}
              </span>
            </div>
          )}

          <div className="bg-white border border-gray-200 rounded-2xl p-4 flex-1">
            <div className="text-[12.5px] font-bold text-gray-700 mb-2.5">Question Palette</div>
            <div className="grid grid-cols-8 gap-1.5 mb-3.5">
              {data.questions.map(qq => {
                const s = states[qq.idx];
                const cls = s === 'answered' ? 'bg-green-600 text-white' : s === 'marked' ? 'bg-amber-500 text-white' :
                  qq.idx === current ? 'bg-indigo-600 text-white ring-2 ring-indigo-200' : 'bg-gray-100 text-gray-400';
                return (
                  <button key={qq.idx} onClick={() => goTo(qq.idx)} className={`aspect-square rounded-md text-[11px] font-bold ${cls}`}>{qq.idx}</button>
                );
              })}
            </div>
            <div className="flex flex-col gap-1.5 text-[11px] text-gray-500">
              <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-green-600" /> Answered</div>
              <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-amber-500" /> Marked for review</div>
              <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-gray-100 border border-gray-300" /> Not visited</div>
            </div>
          </div>

          <button disabled={submitting} onClick={() => doSubmit(false)} className="bg-gray-900 disabled:opacity-60 text-white font-bold text-sm py-3.5 rounded-xl">
            {submitting ? 'Submitting…' : 'Submit Test'}
          </button>
        </div>
      </div>
    </div>
  );
}
