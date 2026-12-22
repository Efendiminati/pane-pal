"""pane-pal window: a small frameless window with a see-through background running the avatar.

Usage: pythonw main.py <state.json>
The Claude Code mod writes <state.json>; the page reads it through state() below.
Window settings live next to it in window.json. One window per machine: a second launch exits at once.
"""
import base64
import ctypes
import json
import os
import socket
import sys
import threading
import time
from ctypes import wintypes

# Speech has to start without a click on the page first.
os.environ.setdefault("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", "--autoplay-policy=no-user-gesture-required")

import webview  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
STATE = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "state.json")
SETTINGS = os.path.join(os.path.dirname(os.path.abspath(STATE)), "window.json")
PORT = int(os.environ.get("PANE_PAL_PORT", "47615"))
TITLE = os.environ.get("PANE_PAL_TITLE", "pane-pal")
W, H = 260, 360
MIN_SCALE, MAX_SCALE = 50, 250

DEFAULTS = {
    "dock": True,  # stick to the Claude desktop window when there is one
    "on_top": True,  # only when not docked
    "locked": False,
    "scale": 100,
    "opacity": 100,
    "background": "transparent",
    "speak": True,
    "voice": "",  # "" = pick an installed voice by language
    "online": False,  # Microsoft's online voices through edge-tts; sends the reply text out
    "volume": 90,
    "rate": 100,
    "x": None, "y": None,  # floating position, physical pixels
    "dock_dx": None, "dock_dy": None,  # bottom-right corner relative to Claude's
}
RANGES = {"scale": (MIN_SCALE, MAX_SCALE), "opacity": (20, 100), "volume": (0, 100), "rate": (50, 200)}
EDGE_VOICES = {"tr": "tr-TR-EmelNeural", "en": "en-US-EmmaMultilingualNeural"}

user32 = ctypes.WinDLL("user32")
dwmapi = ctypes.WinDLL("dwmapi")
kernel32 = ctypes.WinDLL("kernel32")
HWND = wintypes.HWND
user32.GetWindow.restype = user32.GetForegroundWindow.restype = user32.MonitorFromRect.restype = ctypes.c_void_p
user32.GetWindow.argtypes = [HWND, wintypes.UINT]
user32.SetWindowPos.argtypes = [HWND, HWND] + [ctypes.c_int] * 4 + [wintypes.UINT]
kernel32.OpenProcess.restype = ctypes.c_void_p
kernel32.QueryFullProcessImageNameW.argtypes = [ctypes.c_void_p, wintypes.DWORD, wintypes.LPWSTR, ctypes.c_void_p]
kernel32.CloseHandle.argtypes = [ctypes.c_void_p]
WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, HWND, wintypes.LPARAM)

GWL_EXSTYLE, WS_EX_TOPMOST, WS_EX_TOOLWINDOW, WS_EX_APPWINDOW = -20, 0x8, 0x80, 0x40000
SWP_NOSIZE, SWP_NOMOVE, SWP_NOACTIVATE = 0x1, 0x2, 0x10
HWND_TOPMOST, HWND_NOTOPMOST = -1, -2


def clean(key, value):
    """The value as stored, or None when it is not valid for this setting."""
    if key not in DEFAULTS:
        return None
    if key in RANGES:
        low, high = RANGES[key]
        try:
            return max(low, min(high, int(value)))
        except (TypeError, ValueError, OverflowError):
            return None
    if key == "background":
        return value if value in ("transparent", "dark", "light") else None
    kind = bool if isinstance(DEFAULTS[key], bool) else str if isinstance(DEFAULTS[key], str) else int
    return value if type(value) is kind else None


class Settings:
    def __init__(self):
        self.lock = threading.Lock()
        self.values = dict(DEFAULTS)
        try:
            with open(SETTINGS, encoding="utf-8") as f:
                saved = json.load(f)
        except (OSError, ValueError):
            saved = {}
        for key, value in saved.items() if isinstance(saved, dict) else ():
            if (value := clean(key, value)) is not None:
                self.values[key] = value

    def __getitem__(self, key):
        return self.values[key]

    def update(self, changes):
        with self.lock:
            self.values.update(changes)
            temp = SETTINGS + ".tmp"
            try:
                with open(temp, "w", encoding="utf-8") as f:
                    json.dump(self.values, f, indent=1)
                os.replace(temp, SETTINGS)
            except OSError:
                pass  # still applies until the window closes


def rect_of(hwnd):
    r = wintypes.RECT()
    user32.GetWindowRect(hwnd, ctypes.byref(r))
    return r


def pid_of(hwnd):
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(HWND(hwnd), ctypes.byref(pid))
    return pid.value


def exe_of(hwnd):
    handle = kernel32.OpenProcess(0x1000, False, pid_of(hwnd))  # query limited information
    if not handle:
        return ""
    try:
        name, size = ctypes.create_unicode_buffer(1024), wintypes.DWORD(1024)
        kernel32.QueryFullProcessImageNameW(handle, 0, name, ctypes.byref(size))
        return os.path.basename(name.value).lower()
    finally:
        kernel32.CloseHandle(handle)


def find_claude():
    """The Claude desktop app's main window: its largest top-level one."""
    found = []

    def visit(hwnd, _):
        name = ctypes.create_unicode_buffer(64)
        user32.GetClassNameW(hwnd, name, 64)
        if name.value == "Chrome_WidgetWin_1" and user32.IsWindowVisible(hwnd) and not user32.GetWindow(hwnd, 4):
            if exe_of(hwnd) == "claude.exe":
                r = rect_of(hwnd)
                found.append(((r.right - r.left) * (r.bottom - r.top), hwnd))
        return True

    user32.EnumWindows(WNDENUMPROC(visit), 0)
    return max(found)[1] if found else None


def is_shown(hwnd):
    cloaked = ctypes.c_int()  # set while the window is on another virtual desktop
    dwmapi.DwmGetWindowAttribute(HWND(hwnd), 14, ctypes.byref(cloaked), 4)
    return bool(user32.IsWindowVisible(hwnd)) and not user32.IsIconic(hwnd) and not cloaked.value


class Placer(threading.Thread):
    """Owns where the avatar window is: docking, dragging, size, stacking and the clear background."""

    def __init__(self, window, settings):
        super().__init__(daemon=True)
        self.window, self.settings = window, settings
        self.drag = None
        self.claude = None
        self.was_docked = False
        self.visible = True

    def clear_background(self):
        # pywebview turns on the Mica backdrop even for transparent windows (and again on a theme
        # change), which paints a solid dark rectangle. Drop it and make the whole frame glass:
        # black pixels of the form then have zero alpha, so only the avatar is visible.
        none = ctypes.c_int(1)
        dwmapi.DwmSetWindowAttribute(HWND(self.hwnd), 38, ctypes.byref(none), 4)
        dwmapi.DwmExtendFrameIntoClientArea(HWND(self.hwnd), (ctypes.c_int * 4)(-1, -1, -1, -1))

    def prepare(self):
        from System import Action
        from System.Drawing import Color
        form = self.window.native
        self.hwnd = form.Handle.ToInt64()

        def on_ui_thread():
            form.BackColor = Color.Black
            # No taskbar button: the style only takes effect on a hidden window.
            user32.ShowWindow(self.hwnd, 0)
            style = user32.GetWindowLongW(self.hwnd, GWL_EXSTYLE)
            user32.SetWindowLongW(self.hwnd, GWL_EXSTYLE, (style | WS_EX_TOOLWINDOW) & ~WS_EX_APPWINDOW)
            user32.ShowWindow(self.hwnd, 4)

        form.Invoke(Action(on_ui_thread))
        self.clear_background()

    def size(self):
        k = (user32.GetDpiForWindow(self.hwnd) or 96) / 96 * self.settings["scale"] / 100
        return round(W * k), round(H * k)

    def start_drag(self):
        if self.settings["locked"]:
            return
        p, r = wintypes.POINT(), rect_of(self.hwnd)
        user32.GetCursorPos(ctypes.byref(p))
        self.drag = (p.x - r.left, p.y - r.top)

    def find_dock(self, check):
        if not self.settings["dock"]:
            self.claude, self.was_docked = None, False
        elif self.claude and not user32.IsWindow(self.claude):
            self.claude = None
        elif check and not (self.claude and is_shown(self.claude)):
            self.claude = find_claude() or self.claude
        self.was_docked = self.was_docked or bool(self.claude)
        return self.claude

    def target(self, claude, w, h):
        """Top-left corner for the current settings."""
        s, dpi = self.settings, (user32.GetDpiForWindow(self.hwnd) or 96) / 96
        if claude:
            r = rect_of(claude)
            dx = s["dock_dx"] if s["dock_dx"] is not None else round(-24 * dpi)
            dy = s["dock_dy"] if s["dock_dy"] is not None else round(-150 * dpi)
            x = max(r.left, min(r.right - w, r.right + dx - w))
            y = max(r.top, min(r.bottom - h, r.bottom + dy - h))
            return x, y
        if s["x"] is not None and s["y"] is not None:
            spot = wintypes.RECT(s["x"], s["y"], s["x"] + w, s["y"] + h)
            if user32.MonitorFromRect(ctypes.byref(spot), 0):  # that monitor may be unplugged
                return s["x"], s["y"]
        return (user32.GetSystemMetrics(0) - w - round(24 * dpi), user32.GetSystemMetrics(1) - h - round(72 * dpi))

    def remember(self, claude):
        r = rect_of(self.hwnd)
        if claude:
            c = rect_of(claude)
            self.settings.update({"dock_dx": r.right - c.right, "dock_dy": r.bottom - c.bottom})
        else:
            self.settings.update({"x": r.left, "y": r.top})

    def stack(self, claude):
        """Docked: directly above Claude, so whatever covers Claude covers her too."""
        topmost = bool(user32.GetWindowLongW(self.hwnd, GWL_EXSTYLE) & WS_EX_TOPMOST)
        flags = SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE
        want = self.settings["on_top"]
        if claude:
            front = user32.GetForegroundWindow()
            want = bool(front) and (front == claude or pid_of(front) == os.getpid())
        if want != topmost:
            user32.SetWindowPos(self.hwnd, HWND_TOPMOST if want else HWND_NOTOPMOST, 0, 0, 0, 0, flags)
        if claude and not want:
            above = user32.GetWindow(claude, 3)
            if above and above != self.hwnd and not user32.GetWindowLongW(above, GWL_EXSTYLE) & WS_EX_TOPMOST:
                user32.SetWindowPos(self.hwnd, above, 0, 0, 0, 0, flags)

    def step(self, slow):
        if slow:
            self.clear_background()
        claude = self.find_dock(slow)
        if self.was_docked and not claude:
            self.window.destroy()  # Claude was closed; the next session opens her again
            return False
        shown = not claude or is_shown(claude)
        if shown != self.visible:
            self.visible = shown
            user32.ShowWindow(self.hwnd, 4 if shown else 0)
        if not shown:
            return True
        w, h = self.size()
        if self.drag:
            if (user32.GetAsyncKeyState(1) | user32.GetAsyncKeyState(2)) & 0x8000:
                p = wintypes.POINT()
                user32.GetCursorPos(ctypes.byref(p))
                x, y = p.x - self.drag[0], p.y - self.drag[1]
            else:
                self.drag = None
                self.remember(claude)
                x, y = self.target(claude, w, h)
        else:
            x, y = self.target(claude, w, h)
        r = rect_of(self.hwnd)
        if (r.left, r.top, r.right, r.bottom) != (x, y, x + w, y + h):
            user32.SetWindowPos(self.hwnd, None, x, y, w, h, 0x4 | SWP_NOACTIVATE)
        self.stack(claude)
        return True

    def run(self):
        self.prepare()
        tick = 0
        while self.step(tick % 60 == 0):
            tick += 1
            time.sleep(1 / 60 if self.drag else 1 / 30)


class Api:
    """What the pages can call. Underscored names stay private to Python."""

    def __init__(self, settings):
        self._settings = settings
        self._placer = None
        self._panel = None
        self._note = ""

    def state(self):
        try:
            with open(STATE, encoding="utf-8") as f:
                state = json.load(f)
        except (OSError, ValueError):
            state = {}
        return json.dumps({**state, "settings": self._settings.values})

    def settings(self):
        try:
            import edge_tts  # noqa: F401
            online = True
        except ImportError:
            online = False
        return json.dumps({**self._settings.values, "online_ready": online, "note": self._note})

    def set(self, key, value):
        if (value := clean(key, value)) is not None:
            self._settings.update({key: value})

    def zoom(self, step):
        self.set("scale", self._settings["scale"] + (5 if step > 0 else -5))

    def reset_place(self):
        self._settings.update({k: DEFAULTS[k] for k in ("x", "y", "dock_dx", "dock_dy", "scale")})

    def drag(self):
        self._placer.start_drag()

    def note(self, text):
        self._note = str(text)[:200]

    def tts(self, text, lang):
        """MP3 of the text as base64, or "" when the online voice cannot be used."""
        if not self._settings["online"]:
            return ""
        try:
            import asyncio
            import edge_tts

            async def collect():
                voice = EDGE_VOICES.get(lang, EDGE_VOICES["en"])
                return b"".join([c["data"] async for c in edge_tts.Communicate(text, voice).stream() if c["type"] == "audio"])

            return base64.b64encode(asyncio.run(asyncio.wait_for(collect(), 20))).decode()
        except Exception as err:
            self._note = f"Online voice failed: {err}"[:200]
            return ""

    def open_settings(self):
        if self._panel:
            self._panel.restore()
            self._panel.show()
            return
        self._panel = webview.create_window(
            f"{TITLE} settings", os.path.join(HERE, "settings.html"), js_api=self,
            width=380, height=640, on_top=True, background_color="#17171c",
        )

        def closed():
            self._panel = None

        self._panel.events.closed += closed

    def close(self):
        for window in list(webview.windows):
            window.destroy()


def main():
    guard = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        guard.bind(("127.0.0.1", PORT))  # single instance
    except OSError:
        return
    settings = Settings()
    api = Api(settings)
    window = webview.create_window(
        TITLE, os.path.join(HERE, "index.html"), js_api=api,
        width=W, height=H, frameless=True, easy_drag=False,
        min_size=(100, 100), on_top=True, transparent=True, focus=False,
    )
    api._placer = Placer(window, settings)
    window.events.shown += api._placer.start
    window.events.closed += api.close  # the settings window must not outlive her
    webview.start(http_server=True)


if __name__ == "__main__":
    main()
