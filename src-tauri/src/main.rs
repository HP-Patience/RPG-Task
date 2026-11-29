#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::io::{self, BufRead, BufReader};
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    mpsc,
};
use std::time::Duration;

use tauri::{
    ipc::CapabilityBuilder, Emitter, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder,
    WindowEvent,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use url::Url;

const GLOBAL_SHORTCUT: &str = "CTRL+SHIFT+SPACE";

struct Server(Child);

impl Drop for Server {
    fn drop(&mut self) {
        drop(self.0.stdin.take());
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

fn start_server(app: &tauri::AppHandle) -> Result<(Server, u16), Box<dyn std::error::Error>> {
    let root = if cfg!(debug_assertions) {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..")
    } else {
        app.path().resource_dir()?
    };
    let data = match std::env::var_os("DIDA_DATA_DIR") {
        Some(path) => std::path::absolute(path)?,
        None => app.path().app_data_dir()?.join("data"),
    };
    fs::create_dir_all(&data)?;
    let source = root.join("data/store.json");
    let target = data.join("store.json");
    if cfg!(debug_assertions) && source.is_file() && !target.exists() {
        fs::copy(source, target)?;
    }

    let node = std::env::var_os("DIDA_NODE").unwrap_or_else(|| "node.exe".into());
    let mut server = Server(
        Command::new(node)
            .arg("server.js")
            // Node cannot resolve its entry point from a verbatim Windows cwd.
            .current_dir(dunce::simplified(&root))
            .env("DIDA_DATA_DIR", &data)
            .env("DIDA_DESKTOP_CHILD", "1")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .creation_flags(0x08000000) // CREATE_NO_WINDOW
            .spawn()
            .map_err(|err| io::Error::other(format!("无法启动 Node.js 服务：{err}")))?,
    );
    let stdout = server.0.stdout.take().expect("piped stdout");
    let (send, receive) = mpsc::channel();
    std::thread::spawn(move || {
        let mut line = String::new();
        let result = BufReader::new(stdout).read_line(&mut line).and_then(|_| {
            line.trim()
                .parse::<u16>()
                .ok()
                .filter(|port| *port != 0)
                .ok_or_else(|| io::Error::other("Node.js 服务未报告监听端口"))
        });
        let _ = send.send(result);
    });
    let port = receive.recv_timeout(Duration::from_secs(10))??;
    Ok((server, port))
}

fn create_windows(
    app: &tauri::AppHandle,
    port: u16,
    shortcut_registered: bool,
) -> Result<(), Box<dyn std::error::Error>> {
    let home = Url::parse(&format!("http://127.0.0.1:{port}/"))?;
    let quick = home.join("?mode=quick-add")?;
    app.add_capability(
        CapabilityBuilder::new("dida-main")
            .remote(home.to_string())
            .window("main")
            .permission("core:event:allow-listen")
            .permission("core:window:allow-destroy"),
    )?;
    app.add_capability(
        CapabilityBuilder::new("dida-quick-add")
            .remote(home.to_string())
            .window("quick-add")
            .permission("core:event:allow-listen")
            .permission("core:event:allow-emit-to")
            .permission("core:window:allow-hide"),
    )?;

    let origin = home.origin();
    let quick_origin = origin.clone();
    let main = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(home))
        .title(if shortcut_registered {
            "滴答清单"
        } else {
            "滴答清单（全局快捷键被占用）"
        })
        .inner_size(1180.0, 820.0)
        .on_navigation(move |url| url.origin() == origin)
        .build()?;
    let handle = app.clone();
    main.on_window_event(move |event| {
        if matches!(event, WindowEvent::Destroyed) {
            handle.exit(0);
        }
    });

    let quick_window = WebviewWindowBuilder::new(app, "quick-add", WebviewUrl::External(quick))
        .title("快速添加任务")
        .inner_size(680.0, 88.0)
        .resizable(false)
        .always_on_top(true)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .skip_taskbar(true)
        .visible(false)
        .focused(false)
        .center()
        .on_navigation(move |url| url.origin() == quick_origin)
        .build()?;
    let handle = quick_window.clone();
    quick_window.on_window_event(move |event| match event {
        WindowEvent::Focused(false) => {
            let _ = handle.hide();
        }
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            let _ = handle.hide();
        }
        _ => {}
    });
    Ok(())
}

fn main() {
    let down = AtomicBool::new(false);
    let app = tauri::Builder::default()
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, _, event| {
                    if event.state() == ShortcutState::Released {
                        down.store(false, Ordering::Relaxed);
                        return;
                    }
                    if down.swap(true, Ordering::Relaxed) {
                        return;
                    }
                    if let Some(window) = app.get_webview_window("quick-add") {
                        if window.is_visible().unwrap_or(false) {
                            let _ = window.hide();
                        } else {
                            let _ = window.show();
                            let _ = window.set_focus();
                            let _ = window.emit("quick-add-toggle", ());
                        }
                    }
                })
                .build(),
        )
        .setup(|app| {
            let shortcut_registered = app.global_shortcut().register(GLOBAL_SHORTCUT).is_ok();
            let (server, port) = start_server(app.handle())?;
            create_windows(app.handle(), port, shortcut_registered)?;
            app.manage(std::sync::Mutex::new(Some(server)));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("滴答清单桌面版启动失败");
    app.run(|app, event| {
        if let RunEvent::Exit = event {
            if let Ok(mut child) = app.state::<std::sync::Mutex<Option<Server>>>().lock() {
                drop(child.take());
            }
        }
    });
}
