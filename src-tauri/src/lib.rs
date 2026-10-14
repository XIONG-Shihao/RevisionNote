#[cfg(feature = "native-benchmark")]
mod benchmark;
mod export;
mod i18n;
mod native;
mod store;

use std::sync::Mutex;
use store::{Attachment, Note, Store};
use tauri::{Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

struct Database(Mutex<Store>);

fn with_store<T>(
    database: &Database,
    operation: impl FnOnce(&Store) -> Result<T, String>,
) -> Result<T, String> {
    let store = database
        .0
        .lock()
        .map_err(|_| "The notes database is unavailable".to_string())?;
    operation(&store)
}

#[tauri::command]
fn set_language(app: tauri::AppHandle, locale: String) -> Result<(), String> {
    if !["zh-CN", "en"].contains(&locale.as_str()) {
        return Err("Unsupported language".into());
    }
    i18n::apply(&app, &locale).map_err(|e| e.to_string())
}

#[tauri::command]
fn quit_application(app: tauri::AppHandle) {
    app.exit(0);
}

#[tauri::command]
async fn list_notes(database: State<'_, Database>) -> Result<tauri::ipc::Response, String> {
    #[cfg(feature = "native-benchmark")]
    let start = std::time::Instant::now();
    let result = with_store(&database, Store::list)?;
    let bytes = serde_json::to_vec(&result).map_err(|error| error.to_string())?;
    #[cfg(feature = "native-benchmark")]
    benchmark::record(
        "list_notes",
        serde_json::json!({"rustMs":start.elapsed().as_secs_f64()*1000.0}),
    );
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
fn create_note(database: State<Database>) -> Result<Note, String> {
    with_store(&database, Store::create)
}

#[tauri::command]
async fn update_note_raw(
    database: State<'_, Database>,
    request: tauri::ipc::Request<'_>,
) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Invalid note document".into());
    };
    let note: Note =
        serde_json::from_slice(bytes).map_err(|_| "Invalid note document".to_string())?;
    with_store(&database, |store| store.update_owned(note))
}

#[tauri::command]
fn set_note_deleted(database: State<Database>, id: String, deleted: bool) -> Result<(), String> {
    with_store(&database, |store| store.set_deleted(&id, deleted))
}

#[tauri::command]
async fn add_attachment(
    database: State<'_, Database>,
    note_id: String,
    name: String,
    mime: String,
    data: Vec<u8>,
) -> Result<Attachment, String> {
    with_store(&database, |store| {
        store.add_attachment(&note_id, &name, &mime, &data)
    })
}

#[tauri::command]
async fn pick_attachments(
    app: tauri::AppHandle,
    locale: Option<String>,
    database: State<'_, Database>,
    note_id: String,
) -> Result<serde_json::Value, String> {
    let window = app
        .get_webview_window("main")
        .ok_or("Notes window not found")?;
    let paths = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_title(i18n::text(
                locale.as_deref().unwrap_or("zh-CN"),
                "Add attachments",
            ))
            .set_parent(&window)
            .blocking_pick_files()
    })
    .await
    .map_err(|e| e.to_string())?;
    let mut attachments = Vec::new();
    let mut errors = Vec::new();
    for file in paths.unwrap_or_default() {
        match file.into_path() {
            Ok(path) => match with_store(&database, |store| store.import_file(&note_id, &path)) {
                Ok(attachment) => attachments.push(attachment),
                Err(error) => errors.push(format!(
                    "{}: {error}",
                    path.file_name().unwrap_or_default().to_string_lossy()
                )),
            },
            Err(error) => errors.push(error.to_string()),
        }
    }
    Ok(serde_json::json!({ "attachments": attachments, "errors": errors }))
}

#[tauri::command]
async fn pick_photos(
    app: tauri::AppHandle,
    database: State<'_, Database>,
    note_id: String,
    locale: String,
) -> Result<serde_json::Value, String> {
    let window = app
        .get_webview_window("main")
        .ok_or("Notes window not found")?;
    let directory = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("photo-imports")
        .join(uuid::Uuid::new_v4().to_string());
    std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
    let picked = native::request(
        &window,
        serde_json::json!({"kind":"photos","directory":directory,"locale":locale}),
    )
    .await;
    let mut attachments = Vec::new();
    let mut errors = Vec::new();
    if let Ok(ref result) = picked {
        errors = result["errors"]
            .as_array()
            .map(|items| {
                items
                    .iter()
                    .filter_map(|item| item.as_str().map(str::to_owned))
                    .collect()
            })
            .unwrap_or_default();
        for path in result["paths"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(serde_json::Value::as_str)
        {
            let path = std::path::Path::new(path);
            if !path.starts_with(&directory) {
                continue;
            }
            match with_store(&database, |store| store.import_file(&note_id, path)) {
                Ok(item) => attachments.push(item),
                Err(error) => errors.push(error),
            }
        }
    }
    let _ = std::fs::remove_dir_all(&directory);
    picked?;
    Ok(serde_json::json!({"attachments":attachments,"errors":errors}))
}

#[tauri::command]
async fn native_audio(
    app: tauri::AppHandle,
    action: String,
    id: String,
) -> Result<serde_json::Value, String> {
    uuid::Uuid::parse_str(&id).map_err(|_| "Invalid recording ID")?;
    if !["start", "stop", "cancel"].contains(&action.as_str()) {
        return Err("Invalid recording request".into());
    }
    let window = app
        .get_webview_window("main")
        .ok_or("Notes window not found")?;
    let directory = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("recordings")
        .join(&id);
    let path = directory.join("Recording.m4a");
    if action == "start" {
        std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
    }
    let result = native::request(
        &window,
        serde_json::json!({"kind":format!("audio-{action}"),"id":id,"path":path}),
    )
    .await;
    if action == "stop"
        && result
            .as_ref()
            .is_ok_and(|value| value["status"] == "recorded")
    {
        let data = std::fs::read(&path).map_err(|e| e.to_string());
        let _ = std::fs::remove_dir_all(&directory);
        let data = data?;
        if data.is_empty() {
            return Err("No audio was recorded. Please try again.".into());
        }
        if data.len() > store::MAX_ATTACHMENT_SIZE {
            return Err("Recording exceeds 20 MB. Try a shorter recording.".into());
        }
        return Ok(serde_json::json!({"data":data}));
    }
    if action != "start" || result.is_err() {
        let _ = std::fs::remove_dir_all(&directory);
    }
    result
}

#[tauri::command]
async fn read_attachment(
    database: State<'_, Database>,
    id: String,
) -> Result<tauri::ipc::Response, String> {
    with_store(&database, |store| {
        store
            .attachment(&id)
            .map(|(_, data)| tauri::ipc::Response::new(data))
    })
}

#[tauri::command]
async fn export_drawing(
    app: tauri::AppHandle,
    data: Vec<u8>,
    locale: Option<String>,
) -> Result<(), String> {
    if data.len() > store::MAX_ATTACHMENT_SIZE || !data.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Err("Invalid or oversized PNG export".into());
    }
    let window = app
        .get_webview_window("main")
        .ok_or("Notes window not found")?;
    let path = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_title(i18n::text(
                locale.as_deref().unwrap_or("zh-CN"),
                "Export drawing",
            ))
            .set_parent(&window)
            .set_file_name(i18n::text(
                locale.as_deref().unwrap_or("zh-CN"),
                "Drawing.png",
            ))
            .add_filter(
                i18n::text(locale.as_deref().unwrap_or("zh-CN"), "PNG image"),
                &["png"],
            )
            .blocking_save_file()
    })
    .await
    .map_err(|e| e.to_string())?;
    if let Some(path) = path {
        std::fs::write(path.into_path().map_err(|e| e.to_string())?, data)
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn open_attachment(
    app: tauri::AppHandle,
    database: State<'_, Database>,
    id: String,
) -> Result<(), String> {
    uuid::Uuid::parse_str(&id).map_err(|_| "Invalid attachment ID".to_string())?;
    let (name, data) = with_store(&database, |store| store.attachment(&id))?;
    let directory = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("attachments")
        .join(id);
    std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
    let path = directory.join(name);
    std::fs::write(&path, data).map_err(|e| e.to_string())?;
    app.opener()
        .open_path(path.to_string_lossy(), None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn open_link(app: tauri::AppHandle, url: String) -> Result<(), String> {
    let parsed = tauri::Url::parse(&url)
        .map_err(|_| "Enter a valid web, email, or telephone link.".to_string())?;
    if !matches!(parsed.scheme(), "http" | "https" | "mailto" | "tel") {
        return Err("Enter a valid web, email, or telephone link.".to_string());
    }
    app.opener()
        .open_url(parsed.as_str(), None::<&str>)
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn install_note_context_menu(app: tauri::AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window("main")
        .ok_or("Notes window not found")?;
    native::request(&window, serde_json::json!({"kind":"context-menu-install"})).await?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(feature = "native-benchmark")]
    let benchmark_start = std::time::Instant::now();
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(move |app| {
            let directory = app.path().app_data_dir()?;
            std::fs::create_dir_all(&directory)?;
            #[cfg(feature = "native-benchmark")]
            benchmark::setup(&directory, benchmark_start).map_err(std::io::Error::other)?;
            let store =
                Store::open(&directory.join("notes.sqlite")).map_err(std::io::Error::other)?;
            app.manage(Database(Mutex::new(store)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            #[cfg(feature = "native-benchmark")]
            benchmark::benchmark_ready,
            #[cfg(feature = "native-benchmark")]
            benchmark::benchmark_measure,
            set_language,
            list_notes,
            create_note,
            update_note_raw,
            set_note_deleted,
            add_attachment,
            pick_attachments,
            pick_photos,
            native_audio,
            export::export_note,
            read_attachment,
            open_attachment,
            open_link,
            install_note_context_menu,
            export_drawing,
            quit_application
        ])
        .build(tauri::generate_context!())
        .expect("Unable to start Revision Notes")
        .run(|app, event| {
            if let tauri::RunEvent::ExitRequested {
                api, code: None, ..
            } = event
            {
                if let Some(window) = app.get_webview_window("main") {
                    api.prevent_exit();
                    let _ = window.emit("request-quit", ());
                }
            }
        });
}
