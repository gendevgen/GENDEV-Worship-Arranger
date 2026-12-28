use serde::Serialize;

#[derive(Debug, Serialize)]
pub struct NativeStyInspection {
    pub valid_midi_header: bool,
    pub smf_format: u16,
    pub track_count: u16,
    pub ticks_per_quarter: u16,
    pub sff_version: String,
    pub has_casm: bool,
    pub casm_size_bytes: u32,
}

/// Inspects a Yamaha .STY binary header & CASM chunk natively in Rust.
pub fn inspect_yamaha_sty_bytes(bytes: &[u8]) -> NativeStyInspection {
    if bytes.len() < 14 || &bytes[0..4] != b"MThd" {
        return NativeStyInspection {
            valid_midi_header: false,
            smf_format: 0,
            track_count: 0,
            ticks_per_quarter: 0,
            sff_version: "Unknown".to_string(),
            has_casm: false,
            casm_size_bytes: 0,
        };
    }

    let header_len = u32::from_be_bytes([bytes[4], bytes[5], bytes[6], bytes[7]]) as usize;
    let smf_format = u16::from_be_bytes([bytes[8], bytes[9]]);
    let track_count = u16::from_be_bytes([bytes[10], bytes[11]]);
    let ticks_per_quarter = u16::from_be_bytes([bytes[12], bytes[13]]);

    let mut pos = 8usize.saturating_add(header_len);
    let mut has_casm = false;
    let mut casm_size_bytes = 0u32;
    let mut sff_version = if ticks_per_quarter == 1920 {
        "SFF2".to_string()
    } else {
        "SFF1".to_string()
    };

    while pos + 8 <= bytes.len() {
        let tag = &bytes[pos..pos + 4];
        let chunk_len =
            u32::from_be_bytes([bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]]);
        let data_start = pos + 8;
        let data_end = data_start.saturating_add(chunk_len as usize).min(bytes.len());

        if tag == b"CASM" {
            has_casm = true;
            casm_size_bytes = chunk_len;
        } else if tag == b"MTrk" {
            let slice = &bytes[data_start..data_end];
            if slice.windows(4).any(|w| w == b"SFF2") {
                sff_version = "SFF2".to_string();
            } else if slice.windows(4).any(|w| w == b"SFF1") && sff_version == "Unknown" {
                sff_version = "SFF1".to_string();
            }
        }

        if data_end <= pos + 8 && chunk_len > 0 {
            break;
        }
        pos = data_start.saturating_add(chunk_len as usize);
    }

    NativeStyInspection {
        valid_midi_header: true,
        smf_format,
        track_count,
        ticks_per_quarter,
        sff_version,
        has_casm,
        casm_size_bytes,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_invalid_header() {
        let res = inspect_yamaha_sty_bytes(b"NOT_A_STY");
        assert!(!res.valid_midi_header);
        assert!(!res.has_casm);
    }

    #[test]
    fn detects_sff1_header_and_casm() {
        let mut buf = Vec::new();
        buf.extend_from_slice(b"MThd");
        buf.extend_from_slice(&6u32.to_be_bytes());
        buf.extend_from_slice(&0u16.to_be_bytes());
        buf.extend_from_slice(&1u16.to_be_bytes());
        buf.extend_from_slice(&480u16.to_be_bytes());
        buf.extend_from_slice(b"MTrk");
        buf.extend_from_slice(&8u32.to_be_bytes());
        buf.extend_from_slice(b"SFF1\x00\xff\x2f\x00");
        buf.extend_from_slice(b"CASM");
        buf.extend_from_slice(&4u32.to_be_bytes());
        buf.extend_from_slice(b"CSEG");

        let res = inspect_yamaha_sty_bytes(&buf);
        assert!(res.valid_midi_header);
        assert_eq!(res.smf_format, 0);
        assert_eq!(res.track_count, 1);
        assert_eq!(res.ticks_per_quarter, 480);
        assert_eq!(res.sff_version, "SFF1");
        assert!(res.has_casm);
        assert_eq!(res.casm_size_bytes, 4);
    }

    #[test]
    fn detects_sff2_tpq_1920() {
        let mut buf = Vec::new();
        buf.extend_from_slice(b"MThd");
        buf.extend_from_slice(&6u32.to_be_bytes());
        buf.extend_from_slice(&0u16.to_be_bytes());
        buf.extend_from_slice(&1u16.to_be_bytes());
        buf.extend_from_slice(&1920u16.to_be_bytes());

        let res = inspect_yamaha_sty_bytes(&buf);
        assert!(res.valid_midi_header);
        assert_eq!(res.sff_version, "SFF2");
    }
}
