//! RAM used by Quadra and every process it started (WebView2 runs several).

use std::mem::{size_of, zeroed};
use crate::runner::Runner;
use tauri::State;
use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows_sys::Win32::System::ProcessStatus::{
    GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS, PROCESS_MEMORY_COUNTERS_EX2,
};
use windows_sys::Win32::System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};

#[tauri::command]
pub fn memory_mb(runner: State<'_, Runner>) -> u64 {
    let tree = process_tree(runner.child_pid());
    let bytes: usize = tree.into_iter().map(private_bytes).sum();
    (bytes / (1024 * 1024)) as u64
}

/// This process id plus all of its descendants, except the user's own program.
fn process_tree(skip: Option<u32>) -> Vec<u32> {
    let mut all = Vec::new();
    // SAFETY: the snapshot handle is checked and closed, and dwSize is set as the API requires.
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snapshot != INVALID_HANDLE_VALUE {
            let mut entry: PROCESSENTRY32W = zeroed();
            entry.dwSize = size_of::<PROCESSENTRY32W>() as u32;
            let mut more = Process32FirstW(snapshot, &mut entry);
            while more != 0 {
                all.push((entry.th32ProcessID, entry.th32ParentProcessID));
                more = Process32NextW(snapshot, &mut entry);
            }
            CloseHandle(snapshot);
        }
    }

    let mut tree = vec![std::process::id()];
    let mut i = 0;
    while i < tree.len() {
        let parent = tree[i];
        for &(pid, ppid) in &all {
            if ppid == parent && Some(pid) != skip && !tree.contains(&pid) {
                tree.push(pid);
            }
        }
        i += 1;
    }
    tree
}

/// Private working set, the number Task Manager shows as "Memory".
fn private_bytes(pid: u32) -> usize {
    // SAFETY: the handle is checked and closed, and the struct size is passed with it.
    unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if process.is_null() {
            return 0;
        }
        let mut counters: PROCESS_MEMORY_COUNTERS_EX2 = zeroed();
        let out = (&mut counters as *mut PROCESS_MEMORY_COUNTERS_EX2).cast();
        let ex2 = size_of::<PROCESS_MEMORY_COUNTERS_EX2>() as u32;
        let bytes = if GetProcessMemoryInfo(process, out, ex2) != 0 {
            counters.PrivateWorkingSetSize
        } else {
            // Older Windows 10 builds only know the basic struct
            let basic = size_of::<PROCESS_MEMORY_COUNTERS>() as u32;
            if GetProcessMemoryInfo(process, out, basic) != 0 {
                counters.WorkingSetSize
            } else {
                0
            }
        };
        CloseHandle(process);
        bytes
    }
}
