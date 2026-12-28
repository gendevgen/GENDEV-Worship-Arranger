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

// 2. Patch app/build.gradle.kts:
//    - Inject Robolectric Maven Central mirror cleanly INSIDE existing android { } block
//    - Detect compileSdk / ndkVersion requested by generated Tauri 2 template
const appGradlePath = path.join(androidRoot, 'app', 'build.gradle.kts');
let detectedCompileSdk = '';
let detectedBuildTools = '';
if (fs.existsSync(appGradlePath)) {
  let gradle = fs.readFileSync(appGradlePath, 'utf8');

  const sdkMatch = gradle.match(/compileSdk\s*=\s*(\d+)/) || gradle.match(/compileSdkVersion\((\d+)\)/);
  if (sdkMatch) detectedCompileSdk = sdkMatch[1];

  const btMatch = gradle.match(/buildToolsVersion\s*=\s*"([^"]+)"/);
  if (btMatch) detectedBuildTools = btMatch[1];

  // Ensure Robolectric mirror is inside the existing top-level `android { ... }` block (never duplicate android {})
  if (!gradle.includes('robolectric.dependency.repo.url')) {
    const snippet = `\n    testOptions {\n        unitTests.all {\n            it.systemProperty("robolectric.dependency.repo.url", "https://maven-central.storage-download.googleapis.com/maven2")\n        }\n    }\n`;
    const match = gradle.match(/^android\s*\{/m) || gradle.match(/android\s*\{/);
    if (match && typeof match.index === 'number') {
      const insertAt = match.index + match[0].length;
      gradle = gradle.slice(0, insertAt) + snippet + gradle.slice(insertAt);
      fs.writeFileSync(appGradlePath, gradle, 'utf8');
      console.log('Injected Robolectric repo mirror inside existing android { } block.');
    }
  }

  console.log(`Detected app/build.gradle.kts -> compileSdk=${detectedCompileSdk || 'default'}, buildTools=${detectedBuildTools || 'default'}`);
}

// 3. Detect exact Gradle version from gradle-wrapper.properties
const wrapperPropsPath = path.join(androidRoot, 'gradle', 'wrapper', 'gradle-wrapper.properties');
let gradleVersion = '8.9';
if (fs.existsSync(wrapperPropsPath)) {
  const props = fs.readFileSync(wrapperPropsPath, 'utf8');
  const m = props.match(/gradle-([0-9]+\.[0-9]+(?:\.[0-9]+)?)/);
  if (m) gradleVersion = m[1];
}

// 4. Write clean properties outputs for GitHub Actions
if (process.env.GITHUB_OUTPUT) {
  fs.appendFileSync(
    process.env.GITHUB_OUTPUT,
    [
      `gradle_version=${gradleVersion}`,
      `compile_sdk=${detectedCompileSdk}`,
      `build_tools=${detectedBuildTools}`,
    ].join('\n') + '\n'
  );
}
console.log(`Detected Gradle version: ${gradleVersion}`);

// 5. Inspect root build.gradle.kts / gradle.properties for fast diagnostics
const gradlePropsPath = path.join(androidRoot, 'gradle.properties');
if (fs.existsSync(gradlePropsPath)) {
  let gprops = fs.readFileSync(gradlePropsPath, 'utf8');
  if (!gprops.includes('org.gradle.jvmargs')) {
    gprops += '\norg.gradle.jvmargs=-Xmx4g -XX:MaxMetaspaceSize=1g -Dfile.encoding=UTF-8\n';
    fs.writeFileSync(gradlePropsPath, gprops, 'utf8');
    console.log('Added JVM memory tuning to gradle.properties.');
  }
}
