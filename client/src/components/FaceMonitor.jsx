import { useEffect, useRef, useState } from 'react';
import * as faceapi from 'face-api.js';
import * as cocoSsd from '@tensorflow-models/coco-ssd';
import '@tensorflow/tfjs';
import { IconWarning, IconPhoneOff, IconMic } from './Icon';

// Model weights are self-hosted under client/public/models (served at
// /models by both the dev server and the production build) rather than
// fetched from a third party's GitHub Pages site at runtime — proctoring no
// longer depends on an external site staying up.
const MODEL_URL = '/models';
const CHECK_INTERVAL_MS = 2000;
const MISSING_FACE_GRACE_CHECKS = 3; // ~6 seconds
const PHONE_CONFIDENCE = 0.55;
const PHONE_CLASSES = new Set(['cell phone', 'remote']); // coco-ssd sometimes labels phones as "remote"

// Audio/noise monitoring: sampled much faster than the face/phone checks so a
// sustained burst of talking or background noise is caught quickly, but it
// requires several consecutive loud samples (not a single spike) before
// flagging anything, to avoid false positives from a cough, a chair creak, or
// a single loud word.
const AUDIO_SAMPLE_MS = 300;
const AUDIO_LOUD_RMS_THRESHOLD = 0.09;
const AUDIO_LOUD_STREAK_TO_FLAG = 4; // ~1.2s of continuous loud audio
const AUDIO_VIOLATION_COOLDOWN_MS = 6000;

// Black/frozen-feed detection: a camera stream can connect successfully (the
// browser shows permission as granted, readyState reports data available)
// while still never delivering a usable picture — the camera is already
// held exclusively by another app/tab, a privacy shutter is closed, or the
// room is pitch dark. Without this check that case fails completely
// silently: readyState<2 would never even be true (the stream IS "ready",
// it's just producing near-black frames), so face-detection quietly runs
// against an all-black image, never finds a face, and depending on timing
// may just sit there with no violation and no visible explanation. Sample
// average frame brightness on every check; a sustained run of near-zero
// brightness means the student can't actually be seen and is worth
// surfacing distinctly from a plain "no face" case.
const BLACK_FRAME_BRIGHTNESS_THRESHOLD = 10; // 0-255 scale, averaged
const BLACK_FRAME_CHECKS_TO_FLAG = 3; // ~6 seconds of sustained black

export default function FaceMonitor({ onViolation, active }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const missingCountRef = useRef(0);
  const blackFrameCountRef = useRef(0);
  const blackFrameFlaggedRef = useRef(false);
  const objectModelRef = useRef(null);
  const audioContextRef = useRef(null);
  const analyserRef = useRef(null);
  const audioLoudStreakRef = useRef(0);
  const lastVoiceViolationRef = useRef(0);
  const [status, setStatus] = useState('loading'); // loading | active | error
  const [faceCount, setFaceCount] = useState(0);
  const [phoneDetected, setPhoneDetected] = useState(false);
  const [voiceDetected, setVoiceDetected] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [cameraBlack, setCameraBlack] = useState(false);

  const alert = faceCount !== 1 || phoneDetected || voiceDetected || cameraBlack;

  useEffect(() => {
    let cancelled = false;
    let intervalId;

    async function start() {
      try {
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
          cocoSsd.load({ base: 'lite_mobilenet_v2' }).then(model => { objectModelRef.current = model; }),
        ]);
        const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240 }, audio: true });
        if (cancelled) { stream.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        stream.getVideoTracks()[0].addEventListener('ended', () => {
          onViolation('camera_interrupted', 'Webcam track ended unexpectedly.');
        });

        if (stream.getAudioTracks().length > 0) {
          try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            const audioCtx = new AudioCtx();
            const source = audioCtx.createMediaStreamSource(stream);
            const analyser = audioCtx.createAnalyser();
            analyser.fftSize = 512;
            source.connect(analyser);
            audioContextRef.current = audioCtx;
            analyserRef.current = analyser;
          } catch (e) {
            console.warn('Audio monitoring unavailable', e);
          }
        }
        setStatus('active');

        intervalId = setInterval(async () => {
          if (!videoRef.current || videoRef.current.readyState < 2) return;

          // Black/frozen-feed check: downsample the current frame onto a
          // tiny offscreen canvas and read back average brightness. Cheap
          // (canvas is only 16x12px) and catches a stream that's technically
          // "ready" but isn't actually showing the student anything.
          try {
            const video = videoRef.current;
            if (!canvasRef.current) canvasRef.current = document.createElement('canvas');
            const canvas = canvasRef.current;
            canvas.width = 16;
            canvas.height = 12;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(video, 0, 0, 16, 12);
            const { data } = ctx.getImageData(0, 0, 16, 12);
            let sum = 0;
            for (let i = 0; i < data.length; i += 4) {
              sum += (data[i] + data[i + 1] + data[i + 2]) / 3;
            }
            const avgBrightness = sum / (data.length / 4);
            if (avgBrightness < BLACK_FRAME_BRIGHTNESS_THRESHOLD) {
              blackFrameCountRef.current += 1;
              if (blackFrameCountRef.current >= BLACK_FRAME_CHECKS_TO_FLAG && !blackFrameFlaggedRef.current) {
                blackFrameFlaggedRef.current = true;
                setCameraBlack(true);
                onViolation('camera_black_feed', 'Camera feed appears black — it may be covered, in use by another app, or the room is too dark.');
              }
            } else {
              blackFrameCountRef.current = 0;
              if (blackFrameFlaggedRef.current) {
                blackFrameFlaggedRef.current = false;
                setCameraBlack(false);
              }
            }
          } catch (e) {
            console.warn('Brightness check error', e);
          }

          try {
            const detections = await faceapi.detectAllFaces(
              videoRef.current,
              new faceapi.TinyFaceDetectorOptions()
            );
            setFaceCount(detections.length);
            if (detections.length === 0) {
              missingCountRef.current += 1;
              if (missingCountRef.current >= MISSING_FACE_GRACE_CHECKS) {
                onViolation('face_missing', 'No face detected for several seconds.');
                missingCountRef.current = 0;
              }
            } else if (detections.length > 1) {
              onViolation('multiple_people', `${detections.length} faces detected in frame.`);
            } else {
              missingCountRef.current = 0;
            }
          } catch (e) {
            console.warn('Face detection error', e);
          }

          if (objectModelRef.current) {
            try {
              const predictions = await objectModelRef.current.detect(videoRef.current);
              const phone = predictions.find(p => PHONE_CLASSES.has(p.class) && p.score >= PHONE_CONFIDENCE);
              if (phone) {
                setPhoneDetected(true);
                onViolation('phone_detected', `A mobile phone was detected in frame (${Math.round(phone.score * 100)}% confidence).`);
              } else {
                setPhoneDetected(false);
              }
            } catch (e) {
              console.warn('Object detection error', e);
            }
          }
        }, CHECK_INTERVAL_MS);

        audioIntervalId = setInterval(() => {
          const analyser = analyserRef.current;
          if (!analyser) return;
          const data = new Uint8Array(analyser.fftSize);
          analyser.getByteTimeDomainData(data);
          let sumSquares = 0;
          for (let i = 0; i < data.length; i++) {
            const normalized = (data[i] - 128) / 128;
            sumSquares += normalized * normalized;
          }
          const rms = Math.sqrt(sumSquares / data.length);
          setAudioLevel(rms);

          if (rms >= AUDIO_LOUD_RMS_THRESHOLD) {
            audioLoudStreakRef.current += 1;
          } else {
            audioLoudStreakRef.current = 0;
          }

          const now = Date.now();
          if (audioLoudStreakRef.current >= AUDIO_LOUD_STREAK_TO_FLAG && now - lastVoiceViolationRef.current > AUDIO_VIOLATION_COOLDOWN_MS) {
            lastVoiceViolationRef.current = now;
            audioLoudStreakRef.current = 0;
            setVoiceDetected(true);
            onViolation('voice_detected', 'Sustained talking or background noise was detected.');
            setTimeout(() => setVoiceDetected(false), 3000);
          }
        }, AUDIO_SAMPLE_MS);
      } catch (e) {
        setStatus('error');
        onViolation('camera_denied', 'Camera access was denied or unavailable.');
      }
    }

    let audioIntervalId;
    if (active) start();
    return () => {
      cancelled = true;
      if (intervalId) clearInterval(intervalId);
      if (audioIntervalId) clearInterval(audioIntervalId);
      if (streamRef.current) streamRef.current.getTracks().forEach(t => t.stop());
      if (audioContextRef.current) audioContextRef.current.close().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  useEffect(() => {
    function handleVisibility() {
      if (document.hidden) onViolation('tab_switched', 'Student switched away from the test tab.');
    }
    function handlePageHide() {
      onViolation('page_closed', 'Test tab was closed or refreshed.');
    }
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [onViolation]);

  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-3.5">
      <div className="mb-2.5 flex items-center gap-2 flex-wrap">
        {status === 'active' && !alert && (
          <span className="inline-flex items-center gap-1.5 bg-green-100 text-green-700 text-[11px] font-bold px-2.5 py-1 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-green-600" /> AI PROCTOR ACTIVE
          </span>
        )}
        {status === 'active' && alert && (
          <span className="inline-flex items-center gap-1.5 bg-red-100 text-red-700 text-[11px] font-bold px-2.5 py-1 rounded-full animate-pulse">
            <span className="w-1.5 h-1.5 rounded-full bg-red-600" /> <IconWarning className="w-3 h-3" /> WARNING
          </span>
        )}
        {status === 'loading' && (
          <span className="inline-flex items-center gap-1.5 bg-gray-100 text-gray-500 text-[11px] font-bold px-2.5 py-1 rounded-full">Loading proctor…</span>
        )}
        {status === 'error' && (
          <span className="inline-flex items-center gap-1.5 bg-red-100 text-red-700 text-[11px] font-bold px-2.5 py-1 rounded-full">CAMERA ERROR</span>
        )}
      </div>

      <div className="relative w-full aspect-[4/3] rounded-lg bg-gray-800 overflow-hidden">
        <video ref={videoRef} muted playsInline className="w-full h-full object-cover scale-x-[-1]" />
        <div className={`absolute inset-2.5 border-2 rounded-lg pointer-events-none transition-colors ${alert ? 'border-red-500' : 'border-green-600'}`} />
        <span className={`absolute bottom-2 left-2 text-[10.5px] font-bold px-1.5 py-0.5 rounded ${alert ? 'bg-red-600/90 text-white' : 'bg-black/55 text-green-400'}`}>
          {faceCount} FACE{faceCount === 1 ? '' : 'S'} DETECTED
        </span>
        {phoneDetected && (
          <span className="absolute top-2 right-2 bg-red-600 text-white text-[10.5px] font-bold px-1.5 py-0.5 rounded animate-pulse flex items-center gap-1">
            <IconPhoneOff className="w-3 h-3" /> PHONE DETECTED
          </span>
        )}
        {voiceDetected && (
          <span className="absolute top-2 left-2 bg-red-600 text-white text-[10.5px] font-bold px-1.5 py-0.5 rounded animate-pulse flex items-center gap-1">
            <IconMic className="w-3 h-3" /> VOICE DETECTED
          </span>
        )}
        {cameraBlack && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/70 px-4 text-center">
            <p className="text-white text-[11px] font-semibold leading-snug">
              Camera feed looks black. Make sure no other app/tab is using your webcam,
              nothing is covering the lens, and the room has enough light.
            </p>
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5 mt-2.5">
        <span className="text-[10px] text-gray-400 flex-shrink-0">MIC</span>
        <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
          <div className={`h-full rounded-full transition-all ${voiceDetected ? 'bg-red-500' : 'bg-green-500'}`}
            style={{ width: `${Math.min(100, Math.round(audioLevel * 100 * 4))}%` }} />
        </div>
      </div>

      <div className="flex justify-between mt-2 text-[11px]">
        <span className={faceCount === 1 ? 'text-gray-500' : 'text-red-600 font-bold'}>
          Face: {faceCount === 1 ? 'OK' : faceCount === 0 ? 'missing' : 'multiple'}
        </span>
        <span className={`flex items-center gap-1 ${phoneDetected ? 'text-red-600 font-bold' : 'text-gray-500'}`}>
          Phone: {phoneDetected ? <>detected <IconWarning className="w-2.5 h-2.5" /></> : 'none'}
        </span>
        <span className={`flex items-center gap-1 ${voiceDetected ? 'text-red-600 font-bold' : 'text-gray-500'}`}>
          Audio: {voiceDetected ? <>noise <IconWarning className="w-2.5 h-2.5" /></> : 'quiet'}
        </span>
      </div>
    </div>
  );
}
