// Builds the APK with the Gradle wrapper inside android/ (debug by default; `release` needs signing, see README).
const { spawnSync } = require('child_process'), path = require('path'), fs = require('fs');
const mode = process.argv[2] === 'release' ? 'assembleRelease' : 'assembleDebug';
const dir = path.join(__dirname, '..', 'android');
if (!fs.existsSync(dir)) { console.error('android/ not found - run `npm run android:init` first'); process.exit(1); }
const cmd = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
const r = spawnSync(cmd, [mode], { cwd: dir, stdio: 'inherit', shell: process.platform === 'win32' });
if (r.status !== 0) process.exit(r.status || 1);
const out = path.join(dir, 'app', 'build', 'outputs', 'apk', mode === 'assembleDebug' ? 'debug' : 'release');
console.log('\nAPK written to: ' + out);
