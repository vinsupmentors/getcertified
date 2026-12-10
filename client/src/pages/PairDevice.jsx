import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import axios from 'axios';

// Public page a student's phone opens after scanning the QR code shown on
// their desktop before a test. No login — the token in the URL is itself
// the authorization to post snapshots for that one attempt. It uses the
// phone's rear camera (when available) so the shot captures the desk/side
// angle, not a selfie, and uploads a still photo every 20s — this is a
// lightweight "second camera is present and pointed somewhere" check, not
// continuous video monitoring.
const SNAPSHOT_INTERVAL_MS = 20000;

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || 'http://localhost:4000/api' });

export default function PairDevice() {
  const { token } = useParams();
  const [phase, setPhase] = useState('loading'); // loading | ready | streaming | ended | error
  const [subjectName, setSubjectName] = useState('');
  const [error, setError] = useState('');
  const [sentCount, setSentCount] = useState(0);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);

  useEffect(() => {
    api.get(`/pairing/${token}`)
      .then(({ data }) => {
        if (!data.active) { setPhase('ended'); return; }
        setSubjectName(data.subjectName);
        setPhase('ready');
      })
      .catch(() => { setError('This pairing link is invalid or has expired.'); setPhase('error'); });
  }, [token]);

  async function startStreaming() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setPhase('streaming');
    } catch {
      setError('Camera access is required for the secondary-device check.');
      setPhase('error');
    }
  }

  useEffect(() => {
    if (phase !== 'streaming') return;
    const id = setInterval(async () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2) return;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d').drawImage(video, 0, 0);
      canvas.toBlob(async (blob) => {
        if (!blob) return;
        const form = new FormData();
        form.append('photo', blob, 'snapshot.jpg');
        try {
          await api.post(`/pairing/${token}/snapshot`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
          setSentCount(c => c + 1);
        } catch (e) {
          if (e.response?.status === 410) {
            streamRef.current?.getTracks().forEach(t => t.stop());
            setPhase('ended');
          }
        }
      }, 'image/jpeg', 0.7);
    }, SNAPSHOT_INTERVAL_MS);
    return () => clearInterval(id);
  }, [phase, token]);

  useEffect(() => () => streamRef.current?.getTracks().forEach(t => t.stop()), []);

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-gray-900 p-6">
      <div className="w-full max-w-sm bg-white rounded-2xl p-7 text-center">
        <div className="flex items-center justify-center gap-2 mb-5">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><rect x="5" y="11" width="14" height="10" rx="2" stroke="#111827" strokeWidth="1.8"/><path d="M8 11V7a4 4 0 118 0v4" stroke="#111827" strokeWidth="1.8"/></svg>
          <span className="font-bold text-gray-900">GetCertified · Secondary Device</span>
        </div>

        {phase === 'loading' && <p className="text-gray-400 text-sm">Connecting…</p>}

        {phase === 'ready' && (
          <>
            <p className="text-gray-700 text-[14.5px] mb-1.5">Place this phone so it has a side view of your desk, then tap below.</p>
            <p className="text-gray-400 text-xs mb-6">For: {subjectName}</p>
            <button onClick={startStreaming} className="w-full bg-gray-900 text-white font-bold text-sm py-3.5 rounded-xl">Start Secondary Camera</button>
          </>
        )}

        {phase === 'streaming' && (
          <>
            <div className="inline-flex items-center gap-1.5 bg-green-100 text-green-700 text-[11px] font-bold px-2.5 py-1 rounded-full mb-4">
              <span className="w-1.5 h-1.5 rounded-full bg-green-600" /> CONNECTED — KEEP OPEN
            </div>
            <div className="relative w-full aspect-[3/4] rounded-lg bg-gray-800 overflow-hidden mb-3">
              <video ref={videoRef} muted playsInline className="w-full h-full object-cover" />
            </div>
            <p className="text-gray-400 text-xs">Sent {sentCount} check-in photo{sentCount === 1 ? '' : 's'}. Leave this screen on until your exam ends — do not use this phone for anything else.</p>
            <canvas ref={canvasRef} className="hidden" />
          </>
        )}

        {phase === 'ended' && <p className="text-gray-500 text-sm">This exam session has ended. You can close this page.</p>}
        {phase === 'error' && <p className="text-red-600 text-sm">{error}</p>}
      </div>
    </div>
  );
}
