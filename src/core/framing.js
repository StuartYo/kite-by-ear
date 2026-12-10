// Kite by Ear - framing by ear.
//
// SmartSpectra reports a validation code for every frame (is there one face,
// is it centred, is it lit). Most apps show that as a box on screen. Here it
// becomes sound: a short beep whose stereo position says which way to move,
// whose pitch says up or down, and whose tempo says how far off you are.
// Anything that is not about position (light, a second face, movement) is
// spoken in words instead.
//
// Pure functions only: no DOM, no audio. Works in the browser and in Node.

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KiteFraming = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Integer values from @smartspectra/node-sdk ValidationCode (stable across versions).
  const CODE_NAMES = {
    0: 'ok', 1: 'noFace', 2: 'multipleFaces', 3: 'notCentered', 4: 'sizeOutOfRange',
    5: 'tooDark', 6: 'tooBright', 7: 'chestNotVisible', 10: 'cameraTuning',
    11: 'frameRateTooLow', 12: 'motion', 13: 'tooClose', 14: 'tooFar',
    15: 'tooHigh', 16: 'tooLow', 17: 'notForward',
  };

  // What the player hears. Short, one instruction each, no jargon.
  const MESSAGES = {
    ok: 'Good. Hold that.',
    noFace: "I can't see your face. Sit facing the screen.",
    multipleFaces: 'I can see two faces. Kite by Ear only reads the person who agreed. Paused until one face is left.',
    notCentered: 'Your face is off to one side. Move to the middle of the screen.',
    sizeOutOfRange: 'Move a little closer or farther.',
    tooDark: "It's too dark. Turn on a light in front of you.",
    tooBright: 'Too much light. Turn away from the window or the lamp behind you.',
    chestNotVisible: 'Lean back a little so your shoulders are in view.',
    cameraTuning: 'The camera is adjusting. Hold still.',
    frameRateTooLow: 'The camera is sending too few frames. Turn on a light, close other apps that use the camera, or plug in an external webcam.',
    motion: 'Hold still for a moment.',
    tooClose: 'Too close. Lean back.',
    tooFar: 'Too far. Come closer.',
    tooHigh: 'Your face is near the top of the picture. Sit a little lower, or tilt the screen up.',
    tooLow: 'Your face is near the bottom of the picture. Sit up, or tilt the screen down.',
    notForward: 'Turn your face to the screen.',
  };

  // Codes the beep can describe on its own when we have landmarks.
  const POSITIONAL = new Set(['notCentered', 'sizeOutOfRange', 'tooClose', 'tooFar', 'tooHigh', 'tooLow']);
  // Codes that stop the game straight away (privacy or no signal).
  const BLOCKING = new Set(['noFace', 'multipleFaces']);

  const TARGET = { cx: 0.5, cy: 0.45, wMin: 0.2, wMax: 0.42 };

  function codeName(code) {
    if (typeof code === 'string') return code;
    return CODE_NAMES[code] || 'unknown';
  }

  function message(code) {
    return MESSAGES[codeName(code)] || 'Hold still.';
  }

  // Landmarks arrive as an array of {x, y}. They may be pixels or 0..1;
  // frameW/frameH turn pixels into fractions of the frame.
  function faceBox(points, frameW, frameH) {
    if (!Array.isArray(points) || points.length < 3) return null;
    let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
    for (const p of points) {
      if (!p || typeof p.x !== 'number' || typeof p.y !== 'number') continue;
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
    }
    if (!isFinite(minX)) return null;
    const pixels = maxX > 2 || maxY > 2;
    const W = pixels ? (frameW || 1280) : 1;
    const H = pixels ? (frameH || 720) : 1;
    return {
      cx: (minX + maxX) / 2 / W,
      cy: (minY + maxY) / 2 / H,
      w: (maxX - minX) / W,
    };
  }

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // Turn a face box into what the beep should do.
  //  pan    -1..1  the side you should move toward (camera frames are not mirrored,
  //                so a face on the left of the frame means "move to your left").
  //  semis  pitch offset in semitones: low beep = move down, high beep = move up.
  //  size   -1 too far, 0 fine, 1 too close
  //  error  0..1 overall distance from the sweet spot; drives the tempo.
  //  centred true when all three are inside the target.
  function cue(box, opts) {
    const mirror = !!(opts && opts.mirror);
    if (!box) return null;
    let dx = (box.cx - TARGET.cx) / 0.25;
    if (mirror) dx = -dx;
    const dy = (box.cy - TARGET.cy) / 0.2;
    const pan = clamp(dx, -1, 1);
    const semis = clamp(dy, -1, 1) * 7;
    let size = 0;
    let sizeErr = 0;
    if (box.w < TARGET.wMin) { size = -1; sizeErr = clamp((TARGET.wMin - box.w) / TARGET.wMin, 0, 1); }
    else if (box.w > TARGET.wMax) { size = 1; sizeErr = clamp((box.w - TARGET.wMax) / TARGET.wMax, 0, 1); }
    const error = clamp(Math.sqrt(dx * dx + dy * dy) / 1.4 + sizeErr * 0.6, 0, 1);
    const centred = Math.abs(dx) < 0.22 && Math.abs(dy) < 0.25 && size === 0;
    return { pan, semis, size, error, centred };
  }

  // Beep interval in ms: fast when close, slow when far (like a parking sensor).
  function beepInterval(error) {
    return Math.round(140 + 760 * clamp(error, 0, 1));
  }

  // Decide what to say for a validation code, given whether the beep can carry it.
  // Returns null when the beep alone is enough.
  function wordsFor(code, haveLandmarks) {
    const name = codeName(code);
    if (name === 'ok') return null;
    if (haveLandmarks && (name === 'notCentered' || name === 'tooHigh' || name === 'tooLow')) return null;
    return message(name);
  }

  return { CODE_NAMES, MESSAGES, POSITIONAL, BLOCKING, TARGET, codeName, message, faceBox, cue, beepInterval, wordsFor };
});
