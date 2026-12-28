mod sty_inspector;

use serde::Serialize;
use sty_inspector::{inspect_yamaha_sty_bytes, NativeStyInspection};

#[derive(Serialize)]
struct RuntimePlatformInfo {
    platform: &'static str,
    target_arch: &'static str,
    recommended_audio_backend: &'static str,
}

#[tauri::command]
fn get_runtime_platform_info() -> RuntimePlatformInfo {
    #[cfg(target_os = "android")]
    {
        RuntimePlatformInfo {
            platform: "android",
            target_arch: std::env::consts::ARCH,
            recommended_audio_backend: "Oboe (AAudio / OpenSL ES) + FluidSynth SF2",
        }
    }
    #[cfg(target_os = "windows")]
    {
        RuntimePlatformInfo {
            platform: "windows",
            target_arch: std::env::consts::ARCH,
            recommended_audio_backend: "WASAPI / ASIO + FluidSynth SF2",
        }
    }
    #[cfg(not(any(target_os = "android", target_os = "windows")))]
    {
        RuntimePlatformInfo {
            platform: std::env::consts::OS,
            target_arch: std::env::consts::ARCH,
            recommended_audio_backend: "System Audio + FluidSynth SF2",
        }
    }
}

#[tauri::command]
fn inspect_sty_binary(bytes: Vec<u8>) -> NativeStyInspection {
    inspect_yamaha_sty_bytes(&bytes)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_runtime_platform_info,
            inspect_sty_binary
        ])
        .run(tauri::generate_context!())
        .expect("error while running GENDEV Worship Arranger");
}
