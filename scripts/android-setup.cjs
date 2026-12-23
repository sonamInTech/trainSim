// Run once after `npx cap add android`: landscape, full screen (immersive), screen kept on while playing.
const fs = require('fs'), path = require('path');
const A = path.join(__dirname, '..', 'android', 'app', 'src', 'main');
const man = path.join(A, 'AndroidManifest.xml');
if (!fs.existsSync(man)) { console.error('android/ not found - run `npx cap add android` first'); process.exit(1); }
let m = fs.readFileSync(man, 'utf8');
if (!m.includes('screenOrientation')) m = m.replace(/<activity\b/, '<activity android:screenOrientation="sensorLandscape"');
fs.writeFileSync(man, m);
const act = path.join(A, 'java', 'com', 'sonam', 'indianrailways', 'MainActivity.java');
fs.mkdirSync(path.dirname(act), { recursive: true });
fs.writeFileSync(act, `package com.sonam.indianrailways;

import android.os.Bundle;
import android.view.WindowManager;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    hideBars();
  }

  @Override
  public void onWindowFocusChanged(boolean hasFocus) {
    super.onWindowFocusChanged(hasFocus);
    if (hasFocus) hideBars();
  }

  private void hideBars() {
    WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
    WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
    c.hide(WindowInsetsCompat.Type.systemBars());
    c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
  }
}
`);
console.log('Android project configured: landscape, immersive full screen, keep screen on.');
