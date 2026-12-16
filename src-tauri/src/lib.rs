mod catalog;
mod data;
mod detect;
mod download;
mod files;
mod debug;
mod extensions;
mod git;
mod languages;
mod mariadb;
mod memory;
mod mongo;
mod mongo_script;
mod mssql;
mod npm;
mod packs;
mod paths;
mod preview;
mod runner;
mod check;
mod search;
mod terminal;
mod settings;
mod snap;
mod sql;
mod sqlite;
mod startup;
mod update;

use std::thread;
use std::time::Duration;
use tauri::{Manager, RunEvent, WebviewWindowBuilder};

pub fn run() {
    if !startup::ready() {
        return;
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(runner::Runner::default())
        .manage(terminal::Terminal::default())
        .manage(preview::Preview::default())
        .manage(data::Data::default())
        .manage(mariadb::MariaDb::default())
        .manage(mongo::MongoDb::default())
        .manage(mssql::Mssql::default())
        .invoke_handler(tauri::generate_handler![
            memory::memory_mb,
            files::ensure_project,
            files::portable_path,
            files::list_tree,
            files::read_file,
            files::write_file,
            files::create_entry,
            files::save_export,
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
            npm::missing_packages,
            git::git_status,
            git::git_init,
            git::git_diff,
            git::git_stage,
            git::git_discard,
            git::git_commit,
            git::git_identity,
            git::git_log,
            git::git_show,
            git::git_branches,
            git::git_switch,
            git::git_sync,
            git::git_stash_list,
            git::git_stash_push,
            git::git_stash_apply,
            git::git_stash_drop,
            git::git_merge,
            git::git_merge_abort,
            git::git_conflict_text,
            git::git_resolve,
            git::git_clone,
            runner::send_input,
            runner::end_input,
            runner::stop_run,
            terminal::terminal_cd,
            terminal::terminal_run,
            terminal::terminal_input,
            terminal::terminal_end_input,
            terminal::terminal_stop,
            runner::debug_step,
            extensions::list_extensions,
            extensions::set_extension,
            extensions::open_extensions,
            runner::debug_breakpoints,
            preview::start_preview,
            preview::open_in_browser,
            check::check_run,
            search::search_files,
            update::check_update,
            update::open_release_page,
            data::db_run,
            data::db_import,
            data::db_cancel,
            data::db_status,
            data::db_databases,
            data::db_create,
            data::db_schema,
            data::db_practice,
            data::db_export,
            mongo::mongo_run,
            mongo::mongo_browse,
            mongo::mongo_practice,
            mongo::mongo_export,
            mssql::mssql_connect,
            mssql::mssql_disconnect,
            snap::place_maximize_button,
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

            let handle = app.handle().clone();
            thread::spawn(move || loop {
                thread::sleep(Duration::from_secs(20));
                // A running program may be connected to either of them
                if handle.state::<runner::Runner>().child_pid().is_some() {
                    continue;
                }
                handle.state::<mariadb::MariaDb>().sleep_if_idle();
                handle.state::<mongo::MongoDb>().sleep_if_idle();
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .unwrap_or_else(|error| {
            startup::tell(&format!("Quadra could not start.\n\n{error}"));
            std::process::exit(1)
        })
        .run(|app, event| {
            if let RunEvent::Exit = event {
                app.state::<mariadb::MariaDb>().stop();
                app.state::<mongo::MongoDb>().stop();
            }
        });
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
