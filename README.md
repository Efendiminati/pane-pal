# pane-pal

A little 3D anime companion that lives in a side pane of the Claude Code desktop app and acts out what Claude is doing.

| Claude is… | She… |
|---|---|
| starting a turn | thinks, hand on chin, "…" dots |
| reading files or searching (`Read`, `Grep`, `Glob`, web) | thinks, caption says which tool |
| editing or running commands (`Edit`, `Write`, `Bash`, …) | types |
| done with a reply | talks for a few seconds |
| waiting on you | idles with a bored, half-lidded face |
| left alone for 3 minutes | falls asleep (Zzz) |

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

The pane opens by itself at session start. If you close it, `/companion` brings it back.

## How it works

Mods have no DOM or WebGL, so the avatar is not rendered live. Each state is one looping animated PNG (300×400, 10 fps), pre-rendered from a three.js + `@pixiv/three-vrm` scene with procedural animation. The pane only redraws when the state changes; the picture animates by itself.

The pane shows pictures on the desktop app. Terminals that can't draw images show a text caption instead.

## Credits

Avatar: a modified VRM sample model, © 2022 pixiv Inc., VRM Public License 1.0. Code: MIT.
