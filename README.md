# Kite by Ear

A breathing game you can play with your eyes closed. Your webcam reads your breathing through the Presage SmartSpectra SDK, your chest becomes the whistle of a kite, and every step from switching the camera on to hearing your score works by sound and keyboard alone.

Windows, macOS (Apple Silicon) and Linux, wherever the SmartSpectra Node SDK runs. Two keys finish a whole session: `Space`, then `Y`.

Demo video: [VIDEO_URL]

## Screenshots

These are from demo mode. **The signal in them is simulated by the program, not measured from a person.**

| Find the camera | Fly | Landed |
|---|---|---|
| ![Framing by ear](docs/screens/03-framing-1440.png) | ![Flight](docs/screens/05-flight-1440.png) | ![Result](docs/screens/06-landed-1440.png) |

| Start | Agree | Phone width |
|---|---|---|
| ![Start](docs/screens/01-intro-1440.png) | ![Consent](docs/screens/02-consent-1440.png) | ![390 px wide](docs/screens/05-flight-390.png) |

Built for the DEV x Presage SmartSpectra SDK Challenge (Round Two).

## Video demo

[VIDEO_URL] shows a real session with a real camera: the player wears a sleep mask, finds the camera by the beep, settles, flies for two minutes, and hears the result. The live breathing trace and breathing rate are on screen the whole time.

## How to run

### Prerequisites
- Node.js 20 or newer
- For live mode: a webcam that delivers 25 frames per second or more, and a SmartSpectra API key from [physiology.presagetech.com](https://physiology.presagetech.com)

### Demo mode (simulated signal, no camera, no key)
```
npm run demo
```
Open http://127.0.0.1:4860/ . The page says **SIMULATED SIGNAL** in the header. Breathing and face position come from `src/core/sim.js`. Nothing is measured. No `npm install` is needed for this mode.

`npm run build:static` writes the same demo to `dist/` for any static host.

### Live mode (real camera)
```
npm install
set SMARTSPECTRA_API_KEY=your-key      (PowerShell: $env:SMARTSPECTRA_API_KEY="your-key")
npm start
```
`npm install` pulls the SDK's native runtime for every platform, a few hundred MB. `npm start` bundles the live adapter and opens the game in Electron. The key is read from the environment variable and is never written to disk or printed.

### Tests and evaluation
```
npm test        19 tests: framing, signal, game, full keyboard session, consent wording
npm run eval    writes eval/results.json
```

## Judge's walkthrough

Demo mode, about four minutes. Turn your sound on; headphones help with the stereo beep.

1. **Start screen, press Space.** You hear the consent text read aloud (turn voice on with `V` if your browser muted it). It is also written in "The game is saying" box and announced to screen readers through an aria-live region. Each step change moves keyboard focus to the step title above that box. *Shows: the whole flow is spoken.*
2. **Press Y.** The simulated camera starts, and the game says "Simulated camera on". Listen: a short beep on one side, higher or lower, faster as the dot nears the ring. The simulated player walks toward it and a chime plays. *Shows: SmartSpectra face landmarks turned into a stereo beep instead of a box on screen.*
3. **Wait through "Settling".** SmartSpectra needs about 30 seconds of breathing before the trace means anything. The countdown is spoken at 20 and 10. *Shows: we wait for the signal instead of guessing.*
4. **Fly.** The low hum is the wind, the whistle is the chest. When they line up the wobble disappears and the kite climbs. Hold `Arrow Up` to breathe in yourself, or leave Autopilot on. Press **Second face**: the kite hovers and you hear why. *Shows: the live breathing trace as the main control, and the game refusing to score data it should not trust.*
5. **Landed.** You hear the percent of time with the wind, bells caught, and how your breathing rate changed over the flight. Press `Escape` at any time to stop and turn the camera off. *Shows: a result in words, with no health claim.*

## Why

Most webcam breathing apps are a circle on a screen that grows and shrinks. People who cannot see that circle get nothing from them. Of the 37 games and interactive pieces posted in Round One of this challenge, none could be finished without looking at the screen (our count of the Round One posts tagged #presagechallenge, December 2026). SmartSpectra already reports, for every frame, whether a face is centred, lit, alone and close enough. That is enough to guide someone by ear.

## Key features

### 1. Framing by ear
- Stereo position of the beep says which way to move; pitch says up or down; tempo says how close you are.
- Codes that are not about position (too dark, two faces, moving) are spoken in plain words.
- If the account cannot use face landmarks, the game falls back to spoken directions.

### 2. Breathing as the controller
- `breathing.upperTrace` is normalised against your own last 20 seconds, so the whistle spans your range, deep or shallow.
- The wind starts at your own breathing pace and eases slower over the first 70% of the flight.
- A bell rings at the top of each gust. You catch it if you were with the wind at that moment.

### 3. It stops when it should
- The clock runs only while the signal is good. No face, a second face, bad light or a quiet trace: the kite hovers and the game says why.
- `Escape` stops the session and the camera from any step.

### 4. Every state has words
- 33 sentences cover every phase and every SmartSpectra validation code. `R` repeats, `H` lists the keys, `V` turns the voice off for screen reader users.

## How it works

| Layer | What it uses |
|---|---|
| Signals | SmartSpectra `breathingMetrics` (upper trace, rate) and `FACE_LANDMARKS`, plus `validationStatus` codes |
| Live adapter | `src/live/live.js` in the Electron renderer, `bindSmartSpectraIpc` in main |
| Game logic | `src/core/*.js`, plain JavaScript with no DOM, tested in Node |
| Sound | Web Audio: oscillators and filtered noise, no audio files |
| Screen | One canvas for people watching; the player never needs it |

`src/core/hub.js` is the seam. The live adapter and the simulator emit the same small events (`trace`, `rate`, `landmarks`, `validation`), so the game cannot tell which one is running.

## Evaluation

`npm run eval` uses simulated players only. It is a design check; no real people were tested.

| Check | Result |
|---|---|
| Time to get into place, stereo beep (200 simulated starts) | median 4.9 s, 90th percentile 6.4 s |
| Time to get into place, SDK words only ("off to one side") | median 26 s, 90th percentile 54.9 s |
| Keys from launch to a finished flight | 2 |
| Phases or validation codes with no words | 0 |
| Simulated player who follows the wind 0.25 s late | 61% with the wind, 15 of 18 bells |

The words-only player has to guess which side "off centre" means and turn back if it was wrong; the beep tells them. Real players will differ. As of this writing Kite by Ear has not been run on a real camera: the live adapter is written against the SDK and bundles, but it is untested on a person.

## Troubleshooting

**SmartSpectra error 14 (sustained low frame rate).** The SDK needs about 25 frames per second. Many laptop cameras drop to 15 in a dim room. In an earlier Presage project of mine, a built-in laptop camera gave error 14 at both 1280x720 and 640x360. Kite by Ear has not been tested on a real camera yet, so this comes from that project, not from this one.
- Turn on a room light in front of you. Auto-exposure lowers the frame rate in the dark.
- Close other programs that use the camera (video calls, OBS).
- Plug in an external USB webcam.

The game checks the camera's reported frame rate before starting and says this in words if it is under 25.

**Error 13 (metric not authorized).** Your plan does not include face landmarks. The game keeps going with spoken framing.

**No sound.** Browsers block audio until you press a key or click. Press any key once.

## Consent and Data Handling

- **Consent.** The camera stays off until the player hears or reads the consent text and presses `Y`. The consent step works by ear. `Escape` stops at any time and turns the camera off.
- **One person.** If SmartSpectra reports a second face, the game pauses and says so. Only the person who agreed is read.
- **What is stored.** Nothing. No video, no breathing data, no scores. Closing the window clears everything.
- **Network.** Kite by Ear sends nothing anywhere itself and does not send your video. The SmartSpectra SDK contacts Presage servers to validate the API key; the live consent text says so before the camera turns on. SDK telemetry (session summaries and device readiness reports; per Presage's [Telemetry & Privacy](https://smartspectra.presagetech.com/docs/telemetry-and-privacy.md) page it carries no raw frames and no measured vitals, and requests can be linked to the account) is **off** unless the player presses `T` on the consent step.
- **AI services.** The app calls no AI service. AI coding tools were used while writing the code.
- **Not medical.** This is a game. It does not diagnose, treat or advise. The score is about timing, not health.
- **Demo mode** uses no camera at all and is labelled SIMULATED SIGNAL on screen.

## Limitations

- The stereo beep has only been tuned with simulated players. It has not been tried on a real camera or a real person yet. Directions may need flipping for a mirrored external camera.
- Talking breaks the breathing trace, so the player should stay quiet while flying. The game itself only speaks short lines during the flight.
- Voice uses the browser's built-in speech; quality depends on the system voice.

## Credits

- Presage Technologies, SmartSpectra Node SDK and its Electron quickstart pattern (`bindSmartSpectraIpc`, the SDK preload). The SDK is not included in this repository and has its own license.
- IBM Plex Sans and Plex Mono, SIL Open Font License (`public/fonts/OFL-IBM-Plex.txt`).

## License

MIT, see `LICENSE`. Copyright 2026.
