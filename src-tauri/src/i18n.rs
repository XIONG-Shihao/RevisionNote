use serde_json::Value;
use std::sync::OnceLock;
use tauri::{
    menu::{AboutMetadata, Menu, PredefinedMenuItem, Submenu},
    Manager,
};

pub fn text(locale: &str, key: &str) -> String {
    static CHINESE: OnceLock<Value> = OnceLock::new();
    if locale == "zh-CN" {
        CHINESE
            .get_or_init(|| {
                serde_json::from_str(include_str!("../../src/i18n/zh-CN.json"))
                    .expect("Bundled translations must be valid JSON")
            })
            .get(key)
            .and_then(Value::as_str)
            .unwrap_or(key)
            .to_owned()
    } else {
        key.to_owned()
    }
}

pub fn apply(app: &tauri::AppHandle, locale: &str) -> tauri::Result<()> {
    let label = |key| text(locale, key);
    let menu = Menu::new(app)?;
    #[cfg(target_os = "macos")]
    menu.append(&Submenu::with_items(
        app,
        label("Revision Notes"),
        true,
        &[
            &PredefinedMenuItem::about(
                app,
                Some(&label("About Revision Notes")),
                Some(AboutMetadata {
                    name: Some(label("Revision Notes")),
                    version: Some(app.package_info().version.to_string()),
                    ..Default::default()
                }),
            )?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::services(app, Some(&label("Services")))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::hide(app, Some(&label("Hide Revision Notes")))?,
            &PredefinedMenuItem::hide_others(app, Some(&label("Hide Others")))?,
            &PredefinedMenuItem::show_all(app, Some(&label("Show All")))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::quit(app, Some(&label("Quit Revision Notes")))?,
        ],
    )?)?;
    menu.append(&Submenu::with_items(
        app,
        label("File"),
        true,
        &[
            &PredefinedMenuItem::close_window(app, Some(&label("Close Window")))?,
            #[cfg(not(target_os = "macos"))]
            &PredefinedMenuItem::quit(app, Some(&label("Quit Revision Notes")))?,
        ],
    )?)?;
    menu.append(&Submenu::with_items(
        app,
        label("Edit"),
        true,
        &[
            &PredefinedMenuItem::undo(app, Some(&label("Undo")))?,
            &PredefinedMenuItem::redo(app, Some(&label("Redo")))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, Some(&label("Cut")))?,
            &PredefinedMenuItem::copy(app, Some(&label("Copy")))?,
            &PredefinedMenuItem::paste(app, Some(&label("Paste")))?,
            &PredefinedMenuItem::select_all(app, Some(&label("Select All")))?,
        ],
    )?)?;
    #[cfg(target_os = "macos")]
    menu.append(&Submenu::with_items(
        app,
        label("View"),
        true,
        &[&PredefinedMenuItem::fullscreen(
            app,
            Some(&label("Enter Full Screen")),
        )?],
    )?)?;
    let window = Submenu::with_items(
        app,
        label("Window"),
        true,
        &[
            &PredefinedMenuItem::minimize(app, Some(&label("Minimize")))?,
            &PredefinedMenuItem::maximize(app, Some(&label("Zoom")))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::close_window(app, Some(&label("Close Window")))?,
        ],
    )?;
    let help = Submenu::new(app, label("Help"), true)?;
    menu.append(&window)?;
    menu.append(&help)?;
    app.set_menu(menu)?;
    #[cfg(target_os = "macos")]
    {
        window.set_as_windows_menu_for_nsapp()?;
        help.set_as_help_menu_for_nsapp()?;
    }
    if let Some(window) = app.get_webview_window("main") {
        window.set_title(&label("Revision Notes"))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn shared_catalog_translates_native_titles_and_keeps_english() {
        assert_eq!(text("zh-CN", "Add attachments"), "添加附件");
        assert_eq!(text("zh-CN", "Export drawing"), "导出绘图");
        assert_eq!(text("zh-CN", "Undo"), "撤销");
        assert_eq!(text("en", "Add attachments"), "Add attachments");
    }
}
