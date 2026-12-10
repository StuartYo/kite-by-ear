// Static copy of the SIMULATED demo for any static host (no camera, no key).
//   node scripts/build-static.js   ->  dist/
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'dist');

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
fs.cpSync(path.join(ROOT, 'public'), path.join(OUT, 'assets'), { recursive: true });
fs.cpSync(path.join(ROOT, 'src', 'core'), path.join(OUT, 'core'), { recursive: true });
fs.renameSync(path.join(OUT, 'assets', 'index.html'), path.join(OUT, 'index.html'));
fs.writeFileSync(path.join(OUT, 'config.json'), JSON.stringify({ mode: 'demo' }) + '\n');
fs.writeFileSync(path.join(OUT, 'live.bundle.js'), '// demo build: the live SmartSpectra adapter is not included\n');
console.log('dist/ written (demo mode only)');
