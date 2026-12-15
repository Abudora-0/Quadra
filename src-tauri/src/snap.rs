//! Windows 11 offers its snap layouts only where a window says "this is the maximize
//! button". The web view takes all mouse input, so an invisible child window sits
//! on top of our own button and says so.

use std::sync::atomic::{AtomicBool, AtomicPtr, Ordering};
use std::sync::OnceLock;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};
use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{TrackMouseEvent, TME_LEAVE, TME_NONCLIENT, TRACKMOUSEEVENT};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, GetParent, IsZoomed, PostMessageW, RegisterClassW, SetWindowPos, HTMAXBUTTON,
    HWND_TOP, SC_MAXIMIZE, SC_RESTORE, SWP_NOACTIVATE, SWP_SHOWWINDOW, WM_NCHITTEST,
    WM_NCLBUTTONDBLCLK, WM_NCLBUTTONDOWN, WM_NCLBUTTONUP, WM_NCMOUSELEAVE, WM_NCMOUSEMOVE, WM_SYSCOMMAND, WNDCLASSW,
    WS_CHILD, WS_EX_NOREDIRECTIONBITMAP,
};

/// Sent to the page so the button can light up, as it no longer sees the mouse itself
const HOVER: &str = "maximize-hover";

static APP: OnceLock<AppHandle> = OnceLock::new();
static BUTTON: AtomicPtr<core::ffi::c_void> = AtomicPtr::new(std::ptr::null_mut());
static HOVERED: AtomicBool = AtomicBool::new(false);

/// Put the invisible window over the maximize button. Sizes are in screen pixels.
/// Not async, so it runs on the thread that owns the window.
#[tauri::command]
pub fn place_maximize_button(window: WebviewWindow, x: i32, y: i32, width: i32, height: i32) -> Result<(), String> {
    let parent = window.hwnd().map_err(|error| error.to_string())?.0 as HWND;
    APP.get_or_init(|| window.app_handle().clone());
    let mut button = BUTTON.load(Ordering::Relaxed);
    if button.is_null() {
        button = create(parent).ok_or("Windows could not prepare the maximize button.")?;
        BUTTON.store(button, Ordering::Relaxed);
    }
    // SAFETY: the window was made by this thread and lives as long as its parent
    unsafe { SetWindowPos(button, HWND_TOP, x, y, width, height, SWP_NOACTIVATE | SWP_SHOWWINDOW) };
    Ok(())
}

fn create(parent: HWND) -> Option<HWND> {
    let name: Vec<u16> = "QuadraMaximize\0".encode_utf16().collect();
    // SAFETY: the class name ends in a zero and outlives both calls, and the
    // procedure has the signature Windows expects
    unsafe {
        let instance = GetModuleHandleW(std::ptr::null());
        let mut class: WNDCLASSW = std::mem::zeroed();
        class.lpfnWndProc = Some(procedure);
        class.hInstance = instance;
        class.lpszClassName = name.as_ptr();
        RegisterClassW(&class);
        // With no bitmap of its own the window draws nothing, yet still takes the mouse
        let window = CreateWindowExW(
            WS_EX_NOREDIRECTIONBITMAP,
            name.as_ptr(),
            std::ptr::null(),
            WS_CHILD,
            0,
            0,
            0,
            0,
            parent,
            std::ptr::null_mut(),
            instance,
            std::ptr::null(),
        );
        (!window.is_null()).then_some(window)
    }
}

fn hover(on: bool) {
    if HOVERED.swap(on, Ordering::Relaxed) != on {
        if let Some(app) = APP.get() {
            let _ = app.emit(HOVER, on);
        }
    }
}

unsafe extern "system" fn procedure(window: HWND, message: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    match message {
        WM_NCHITTEST => HTMAXBUTTON as LRESULT,
        WM_NCMOUSEMOVE => {
            hover(true);
            let mut track = TRACKMOUSEEVENT {
                cbSize: size_of::<TRACKMOUSEEVENT>() as u32,
                dwFlags: TME_LEAVE | TME_NONCLIENT,
                hwndTrack: window,
                dwHoverTime: 0,
            };
            TrackMouseEvent(&mut track);
            DefWindowProcW(window, message, wparam, lparam)
        }
        WM_NCMOUSELEAVE => {
            hover(false);
            0
        }
        // The default handling would draw an old style button and take the mouse
        WM_NCLBUTTONDOWN | WM_NCLBUTTONDBLCLK => 0,
        WM_NCLBUTTONUP => {
            let parent = GetParent(window);
            let command = if IsZoomed(parent) != 0 { SC_RESTORE } else { SC_MAXIMIZE };
            PostMessageW(parent, WM_SYSCOMMAND, command as WPARAM, 0);
            hover(false);
            0
        }
        _ => DefWindowProcW(window, message, wparam, lparam),
    }
}
