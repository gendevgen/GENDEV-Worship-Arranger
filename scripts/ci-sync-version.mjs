import fs from 'node:fs';
import path from 'node:path';

const targetVersion = (process.argv[2] || '').trim().replace(/^v/, '').split('-')[0];
if (!/^\d+\.\d+\.\d+$/.test(targetVersion)) {
  console.error(`Invalid semver version argument: "${process.argv[2]}"`);
  process.exit(1);
}

const tauriConfPath = path.resolve('src-tauri', 'tauri.conf.json');
const tauriConf = JSON.parse(fs.readFileSync(tauriConfPath, 'utf8'));
tauriConf.version = targetVersion;
if (Array.isArray(tauriConf.app?.windows) && tauriConf.app.windows[0]) {
  tauriConf.app.windows[0].label = 'main';
}
fs.writeFileSync(tauriConfPath, JSON.stringify(tauriConf, null, 2) + '\n', 'utf8');

const cargoPath = path.resolve('src-tauri', 'Cargo.toml');
let cargoText = fs.readFileSync(cargoPath, 'utf8');
cargoText = cargoText.replace(/^version\s*=\s*"[^"]+"/m, `version = "${targetVersion}"`);
fs.writeFileSync(cargoPath, cargoText, 'utf8');

console.log(`Synced version ${targetVersion} into tauri.conf.json and Cargo.toml (UTF-8 without BOM).`);
