# pane-pal

A little 3D anime companion in a small always-on-top window that acts out what Claude Code is doing.

| Claude is… | She… |
|---|---|
| starting a turn | thinks, hand on chin, "…" dots |
| reading files or searching (`Read`, `Grep`, `Glob`, web) | thinks, caption says which tool |
| editing or running commands (`Edit`, `Write`, `Bash`, …) | types |
| done with a reply | talks for a few seconds |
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

The window opens by itself at session start, bottom-right of the screen. Drag it anywhere; click her for a headpat. If you close it, `/companion` brings it back. One window serves every open session.

## How it works

Mods have no DOM or WebGL, so the avatar runs in its own window: `window/main.py` opens a frameless, transparent, always-on-top pywebview window that renders the VRM live with three.js and `@pixiv/three-vrm` (procedural animation: state blending, idle fidgets, bored face, sleep, wake yawn). The mod's hooks write the current state to a small JSON file in the plugin's data folder, and the window reads it four times a second.

`viewer-src/` holds the page source; rebuild `window/viewer.js` with esbuild (`three`, `@pixiv/three-vrm`, `@pixiv/three-vrm-animation` installed):

```
npx esbuild viewer-src/main.js --bundle --format=iife --minify --outfile=window/viewer.js
```

## Credits

Avatar: a modified VRM sample model, © 2022 pixiv Inc., VRM Public License 1.0. Code: MIT.
