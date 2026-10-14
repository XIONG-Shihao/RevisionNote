fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=native");
        println!("cargo:rustc-link-arg=-Wl,-rpath,/usr/lib/swift");
        swift_rs::SwiftLinker::new("13.0")
            .with_package("NoteNative", "native")
            .link();
    }
    tauri_build::build()
}
