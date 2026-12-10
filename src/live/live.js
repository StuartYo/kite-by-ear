// Kite by Ear - live SmartSpectra source (Electron renderer only).
// Bundled by scripts/build.js into build/live.bundle.js.
//
// Turns SDK events into the same small events the simulator emits (see
// src/core/hub.js), so nothing downstream knows which source is running.
// The API key is fetched once from the local server with a per-launch token;
// it is never printed, logged or written to disk.

'use strict';

const {
  SmartSpectraSDK,
  breathingMetrics,
  MetricType,
  ProcessingStatus,
} = require('@smartspectra/node-sdk/renderer');
const { decodeMetrics } = require('@smartspectra/node-sdk/messages');
const Framing = require('../core/framing');

// Plain-language help for the SDK errors a player can actually fix.
const ERROR_HINTS = {
  2: 'The SmartSpectra key was refused. Check SMARTSPECTRA_API_KEY and restart the game.',
  4: 'The SmartSpectra account is out of credits.',
  5: 'No connection to the SmartSpectra service. Check the internet connection.',
  7: 'The camera is not available. Close other programs that use the camera, then try again.',
  14: 'The camera is sending too few frames per second for a reading. Turn on a room light, close other programs that use the camera, or plug in an external webcam, then try again.',
};

function hintFor(code, message) {
  return ERROR_HINTS[code] || `The camera stopped (SmartSpectra error ${code}${message ? `: ${message}` : ''}).`;
}

function createLive({ onEvent }) {
  let sdk = null;
  let stream = null;
  let frame = { w: 1280, h: 720 };
  const clock0 = performance.now();
  const now = () => (performance.now() - clock0) / 1000;
  let key = null;

  async function getKey() {
    if (key) return key;
    const token = new URLSearchParams(location.hash.slice(1)).get('t');
    const r = await fetch('/api/key', { headers: { 'x-kite-token': token || '' }, cache: 'no-store' });
    if (!r.ok) throw new Error('No SmartSpectra key. Set SMARTSPECTRA_API_KEY and start with npm start.');
    key = (await r.json()).key;
    if (!key) throw new Error('SMARTSPECTRA_API_KEY is empty.');
    return key;
  }

  // SDK timestamps are microseconds on the SDK's clock. Place each sample on our
  // clock by its distance from the newest sample in the same message.
  function traceSamples(list) {
    if (!Array.isArray(list) || !list.length) return [];
    const newest = Number(list[list.length - 1].timestamp || 0);
    const t = now();
    return list
      .filter((m) => typeof m.value === 'number')
      .map((m) => ({ t: t - (newest - Number(m.timestamp || newest)) / 1e6, v: m.value }));
  }

  function handleMetrics(buf) {
    let m;
    try { m = decodeMetrics(buf); } catch (_) { return; }
    const b = m && m.breathing;
    if (b) {
      const samples = traceSamples(b.upperTrace);
      if (samples.length) onEvent({ type: 'trace', samples });
      const rate = Array.isArray(b.rate) && b.rate[b.rate.length - 1];
      if (rate && typeof rate.value === 'number') onEvent({ type: 'rate', t: now(), value: rate.value, confidence: rate.confidence || 0 });
    }
    const lm = m && m.face && Array.isArray(m.face.landmarks) && m.face.landmarks[m.face.landmarks.length - 1];
    if (lm && Array.isArray(lm.value) && lm.value.length) {
      const box = Framing.faceBox(lm.value, frame.w, frame.h);
      if (box) onEvent({ type: 'landmarks', t: now(), box });
    }
  }

  function build(withFace, telemetry) {
    const requested = [...breathingMetrics];
    if (withFace) requested.push(MetricType.FACE_LANDMARKS);
    sdk = new SmartSpectraSDK({
      apiKey: key,
      requestedMetrics: requested,
      enableTelemetry: !!telemetry, // off unless the player turned it on at the consent step
      enableAccumulatedOutput: false,
    });
    sdk.on('processingStatus', (status) => onEvent({ type: 'status', status: status === ProcessingStatus.kRunning ? 'running' : 'other' }));
    sdk.on('validationStatus', (code) => onEvent({ type: 'validation', code }));
    sdk.on('metrics', handleMetrics);
    sdk.on('error', (code, message, retryable) => onEvent({ type: 'error', code, message, retryable: !!retryable, hint: hintFor(code, message) }));
  }

  async function openCamera() {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, min: 25 } },
      audio: false,
    });
    const s = stream.getVideoTracks()[0].getSettings();
    frame = { w: s.width || 1280, h: s.height || 720 };
    if (s.frameRate && s.frameRate < 25) {
      onEvent({ type: 'error', code: 14, retryable: true, hint: `This camera offers ${Math.round(s.frameRate)} frames per second; SmartSpectra needs 25 or more. ${ERROR_HINTS[14]}` });
    }
  }

  async function start(opts) {
    await getKey();
    await openCamera();
    // Face landmarks drive the stereo framing beep. If the account or build does
    // not allow them, fall back to breathing only and spoken framing.
    try {
      build(true, opts && opts.telemetry);
      sdk.useMediaStream(stream);
      await sdk.start();
    } catch (e) {
      await destroySdk();
      build(false, opts && opts.telemetry);
      sdk.useMediaStream(stream);
      await sdk.start();
      onEvent({ type: 'landmarksUnavailable' });
    }
  }

  async function destroySdk() {
    if (!sdk) return;
    const s = sdk; sdk = null;
    try { await s.stop(); } catch (_) { /* already stopped */ }
    try { await s.destroy(); } catch (_) { /* already gone */ }
  }

  async function stop() {
    await destroySdk();
    if (stream) { for (const t of stream.getTracks()) t.stop(); stream = null; }
    onEvent({ type: 'status', status: 'stopped' });
  }

  return { start, stop };
}

window.KiteLive = { createLive, hintFor };
