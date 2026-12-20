"""pane-pal window: a small always-on-top, frameless, transparent window running the avatar.

Usage: pythonw main.py <state.json>
The Claude Code mod writes <state.json>; the page reads it through state() below.
One window per machine: a second launch exits at once.
"""
import os
import socket
import sys

import webview

HERE = os.path.dirname(os.path.abspath(__file__))
STATE = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "state.json")
W, H = 260, 360


class Api:
    def state(self):
        try:
            with open(STATE, encoding="utf-8") as f:
                return f.read()
        except OSError:
            return "{}"


def main():
    guard = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        guard.bind(("127.0.0.1", 47615))  # single instance
    except OSError:
        return
    x = y = None
    try:
        import ctypes
        user32 = ctypes.windll.user32
        x = user32.GetSystemMetrics(0) - W - 24
        y = user32.GetSystemMetrics(1) - H - 72
    except Exception:
        pass
    webview.create_window(
        "pane-pal", os.path.join(HERE, "index.html"), js_api=Api(),
        width=W, height=H, x=x, y=y, frameless=True, easy_drag=True,
        on_top=True, transparent=True, resizable=True,
    )
    webview.start(http_server=True)


if __name__ == "__main__":
    main()
