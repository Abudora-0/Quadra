mod catalog;
mod detect;
mod download;
mod files;
mod languages;
mod memory;
mod packs;
mod paths;
mod preview;
mod runner;
mod settings;

use tauri::{Manager, WebviewWindowBuilder};

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(runner::Runner::default())
        .manage(preview::Preview::default())
        .invoke_handler(tauri::generate_handler![
            memory::memory_mb,
            files::ensure_project,
            files::portable_path,
            files::list_tree,
            files::read_file,
            files::write_file,
            files::create_entry,
            files::rename_entry,
            files::delete_entry,
            settings::load_settings,
            settings::save_settings,
            packs::pack_overview,
            packs::detect_installs,
            packs::install_pack,
            packs::cancel_install,
            packs::remove_pack,
            packs::use_existing_install,
            packs::forget_existing_install,
            packs::set_pack_options,
            packs::set_packs_dir,
            runner::run_file,
            runner::send_input,
            runner::end_input,
            runner::stop_run,
            preview::start_preview,
            preview::open_in_browser,
        ])
        .setup(|app| {
            // The window is built here (not from the config) so WebView2 keeps its
            // cache next to the exe instead of AppData. This keeps the app portable.
            let data_dir = paths::app_dir().join("data").join("webview");

            let config = app.config().app.windows[0].clone();
            WebviewWindowBuilder::from_config(app.handle(), &config)?
                .data_directory(data_dir)
                .build()?;

            fit_to_screen(app)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("failed to start Quadra");
}

/// On small laptop screens 1280 by 800 does not fit, so open maximised instead.
fn fit_to_screen(app: &tauri::App) -> tauri::Result<()> {
    let Some(window) = app.get_webview_window("main") else {
        return Ok(());
    };
    if let Some(monitor) = window.current_monitor()? {
        let area = monitor.work_area().size;
        let size = window.outer_size()?;
        if size.width > area.width || size.height > area.height {
            window.maximize()?;
        }
    }
    Ok(())
}
