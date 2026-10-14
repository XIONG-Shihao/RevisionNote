use crate::{i18n, native};
use serde::Deserialize;
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

const MAX_EXPORT_SIZE: usize = 150 * 1024 * 1024;
#[derive(Deserialize)]
pub struct ExportAsset {
    name: String,
    data: Vec<u8>,
}
#[derive(Deserialize)]
pub struct NoteExport {
    name: String,
    format: String,
    data: Vec<u8>,
    assets: Vec<ExportAsset>,
    html: Option<String>,
    width: Option<f64>,
}
fn basename(name: &str) -> bool {
    !name.is_empty() && name != "." && name != ".." && !name.contains(['/', '\\', '\0'])
}
fn validate(export: &NoteExport) -> Result<&'static str, String> {
    let extension = match export.format.as_str() {
        "markdown" => "md",
        "docx" => "docx",
        "pdf" | "wechat" => "pdf",
        _ => return Err("Invalid export request".into()),
    };
    if !basename(&export.name)
        || !export.name.ends_with(&format!(".{extension}"))
        || export.assets.iter().any(|asset| !basename(&asset.name))
        || export.data.len()
            + export
                .assets
                .iter()
                .map(|asset| asset.data.len())
                .sum::<usize>()
            + export.html.as_ref().map_or(0, String::len)
            > MAX_EXPORT_SIZE
    {
        return Err("Invalid or oversized note export".into());
    }
    if extension == "docx" && !export.data.starts_with(b"PK") {
        return Err("Invalid export request".into());
    }
    Ok(extension)
}
#[tauri::command]
pub async fn export_note(
    app: tauri::AppHandle,
    export: NoteExport,
    locale: String,
) -> Result<serde_json::Value, String> {
    let extension = validate(&export)?;
    let window = app
        .get_webview_window("main")
        .ok_or("Notes window not found")?;
    let path = if export.format == "wechat" {
        let directory = app
            .path()
            .app_cache_dir()
            .map_err(|e| e.to_string())?
            .join("exports")
            .join(uuid::Uuid::new_v4().to_string());
        std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
        Some(directory.join(&export.name))
    } else {
        let dialog = app
            .dialog()
            .file()
            .set_parent(&window)
            .set_title(i18n::text(&locale, "Export note"))
            .set_file_name(&export.name)
            .add_filter(extension.to_uppercase(), &[extension]);
        tauri::async_runtime::spawn_blocking(move || dialog.blocking_save_file())
            .await
            .map_err(|e| e.to_string())?
            .map(|file| file.into_path().map_err(|e| e.to_string()))
            .transpose()?
    };
    let Some(mut path) = path else {
        return Ok(serde_json::json!({"status":"cancelled"}));
    };
    if path.extension().is_none() {
        path.set_extension(extension);
    }
    if extension == "pdf" {
        let html = export.html.ok_or("Invalid export request")?;
        let width = export
            .width
            .filter(|width| width.is_finite() && *width >= 100.0 && *width <= 10000.0)
            .ok_or("Invalid export request")?;
        native::request(
            &window,
            serde_json::json!({"kind":"pdf","path":path,"html":html,"width":width}),
        )
        .await?;
        let result = std::fs::read(&path).map_err(|e| e.to_string())?;
        if !result.starts_with(b"%PDF") {
            return Err("Could not export this note.".into());
        }
        if export.format == "wechat" {
            return native::request(&window, serde_json::json!({"kind":"wechat","path":path}))
                .await;
        }
    } else {
        if !export.assets.is_empty() {
            let directory = path
                .parent()
                .ok_or("Invalid export request")?
                .join(format!("{}.assets", export.name.trim_end_matches(".md")));
            std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
            for asset in export.assets {
                std::fs::write(directory.join(asset.name), asset.data)
                    .map_err(|e| e.to_string())?;
            }
        }
        std::fs::write(&path, export.data).map_err(|e| e.to_string())?;
    }
    Ok(serde_json::json!({"status":"saved"}))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn filenames_cannot_escape_export_directory() {
        for name in ["", ".", "..", "../note.md", "a/b.md", "a\\b.md", "a\0b.md"] {
            assert!(!basename(name));
        }
        assert!(basename("基础医学.md"));
        let mut export = NoteExport {
            name: "note.docx".into(),
            format: "docx".into(),
            data: vec![],
            assets: vec![],
            html: None,
            width: None,
        };
        assert!(validate(&export).is_err());
        export.data = b"PKtest".to_vec();
        assert_eq!(validate(&export).unwrap(), "docx");
        export.assets.push(ExportAsset {
            name: "../bad".into(),
            data: vec![],
        });
        assert!(validate(&export).is_err());
    }
}
