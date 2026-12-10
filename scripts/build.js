// Bundle the live SmartSpectra adapter for the Electron window.
// Demo mode does not need this step.
'use strict';

const path = require('path');
const ROOT = path.join(__dirname, '..');

async function main() {
  let esbuild;
  try { esbuild = require('esbuild'); } catch (_) {
    console.warn('[build] esbuild is not installed; live mode unavailable, `npm run demo` still works');
    return;
  }
  try {
    await esbuild.build({
      entryPoints: [path.join(ROOT, 'src', 'live', 'live.js')],
      bundle: true,
      outfile: path.join(ROOT, 'build', 'live.bundle.js'),
      platform: 'browser',
      format: 'iife',
      logLevel: 'warning',
    });
    console.log('[build] build/live.bundle.js written');
  } catch (e) {
    console.warn('[build] could not bundle the SmartSpectra adapter (is @smartspectra/node-sdk installed?). `npm run demo` still works.');
    process.exitCode = 1;
  }
}

main();
