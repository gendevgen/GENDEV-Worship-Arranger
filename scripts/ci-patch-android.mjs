import fs from 'node:fs';
import path from 'node:path';

const androidRoot = path.resolve('src-tauri', 'gen', 'android');
const androidHome = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || '/usr/local/lib/android/sdk';

function getHighestInstalledApi(sdkDir) {
  const platformsDir = path.join(sdkDir, 'platforms');
  if (!fs.existsSync(platformsDir)) return 35;
  const apis = fs
    .readdirSync(platformsDir)
    .map((name) => {
      const m = name.match(/^android-(\d+)$/);
      return m ? parseInt(m[1], 10) : 0;
    })
    .filter((n) => n >= 30)
    .sort((a, b) => b - a);
  return apis[0] || 35;
}

function getHighestInstalledBuildTools(sdkDir) {
  const btDir = path.join(sdkDir, 'build-tools');
  if (!fs.existsSync(btDir)) return '';
  const versions = fs
    .readdirSync(btDir)
    .filter((name) => /^\d+\.\d+\.\d+/.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .reverse();
  return versions[0] || '';
}

const maxInstalledApi = getHighestInstalledApi(androidHome);
const maxInstalledBt = getHighestInstalledBuildTools(androidHome);
console.log(`Installed Android SDK check -> maxPlatform=android-${maxInstalledApi}, maxBuildTools=${maxInstalledBt || 'unknown'}`);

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
//    - Clamp compileSdk / targetSdk to highest installed API if Tauri template asks for an unpublished SDK (e.g. android-37)
//    - Inject Robolectric Maven Central mirror cleanly INSIDE existing android { } block
const appGradlePath = path.join(androidRoot, 'app', 'build.gradle.kts');
let detectedCompileSdk = '';
let detectedBuildTools = '';
if (fs.existsSync(appGradlePath)) {
  let gradle = fs.readFileSync(appGradlePath, 'utf8');
  let modified = false;

  // Clamp compileSdk / targetSdk if higher than maxInstalledApi
  gradle = gradle.replace(/compileSdk\s*=\s*(\d+)/g, (full, verStr) => {
    const ver = parseInt(verStr, 10);
    if (ver > maxInstalledApi) {
      console.log(`Clamping compileSdk from ${ver} -> ${maxInstalledApi} (android-${ver} not available on runner)`);
      modified = true;
      detectedCompileSdk = String(maxInstalledApi);
      return `compileSdk = ${maxInstalledApi}`;
    }
    detectedCompileSdk = verStr;
    return full;
  });

  gradle = gradle.replace(/compileSdkVersion\((\d+)\)/g, (full, verStr) => {
    const ver = parseInt(verStr, 10);
    if (ver > maxInstalledApi) {
      console.log(`Clamping compileSdkVersion from ${ver} -> ${maxInstalledApi}`);
      modified = true;
      detectedCompileSdk = String(maxInstalledApi);
      return `compileSdkVersion(${maxInstalledApi})`;
    }
    detectedCompileSdk = verStr;
    return full;
  });

  gradle = gradle.replace(/targetSdk\s*=\s*(\d+)/g, (full, verStr) => {
    const ver = parseInt(verStr, 10);
    if (ver > maxInstalledApi) {
      console.log(`Clamping targetSdk from ${ver} -> ${maxInstalledApi}`);
      modified = true;
      return `targetSdk = ${maxInstalledApi}`;
    }
    return full;
  });

  const btMatch = gradle.match(/buildToolsVersion\s*=\s*"([^"]+)"/);
  if (btMatch) {
    detectedBuildTools = btMatch[1];
    const btPath = path.join(androidHome, 'build-tools', detectedBuildTools);
    if (!fs.existsSync(btPath) && maxInstalledBt) {
      console.log(`Clamping buildToolsVersion from ${detectedBuildTools} -> ${maxInstalledBt}`);
      gradle = gradle.replace(/buildToolsVersion\s*=\s*"[^"]+"/, `buildToolsVersion = "${maxInstalledBt}"`);
      detectedBuildTools = maxInstalledBt;
      modified = true;
    }
  }

  // Ensure Robolectric mirror is inside the existing top-level `android { ... }` block (never duplicate android {})
  if (!gradle.includes('robolectric.dependency.repo.url')) {
    const snippet = `\n    testOptions {\n        unitTests.all {\n            it.systemProperty("robolectric.dependency.repo.url", "https://maven-central.storage-download.googleapis.com/maven2")\n        }\n    }\n`;
    const match = gradle.match(/^android\s*\{/m) || gradle.match(/android\s*\{/);
    if (match && typeof match.index === 'number') {
      const insertAt = match.index + match[0].length;
      gradle = gradle.slice(0, insertAt) + snippet + gradle.slice(insertAt);
      modified = true;
      console.log('Injected Robolectric repo mirror inside existing android { } block.');
    }
  }

  if (modified) {
    fs.writeFileSync(appGradlePath, gradle, 'utf8');
  }
  console.log(`Final app/build.gradle.kts -> compileSdk=${detectedCompileSdk || maxInstalledApi}, buildTools=${detectedBuildTools || maxInstalledBt || 'default'}`);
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
      `compile_sdk=${detectedCompileSdk || maxInstalledApi}`,
      `build_tools=${detectedBuildTools || maxInstalledBt}`,
    ].join('\n') + '\n'
  );
}
console.log(`Detected Gradle version: ${gradleVersion}`);

// 5. Tune Gradle JVM memory in gradle.properties
const gradlePropsPath = path.join(androidRoot, 'gradle.properties');
if (fs.existsSync(gradlePropsPath)) {
  let gprops = fs.readFileSync(gradlePropsPath, 'utf8');
  if (!gprops.includes('org.gradle.jvmargs')) {
    gprops += '\norg.gradle.jvmargs=-Xmx4g -XX:MaxMetaspaceSize=1g -Dfile.encoding=UTF-8\n';
    fs.writeFileSync(gradlePropsPath, gprops, 'utf8');
    console.log('Added JVM memory tuning to gradle.properties.');
  }
}
