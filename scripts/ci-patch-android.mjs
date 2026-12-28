import fs from 'node:fs';
import path from 'node:path';

const androidRoot = path.resolve('src-tauri', 'gen', 'android');

// 1. Ensure USB OTG MIDI & audio settings permissions in AndroidManifest.xml
const manifestPath = path.join(androidRoot, 'app', 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');
  if (!manifest.includes('android.hardware.usb.host')) {
    const perms = [
      '    <uses-feature android:name="android.hardware.usb.host" android:required="false" />',
      '    <uses-feature android:name="android.software.midi" android:required="false" />',
      '    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
    ].join('\n');
    manifest = manifest.replace('<application', `${perms}\n    <application`);
    fs.writeFileSync(manifestPath, manifest, 'utf8');
    console.log('Patched AndroidManifest.xml with USB OTG Host, MIDI, and audio permissions.');
  }
}

// 2. Inject Robolectric Maven Central mirror cleanly INSIDE existing android { } block
const appGradlePath = path.join(androidRoot, 'app', 'build.gradle.kts');
if (fs.existsSync(appGradlePath)) {
  let gradle = fs.readFileSync(appGradlePath, 'utf8');
  if (!gradle.includes('robolectric.dependency.repo.url')) {
    const snippet = `\n    testOptions {\n        unitTests.all {\n            it.systemProperty("robolectric.dependency.repo.url", "https://maven-central.storage-download.googleapis.com/maven2")\n        }\n    }\n`;
    const match = gradle.match(/android\s*\{/);
    if (match && typeof match.index === 'number') {
      const insertAt = match.index + match[0].length;
      gradle = gradle.slice(0, insertAt) + snippet + gradle.slice(insertAt);
      fs.writeFileSync(appGradlePath, gradle, 'utf8');
      console.log('Injected Robolectric repo mirror inside existing android { } block.');
    }
  }
}

// 3. Detect exact Gradle version from gradle-wrapper.properties
const wrapperPropsPath = path.join(androidRoot, 'gradle', 'wrapper', 'gradle-wrapper.properties');
let gradleVersion = '8.9';
if (fs.existsSync(wrapperPropsPath)) {
  const props = fs.readFileSync(wrapperPropsPath, 'utf8');
  const m = props.match(/gradle-([0-9]+\.[0-9]+(?:\.[0-9]+)?)/);
  if (m) gradleVersion = m[1];
}
if (process.env.GITHUB_OUTPUT) {
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `gradle_version=${gradleVersion}\n`);
}
console.log(`Detected Gradle version: ${gradleVersion}`);
