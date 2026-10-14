//! Timing hooks compiled only into the isolated native benchmark build.
use serde_json::{json, Value};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

struct Session {
    root: PathBuf,
    start: Instant,
    config: Value,
    birth: Option<SystemTime>,
}
static SESSION: OnceLock<Session> = OnceLock::new();

pub fn setup(root: &Path, start: Instant) -> Result<(), String> {
    if root.file_name().and_then(|s| s.to_str()) != Some("com.shihao.revisionnotes.benchmark") {
        return Err("Native benchmark must use its isolated application identifier".into());
    }
    let config = serde_json::from_str(
        &std::fs::read_to_string(root.join("run.json")).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    #[cfg(target_os = "macos")]
    let birth = {
        // Kernel process birth includes dyld/pre-main startup, unlike Instant at main.
        let mut info: libc::proc_bsdinfo = unsafe { std::mem::zeroed() };
        let size = std::mem::size_of_val(&info);
        let result = unsafe {
            libc::proc_pidinfo(
                std::process::id() as i32,
                libc::PROC_PIDTBSDINFO,
                0,
                (&mut info as *mut libc::proc_bsdinfo).cast(),
                size as i32,
            )
        };
        (result as usize == size).then(|| {
            UNIX_EPOCH
                + std::time::Duration::from_secs(info.pbi_start_tvsec)
                + std::time::Duration::from_micros(info.pbi_start_tvusec)
        })
    };
    #[cfg(not(target_os = "macos"))]
    let birth = None;
    SESSION
        .set(Session {
            root: root.to_owned(),
            start,
            config,
            birth,
        })
        .map_err(|_| "Benchmark already started".to_string())
}

pub fn record(kind: &str, metrics: Value) {
    if let Some(session) = SESSION.get() {
        let event = json!({"kind":kind,"label":session.config["label"],"run":session.config["run"],"pid":std::process::id(),"metrics":metrics});
        if let Ok(mut file) = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(session.root.join("metrics.jsonl"))
        {
            let _ = writeln!(file, "{event}");
        }
    }
}

#[tauri::command]
pub fn benchmark_ready(metrics: Value) {
    if let Some(session) = SESSION.get() {
        record(
            "startup",
            json!({"mainToReadyMs":session.start.elapsed().as_secs_f64()*1000.0,"processBirthToReadyMs":session.birth.and_then(|birth| SystemTime::now().duration_since(birth).ok()).map(|d| d.as_secs_f64()*1000.0),"frontend":metrics}),
        );
    }
}
#[tauri::command]
pub fn benchmark_measure(kind: String, metrics: Value) {
    record(&kind, metrics);
}
