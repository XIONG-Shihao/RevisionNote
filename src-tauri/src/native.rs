#[cfg(target_os = "macos")]
use std::ffi::{c_char, c_void, CStr, CString};

#[cfg(target_os = "macos")]
extern "C" {
    fn native_notes_request(
        json: *const c_char,
        callback: extern "C" fn(*const c_char, *mut c_void),
        context: *mut c_void,
    );
}
#[cfg(target_os = "macos")]
extern "C" fn reply(json: *const c_char, context: *mut c_void) {
    // Swift invokes this callback exactly once, with UTF-8 valid for the call.
    let sender = unsafe { Box::from_raw(context.cast::<std::sync::mpsc::Sender<String>>()) };
    let message = if json.is_null() {
        "{}".into()
    } else {
        unsafe { CStr::from_ptr(json) }
            .to_string_lossy()
            .into_owned()
    };
    let _ = sender.send(message);
}
pub async fn request(
    window: &tauri::WebviewWindow,
    mut payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    #[cfg(target_os = "macos")]
    {
        payload["window"] =
            serde_json::json!(window.ns_window().map_err(|e| e.to_string())? as usize);
        let json = CString::new(payload.to_string()).map_err(|e| e.to_string())?;
        let (sender, receiver) = std::sync::mpsc::channel::<String>();
        let context = Box::into_raw(Box::new(sender)).cast::<c_void>();
        unsafe {
            native_notes_request(json.as_ptr(), reply, context);
        }
        let result = tauri::async_runtime::spawn_blocking(move || receiver.recv())
            .await
            .map_err(|e| e.to_string())?
            .map_err(|e| e.to_string())?;
        let result: serde_json::Value = serde_json::from_str(&result).map_err(|e| e.to_string())?;
        if let Some(error) = result["error"].as_str() {
            return Err(error.into());
        }
        Ok(result)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (window, payload);
        Err("This feature is available on macOS.".into())
    }
}
