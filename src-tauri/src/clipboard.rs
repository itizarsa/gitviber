//! Files onto the pasteboard as Finder copies them, and a diff side saved as a file to copy.

use std::path::PathBuf;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

/// Pasted images, out of the repo (no git noise) and per user; a CLI may read one well after the paste.
fn paste_dir() -> Result<PathBuf, String> {
    let dir = user_temp().join("gitviber").join("paste");
    let mut builder = std::fs::DirBuilder::new();
    builder.recursive(true);
    // A screenshot can hold anything: only its owner reads it.
    std::os::unix::fs::DirBuilderExt::mode(&mut builder, 0o700);
    builder.create(&dir).map_err(|e| e.to_string())?;
    // A day is long past any CLI reading its attachment.
    let old = SystemTime::now() - Duration::from_secs(24 * 60 * 60);
    for entry in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
        let stale = entry
            .metadata()
            .and_then(|m| m.modified())
            .is_ok_and(|t| t < old);
        if stale {
            let path = entry.path();
            let _ = if path.is_dir() {
                std::fs::remove_dir_all(path)
            } else {
                std::fs::remove_file(path)
            };
        }
    }
    Ok(dir)
}

/// macOS's temp dir is the user's own; Linux's /tmp is everyone's, and the first user to paste
/// would own the folder, so there it's the session's runtime dir (or ~/.cache).
fn user_temp() -> PathBuf {
    std::env::temp_dir()
}

/// A new file in the paste folder, named `name` after a timestamp.
fn new_paste_file(name: &str) -> Result<PathBuf, String> {
    let ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis());
    let dir = paste_dir()?;
    let mut n = 0;
    loop {
        let path = dir.join(format!("{ms}-{n}-{name}"));
        if !path.exists() {
            return Ok(path);
        }
        n += 1;
    }
}

/// `bytes` saved as `name` in a folder of their own, so a copy pasted into Finder keeps the name.
pub fn save_named(name: &str, bytes: &[u8]) -> Result<String, String> {
    // Claimed by creating it: two copies in the same millisecond would both find a name free.
    let dir = loop {
        let dir = new_paste_file("copy")?;
        match std::fs::create_dir(&dir) {
            Ok(()) => break dir,
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.to_string()),
        }
    };
    let path = dir.join(name);
    std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

/// Files onto the pasteboard as Finder's ⌘C puts them, so they paste as files into Finder, Slack
/// or a terminal (which pastes their paths); an image also carries its picture for apps that
/// only take one.
pub fn copy_files(paths: Vec<String>) -> Result<(), String> {
    objc2::rc::autoreleasepool(|_| unsafe { pasteboard::write_files(&paths) })
}

mod pasteboard {
    use crate::objc::ns_string;
    use objc2::msg_send;
    use objc2::runtime::{AnyClass, AnyObject};
    use std::ffi::CString;
    use std::path::Path;

    /// Extensions NSImage reads, whose picture goes on the pasteboard next to the file.
    const IMAGES: &[&str] = &[
        "png", "jpg", "jpeg", "gif", "webp", "bmp", "tif", "tiff", "heic", "avif", "ico",
    ];

    /// One pasteboard item per file that exists: its URL, and for a single image its picture (a
    /// PNG's own bytes, another format as TIFF).
    pub unsafe fn write_files(paths: &[String]) -> Result<(), String> {
        let (
            Some(pb_class),
            Some(url_class),
            Some(item_class),
            Some(array_class),
            Some(image_class),
        ) = (
            AnyClass::get(c"NSPasteboard"),
            AnyClass::get(c"NSURL"),
            AnyClass::get(c"NSPasteboardItem"),
            AnyClass::get(c"NSMutableArray"),
            AnyClass::get(c"NSImage"),
        )
        else {
            return Err("AppKit is unavailable".into());
        };
        let items: *mut AnyObject = msg_send![array_class, array];
        // A picture goes with a single file only, as a paste into an image app takes one: every
        // image decoded here would hold the main thread.
        let picture = paths.len() == 1;
        for path in paths {
            // A deleted file's URL would paste nothing, after "copied".
            if !Path::new(path).exists() {
                continue;
            }
            let Ok(c_path) = CString::new(path.as_str()) else {
                continue;
            };
            let ns_path = ns_string(&c_path);
            let url: *mut AnyObject = msg_send![url_class, fileURLWithPath: ns_path];
            let url_string: *mut AnyObject = msg_send![url, absoluteString];
            let item: *mut AnyObject = msg_send![item_class, new];
            let _: bool =
                msg_send![item, setString: url_string, forType: ns_string(c"public.file-url")];
            let ext = Path::new(path)
                .extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            if picture && ext == "png" {
                if let Ok(png) = std::fs::read(path) {
                    let _: bool =
                        msg_send![item, setData: ns_data(&png), forType: ns_string(c"public.png")];
                }
            } else if picture && IMAGES.contains(&ext.as_str()) {
                let image: *mut AnyObject = msg_send![image_class, alloc];
                let image: *mut AnyObject = msg_send![image, initWithContentsOfFile: ns_path];
                if !image.is_null() {
                    let tiff: *mut AnyObject = msg_send![image, TIFFRepresentation];
                    if !tiff.is_null() {
                        let _: bool =
                            msg_send![item, setData: tiff, forType: ns_string(c"public.tiff")];
                    }
                    let _: () = msg_send![image, release];
                }
            }
            let _: () = msg_send![items, addObject: item];
            let _: () = msg_send![item, release];
        }
        let count: usize = msg_send![items, count];
        if count == 0 {
            return Err("Nothing to copy".into());
        }
        let pb: *mut AnyObject = msg_send![pb_class, generalPasteboard];
        let _: isize = msg_send![pb, clearContents];
        let ok: bool = msg_send![pb, writeObjects: items];
        ok.then_some(())
            .ok_or_else(|| "Could not write to the pasteboard".into())
    }

    unsafe fn ns_data(bytes: &[u8]) -> *mut AnyObject {
        let Some(cls) = AnyClass::get(c"NSData") else {
            return std::ptr::null_mut();
        };
        msg_send![cls, dataWithBytes: bytes.as_ptr().cast::<std::ffi::c_void>(), length: bytes.len()]
    }
}
