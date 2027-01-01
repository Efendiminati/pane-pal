# pane-pal

A little 3D anime companion for [Claude Code](https://code.claude.com). She sits on the Claude window with a see-through background, acts out what Claude is doing and reads its replies aloud. In a terminal you get Claude's little creature, or her drawn with text characters.

![Her in the desktop app: waiting, reading a book, typing, shaking her head at a failed command, cheering and giving a thumbs up](docs/desktop.gif)

```
/plugin install pane-pal --marketplace Efendiminati/pane-pal
```

| Claude is… | She… |
|---|---|
| opened | waves, once; further sessions get no wave |
| getting your message | nods |
| woken by a finished background task | perks up and looks over |
| starting a turn | thinks, hand on chin, "…" dots |
| in plan mode | writes on a clipboard, pencil to her chin when she ponders |
| reading or searching files (`Read`, `Grep`, `Glob`, …) | reads a book |
| searching the web | shades her eyes and looks into the distance |
| editing or running commands (`Edit`, `Write`, `Bash`, …) | types |
| still running the same command after 20 seconds | waits with crossed arms and checks her wrist |
| running subagents | hands out sheets of paper, until the last one is done |
| compacting the conversation | squeezes a big ball of paper until it is tiny |
| done with a reply | reads the reply aloud (or just talks for a few seconds with reading off) |
| asking for an approval or an answer | listens: leans in, hands together, a small smile |
| writing lol, lmao or haha | chuckles at a lol and laughs out loud at an lmao instead of reading the word |
| giving good news | cheers |
| apologizing | bows |
| idle | gets a bored, half-lidded face |
| left alone for 3 minutes | falls asleep (Zzz) |
| up between midnight and 6 | tired: a faint sleepy smile, heavy eyes with soft shadows under them, slumped shoulders, yawns, nods off for a moment |
| hitting a failed command | shakes her head and looks sad for a moment |
| told "no" at an approval | shrugs |
| stopped by you | startles, hands up |
| cut off by an error | slumps |
| done with the session | waves goodbye |

What a subagent does is ignored, only that it is at work shows; the main conversation moves her. The mod only observes tool calls and never blocks one.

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

In the desktop app the window opens by itself at session start. The small "panepal" button under the message box turns her off and on (dim while she is hidden); hidden, she stays away in new sessions too. `/companion` also brings her back. One window serves every open session: she acts out the busy one you started last. Runs without a screen, such as `claude -p`, neither open her nor get read aloud. A newer version replaces the one that is open.

## In the terminal

![Her terminal version waiting, reading, typing, looking sad and sleeping](docs/terminal.gif)

*`/companion girl`*

There she is drawn with text characters instead, and moves with the same moods, only fewer of them: reading, searching and planning look like thinking, the other work like typing, and there are no gestures. `/companion` picks what a terminal session shows, and the choice is remembered:

| Command | What you get |
|---|---|
| `/companion creature` (default) | Claude's little creature above the prompt: strolls, looks around, types, jumps, sleeps; left idle it builds a snowman, grows a flower, plays ball or meets a butterfly |
| `/companion girl` | her, in colored characters, full size at the bottom right; the chat wraps before it reaches her |
| `/companion girl through` | the same, but the chat keeps its full width and runs through her. `/companion girl beside` goes back; the choice is remembered |
| `/companion window` | the 3D window, with voice |
| `/companion off` | nothing |

In a terminal under 107 columns, or in a reply with a table too wide for the room left, the text runs through her either way.

The characters are silent; reading aloud needs the window. The creature needs no Python.

Her frames in `ascii/girl.json` are made from pictures of the 3D avatar by `tools/ascii_girl.py`, so they show the bundled model (her first version), not one you added. To see your own model in characters, turn on "Terminal look" on the Look page of the window's settings: it draws the live window that way.

![The window in 3D and with the terminal look](docs/terminal-look.png)

## Using it

![Her first version and the current one](docs/v2.png)

*Left: her first version. Right: v2, the default since 0.13. The Avatar page switches between them.*

- **Drag** her anywhere, **scroll** over her to resize, **click** her for a headpat (this also stops her reading).
- **Shift + drag** turns the camera around her, **Ctrl + scroll** moves it closer or further.
- **Right-click** her for settings. Changes show at once; double-click a slider for its default.
- **She tells you when a chat that you are not looking at is done, needs your OK or asks you something** (Claude desktop app on Windows): thumbs up for done, a raised finger for an OK, an open hand for a question, and she shows its name. While a chat waits for an answer she does it again every 11 seconds; a click on her opens it. In another program she comes to the corner of the screen for it, not over a full-screen game. While she has news she stays put and catches the click, whatever "Mouse over her" says. "Tell me when a chat I am not looking at is done or needs me" on the Window page turns it off; the app's own banners have their switches in Claude's Settings → Notifications. With those off, "While she is closed, a Windows notification tells it" covers the times she is not there.
- In the way? "Mouse over her" on the Window page has her **turn see-through** or **duck until only her eyes peek over the edge** while the mouse is on her, and clicks go to what is behind, also in the empty space around her. Hold **Ctrl** over her to click, drag or right-click her then.

| Page | What you can change |
|---|---|
| Window | attach to Claude, on top, lock, exact position, width, height, size, opacity, what she does when the mouse is over her, background |
| Avatar | her current or first version, or add your own `.vrm` models and switch between them |
| Look | her outfit (the current one, the all-black one of her first version, or a Santa hat with a red jumper and striped tights), blush, lipstick and the cross on her necklace on or off, the terminal look and how fine it is, tint each material, show or hide each part, saved per model |
| Camera | distance, height, sideways, turn, tilt, field of view |
| Light | ready-made lighting (studio, soft, sunset, moonlight, neon, dramatic), brightness, then color, strength and direction of the main light, the light from behind and the light all around |
| Motion | breathing, blinking, fidgets, a switch for each move, sleep, tired nights, effects, resting face, gestures, your own `.vrma` animations |
| Voice | what is read, language, voices, volume, speed, pitch |
| Lips | openness, opening and closing speed, smoothing, silence gate, widest mouth |
| Emotions | faces picked from the words of each reply, or by a local Ollama model |

With the Claude desktop app she is attached to its window: she moves, minimizes and closes with it. Opened from a terminal, or with that setting off, she floats on the desktop.

### Voice

Replies are read with the voices installed in Windows, matched to the language of each sentence (English or Turkish); code blocks, tables and links are skipped. A sentence whose language has no installed voice is skipped, and the settings window says so. A new prompt cuts the reading short.

With several chats open, their replies are read one after the other. A new prompt takes back only its own chat's reply; a click on her quiets them all.

For better voices that stay on your computer, run `python -m pip install supertonic` and turn on "Use Supertonic voices". That downloads the [Supertonic 3](https://huggingface.co/Supertone/supertonic-3) model once (about 400 MB, OpenRAIL license); it has ten voices and speaks Turkish and English.

Azelma, a voice of Kyutai's [Pocket TTS](https://github.com/kyutai-labs/pocket-tts), speaks both languages on your computer too. Put the `pocket-tts` program on your PATH (with [Hermes Avatar](https://github.com/Efendiminati/hermes-avatar) installed, its copy is found) and turn on "Use azelma". Turkish comes from a [community model](https://huggingface.co/alperiox/pocket-tts-turkish). Each language runs as a small local server, on ports 8766 and 8767, that ends with her window; the first sentence waits a few seconds for it.

In English she says and laughs a sentence in one breath if [Chatterbox](https://github.com/resemble-ai/chatterbox) Turbo is installed in `~/MoneyPrinterTurbo/.venv-chatterbox` and its model is already downloaded. It starts with her first English reply, needs about 45 seconds and 2 to 3 GB of graphics memory, and ends after half an hour of silence. Until it is ready, and in Turkish, a recorded laugh is blended into the sentence.

Microsoft's online voices are the other choice: run `python -m pip install edge-tts` and turn on "Use Microsoft online voices". This is off by default because it sends the text of each reply to Microsoft.

### Emotions and what she reads

She picks a face for each reply from key words in it (Turkish and English), so nothing extra is needed.

The Voice page sets what she reads:

- **A short retelling** (default): Claude Haiku says a long reply in a few spoken sentences and picks her face; the details stay on screen for you to read. Each one is a small request on your Claude plan, made only while the window is open and reading is on. Short replies are read as they are. With [Ollama](https://ollama.com) running, a local model can do this instead.
- **The first two sentences**, or **the whole reply**: no extra request.

## How it works

Mods have no DOM or WebGL, so the avatar runs in its own window: `window/main.py` opens a frameless, transparent pywebview window that renders the VRM live with three.js and `@pixiv/three-vrm` (procedural animation: spring-blended states, resting poses, idle moves, bored face, sleep, optional wake yawn). The mod's hooks write the current state and the last reply to a small JSON file in the plugin's data folder, one per session, and the window reads them four times a second. Settings are kept beside it in `window.json`, uploaded models and animations in `models/` and `animations/`; the window serves those to its own pages on a loopback port behind a random path.

`viewer-src/` holds the page source; rebuild `window/viewer.js` with esbuild (`three`, `@pixiv/three-vrm`, `@pixiv/three-vrm-animation` installed):

```
npx esbuild viewer-src/main.js --bundle --format=iife --minify --outfile=window/viewer.js
```

`tools/build_model.py` makes `window/model-v2.vrm` from pixiv's sample model: it repaints the textures at full size, rounds her clothes and adds the choker and the swinging cross. The download and the command are at the top of the file.

## What it runs, stores and sends

- **Runs:** `pythonw window/main.py`, the avatar window, at session start in the desktop app. In a terminal, only if you pick `/companion window` (the choice is remembered); the characters start no process.
- **Stores:** the current state and the last reply of each session in `state-<id>.json` (removed after a day without use), plus your settings and any avatars or animations you add, all in the plugin's data folder on your computer.
- **Sends to Claude:** with "A short retelling" on (the default), long replies go to Claude Haiku through Claude Code, on your own plan.
- **Sends to Microsoft:** the text it reads aloud, only if you install `edge-tts` and turn on "Use Microsoft online voices".
- **Downloads from Hugging Face:** the Supertonic model, once, only if you install `supertonic` and turn on "Use Supertonic voices"; azelma's models, once, only if you turn on "Use azelma". No text is sent.
- **Ollama:** when used, only the copy on your own computer (`127.0.0.1:11434`).
- **Local ports:** the window listens on `127.0.0.1` only, to serve its own files and to keep a single window open.

It has no analytics and never blocks a tool call.

## Credits

Avatar (both versions): a modified VRM sample model, © 2022 pixiv Inc., VRM Public License 1.0. Code: MIT.
