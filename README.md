# pane-pal

A little 3D anime companion who sits on the Claude window with a see-through background, acts out what Claude Code is doing and reads its replies aloud.

| Claude is… | She… |
|---|---|
| starting a turn | thinks, hand on chin, "…" dots |
| reading files or searching (`Read`, `Grep`, `Glob`, web) | thinks |
| editing or running commands (`Edit`, `Write`, `Bash`, …) | types |
| done with a reply | reads the reply aloud (or just talks for a few seconds with reading off) |
| waiting on you | idles with a bored, half-lidded face |
| left alone for 3 minutes | falls asleep (Zzz) |
| hitting a failed command | looks sad for a moment |

Subagent activity is ignored; only the main conversation moves her. The mod only observes tool calls and never blocks one.

## Install

At the prompt of a terminal session:

```
/plugin install pane-pal --marketplace Efendiminati/pane-pal
```

Answer `y` to add the marketplace, then pick a scope (user scope is first; press Enter).

From a shell:

```
claude plugin install pane-pal --marketplace Efendiminati/pane-pal
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `Efendiminati/pane-pal`, then Add plugin.

Requirements (Windows): Python 3 with `pywebview` (`python -m pip install pywebview`) and the Microsoft Edge WebView2 runtime, which ships with Windows 11.

The window opens by itself at session start. If you close it, `/companion` brings it back. One window serves every open session.

## Using it

- **Drag** her anywhere, **scroll** over her to resize, **click** her for a headpat (this also stops her reading).
- **Right-click** her for settings: attach to the Claude window, always on top, lock position, size, opacity, background, voice, volume and speed.

With the Claude desktop app she is attached to its window: she moves, minimizes and closes with it. In a terminal, or with that setting off, she floats on the desktop.

### Voice

Replies are read with the voices installed in Windows, matched to the language of each sentence (English or Turkish); code blocks, tables and links are skipped. A sentence whose language has no installed voice is skipped, and the settings window says so. A new prompt cuts the reading short.

For better voices, run `python -m pip install edge-tts` and turn on "Use Microsoft online voices". This is off by default because it sends the text of each reply to Microsoft.

## How it works

Mods have no DOM or WebGL, so the avatar runs in its own window: `window/main.py` opens a frameless, transparent pywebview window that renders the VRM live with three.js and `@pixiv/three-vrm` (procedural animation: state blending, idle fidgets, bored face, sleep, wake yawn). The mod's hooks write the current state and the last reply to a small JSON file in the plugin's data folder, and the window reads it four times a second. Window settings are kept beside it in `window.json`.

`viewer-src/` holds the page source; rebuild `window/viewer.js` with esbuild (`three`, `@pixiv/three-vrm`, `@pixiv/three-vrm-animation` installed):

```
npx esbuild viewer-src/main.js --bundle --format=iife --minify --outfile=window/viewer.js
```

## Credits

Avatar: a modified VRM sample model, © 2022 pixiv Inc., VRM Public License 1.0. Code: MIT.
