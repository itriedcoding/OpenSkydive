# OpenSkydive

**An open source, voice- and text-controlled computer-use agent, inspired by OpenAI's Skydive.**

OpenSkydive watches the screen, answers questions, draws on top of apps, and takes mouse and keyboard actions for you. It runs in two ways:

- **Demo workspace** — a safe desktop in the browser with Notes, Files, Browser, Sheets, Calendar, and Mail. No API key and no install beyond Node.js. Nothing touches your real computer.
- **This computer** — real desktop control through a small local Python bridge and an OpenAI-compatible vision planner. You see a live mirror of your screen and can pause or take over at any time.

On macOS 13 or newer, the optional [menu-bar app](#macos-menu-bar-app) wraps the web app, starts the server and bridge for you, and adds a system-wide shortcut.

> OpenSkydive is an independent project. It is not affiliated with, sponsored by, or endorsed by OpenAI. "Skydive" is used only to describe the kind of tool this project is designed to match.

![OpenSkydive demo workspace](docs/screenshots/hero.png)

## Screenshots

| Demo workspace | Guidance overlay |
| --- | --- |
| ![OpenSkydive demo workspace with the control panel, Notes and Calendar](docs/screenshots/hero.png) | ![OpenSkydive circling the New note button with a label](docs/screenshots/guidance.png) |
| **Review before a risky action** | **Automatic pause when you take over** |
| ![Email send waiting for approval, with the draft shown in the review card](docs/screenshots/review.png) | ![Agent paused because the pointer moved onto the desktop](docs/screenshots/takeover.png) |
| **Editing a spreadsheet cell** | **Voice mode** |
| ![The agent typed Launch budget into cell A1 of the demo spreadsheet](docs/screenshots/sheets.png) | ![Voice mode listening, with the spoken reply and the new note](docs/screenshots/voice.png) |
| **Settings and overlay style** | **This computer setup** |
| ![Settings for shortcut, speeds, custom instructions, accent, panel theme and memory](docs/screenshots/settings.png) | ![The three-step setup screen for real desktop control](docs/screenshots/setup.png) |

The panel can also be minimized to a small pill. The demo desktop stays usable while the panel is closed.

![Demo workspace with the panel minimized](docs/screenshots/minimized.png)

## Feature map

The table compares the core capabilities of OpenAI's Skydive with what OpenSkydive implements. See [Differences from OpenAI Skydive](#differences-from-openai-skydive) for the honest limits.

| Capability | OpenAI Skydive | OpenSkydive |
| --- | --- | --- |
| Voice and text control | Yes | **Yes.** Type in the panel, or use Voice mode with browser speech recognition. Spoken replies are optional. `Cmd/Ctrl+D` switches between Type and Voice. |
| Live screen awareness | Yes | **Yes.** In the demo, the agent reads a live snapshot of visible apps and controls. In This computer, the bridge captures the screen and the planner receives the latest screenshot. |
| Mouse and keyboard actions | Yes | **Yes.** Click, double-click, right-click, type, key combinations, scroll, drag, move, and wait. Works in the demo and on the real desktop. |
| On-screen answers and drawings | Yes | **Yes.** Circles, boxes, arrows, text labels, and freehand marks. Individual marks can be removed. Overlay color follows the selected accent. |
| Real-time steering | Yes | **Partly.** New instructions sent while a task runs are queued and applied after the current step. You can also pause and take over at any time. |
| Stop controls | Yes | **Yes.** Use the Stop button or press `Esc` twice. An action already in progress can finish before the loop exits. |
| Pause and user takeover | Yes | **Yes.** Moving the pointer onto the demo desktop or the live mirror pauses the agent. Press **Resume agent** to continue. |
| Risky-action review | Yes | **Yes.** Sending or deleting waits for **Approve** or **Skip**. A skipped action is not retried. The email review card shows the recipient, subject, and message. |
| Start and control the overlay | App icon, dock, menu bar, shortcut | **Yes, with the optional macOS menu-bar app.** It adds a menu-bar item, a panel window, and a system-wide shortcut. In a plain browser, click the panel or its minimized pill, or use the in-app shortcut. A web app manifest lets browsers that support installing web apps open it in its own window. |
| Move, minimize, and restore the overlay | Yes | **Yes.** Drag the panel header, double-click the header to center it, minimize it to a pill, and click the pill or press the shortcut to reopen it. |
| Overlay look and customization | Yes | **Yes.** Four accent colors (Sky, Mint, Amber, Rose) and three panel themes (Midnight, Graphite, Daylight). You can also ask in plain language, for example "change the overlay to daylight with rose accent". |
| Custom instructions | Yes | **Yes.** Add working preferences in Settings. Safety review rules always win. |
| Action speed and model speed | Yes | **Yes.** Action speed: Deliberate, Balanced, or Fast. Model speed: Default or Fastest (uses `OPENAI_FAST_MODEL` when set). |
| Keyboard shortcut customization | Yes | **Yes.** Five in-app presets for opening and minimizing the panel work while the OpenSkydive tab or installed app is focused. On macOS, the menu-bar app adds a system-wide shortcut (default `⌥⌘O`) with four presets. Windows and Linux have no system-wide shortcut. |
| Voice mute and unmute | Yes | **Yes.** Mute or unmute the microphone in Voice mode. |
| Memory reset | Yes | **Yes.** Settings → **Reset memory** clears the activity log and planner history. Usage counters stay. |
| Screen and microphone permissions | Yes | **Yes, through the browser and OS.** The browser asks for microphone access for voice. On macOS, the bridge needs Screen Recording and Accessibility permission. |
| Privacy: frames and audio are not stored | Yes | **Yes.** Screen frames and voice audio are not written to disk. Frames exist in memory for the current step. Demo data stays in this browser tab. |

## Quick start

Requirements: **Node.js 20 or newer** and npm.

```bash
git clone https://github.com/itriedcoding/OpenSkydive.git
cd OpenSkydive
npm install
npm run build
npm start
```

Open <http://localhost:3000>.

To try the demo workspace, no API key is needed. The built-in demo planner handles these commands:

- `Take a note called Launch day`
- `Plan a launch review on Dec 22 at 10:00 and add it to my calendar`
- `Where do I add a new note?` — the agent circles the control instead of clicking it
- `Open the browser and search for Skydive`
- `Set cell A1 to Launch budget`
- `Send an email to Maya about the launch saying we go live at 10` — opens a review before sending
- `Open Trip plan.txt` or `Delete Welcome.md` — deleting opens a review
- `Change the overlay to daylight with rose accent` or `Clear the overlay`

The demo planner is rule-based and works offline. For open-ended tasks, connect an AI planner (next section). Real desktop control always needs an AI planner.

### Development mode

```bash
npm run dev
```

This starts Vite on <http://localhost:3000> and the API server on port `8787`. Vite forwards `/api` to the API server.

### Checks

```bash
npm run check
```

This runs the TypeScript check, 50 server tests, and a production build.

## Connect an AI planner

Copy `.env.example` to `.env` and fill in one of these options:

```dotenv
# Option A: OpenAI or another hosted OpenAI-compatible endpoint
OPENAI_API_KEY=your_key_here
OPENAI_MODEL=gpt-4.1-mini
OPENAI_FAST_MODEL=

# Option B: a local OpenAI-compatible endpoint (no API key needed for a custom base URL)
OPENAI_BASE_URL=http://localhost:11434/v1
OPENAI_MODEL=qwen2.5vl:7b
```

Restart the server after you change `.env`. The top bar shows **Built-in demo planner** or the active model.

| Variable | Purpose |
| --- | --- |
| `OPENAI_API_KEY` | API key for the planner. Leave empty to use the built-in demo planner on the demo desktop. |
| `OPENAI_MODEL` | Vision-capable chat completions model. Default: `gpt-4.1-mini`. |
| `OPENAI_FAST_MODEL` | Optional faster model. Used when Model speed is set to **Fastest**. If unset, Fastest uses the main model. |
| `OPENAI_BASE_URL` | OpenAI-compatible base URL. A custom URL enables the AI planner even without a key, which is useful for local models. |
| `OPENAI_JSON_MODE` | Default `true`. Set to `false` if your provider rejects `response_format: json_object`. |
| `PORT` | Web and API port for `npm start`. Default: `3000`. |
| `BRIDGE_URL` | Where the API server finds the desktop bridge. Default: `http://127.0.0.1:8765`. |
| `BRIDGE_TOKEN` | Optional shared token. If set, the bridge uses it instead of making a new one, and the server sends it. Set the same value for both. |
| `BRIDGE_TOKEN_FILE` | Path of the token file the bridge writes and the server reads. Default: `~/.openskydive/bridge-token`. |

The planner uses the Chat Completions API with a screenshot (or structured demo state), recent history, your custom instructions, and a strict JSON response format. It must support image input for real desktop tasks. API keys stay on the server and are never sent to the browser.

## Use OpenSkydive on your real computer

OpenSkydive controls the real desktop through a localhost-only Python bridge and shows a live mirror in the **This computer** tab.

### 1. Install the bridge

Python 3.9 or newer is needed.

```bash
python3 -m pip install -r bridge/requirements.txt
# On Windows, use: python -m pip install -r bridge/requirements.txt
```

The bridge uses `mss` for screen capture, `Pillow` for JPEG encoding, `pyautogui` for mouse and keyboard input, and `pyperclip` for reliable text entry.

### 2. Start the bridge

```bash
npm run bridge
# or: python3 bridge/skydive_bridge.py
```

The bridge listens on `127.0.0.1:8765` only. At each start it makes a new random token and writes it to `~/.openskydive/bridge-token` with mode `0600`. The API server reads that file and sends the token in the `X-Bridge-Token` header. Requests without a valid token get `401`. The bridge does not send CORS headers, so web pages cannot call it. Use `--port` or `BRIDGE_PORT` to change the port, and then set `BRIDGE_URL` to match. Use `--token-file` or `BRIDGE_TOKEN_FILE` to move the token file. Set the same `BRIDGE_TOKEN` for the server and the bridge to skip the file.

Check the helper with `python3 bridge/skydive_bridge.py --self-test`. To check the running bridge directly, include the token:

```bash
curl -H "X-Bridge-Token: $(cat ~/.openskydive/bridge-token)" http://127.0.0.1:8765/health
```

If you set a fixed `BRIDGE_TOKEN` in `.env` and change it, restart both the bridge and the server. If you use the token file, the server reads it again on each request.

### 3. Allow permissions

- **macOS:** grant **Screen Recording** and **Accessibility** to the terminal app or Python that starts the bridge in System Settings → Privacy & Security. The first run may also ask for Input Monitoring. Restart the bridge after you change permissions.
- **Windows:** no extra permission is usually needed.
- **Linux:** use an X11/Xorg session with a valid `DISPLAY`. Wayland sessions may block synthetic input. You may need `python3-tk`, `python3-xlib`, `scrot`, and `xclip` (or their Fedora equivalents); see the notes in [`bridge/requirements.txt`](bridge/requirements.txt).

### 4. Connect a planner and switch tabs

Add an API key or custom `OPENAI_BASE_URL` as shown above, restart the server, then open the **This computer** tab. The setup screen shows three checks: bridge connected, planner connected, and system permission. Press **Retry connection** after starting the bridge. Real desktop tasks do not run on the built-in demo planner.

## macOS menu-bar app

On macOS 13 or newer you can wrap OpenSkydive in a small menu-bar app. It has no Dock icon. It starts the Node server and the Python bridge with one per-launch bridge token, then shows OpenSkydive in a panel.

Build it from the repository on the Mac:

```bash
xcode-select --install   # once, if you do not have the command line tools
npm install
python3 -m pip install -r bridge/requirements.txt
bash macos/build.sh
open macos/build/OpenSkydive.app
```

The build script runs `npm run build`, compiles `macos/OpenSkydiveMenuBar.swift` with `swiftc`, bundles `dist/`, `server/`, `bridge/`, and the production dependencies into `macos/build/OpenSkydive.app`, and signs it ad hoc. The app is not signed with a Developer ID and is not notarized.

Menu-bar controls:

- Click the menu-bar icon to open the menu. **Show/Hide OpenSkydive** toggles the panel.
- The system-wide shortcut defaults to `⌥⌘O` (Option + Command + O) and works from any app. Choose another preset in **Global Shortcut**: `⌃⌥O`, `⌥⌘Space`, or `⌃⌥Space`. The choice is saved.
- **Restart Services** stops and starts the server and the bridge. **Open Log File** opens `~/.openskydive/menubar.log`.
- **Open in Default Browser** opens the same page in your browser. Use it if Voice mode does not work in the panel. Speech recognition in an embedded WebKit view depends on the macOS version.
- **Quit OpenSkydive** stops the child processes. The app gives the same fresh `BRIDGE_TOKEN` to the server and the bridge, so the token file is not needed in this mode.

Put planner settings in `~/.openskydive/.env` (for example `OPENAI_API_KEY=...`). The app bundle does not contain your `.env`. Set `OPENSKYDIVE_HOME` to run the app against a repository checkout instead of the bundled files.

The app needs Node.js 20 or newer on the Mac. The bridge needs Python 3.9 or newer and the packages from `bridge/requirements.txt`. Install those packages with the same `python3` that your `PATH` finds first (`/opt/homebrew/bin/python3` or `/usr/bin/python3`). After the first launch, give **OpenSkydive** Screen Recording and Accessibility permission in System Settings → Privacy & Security, then choose **Restart Services**.

## Settings and controls

Open Settings with the gear icon in the panel.

| Control | What it does |
| --- | --- |
| `Ctrl + Space` (default) | Open or minimize the panel. Other presets: `Alt + Space`, `Ctrl + Shift + Space`, `⌘ + Shift + Space`, `⌘ + Space`. Works while the app has focus. The macOS menu-bar app adds a system-wide shortcut; see [macOS menu-bar app](#macos-menu-bar-app). |
| `Cmd/Ctrl + D` | Switch between Type and Voice mode while the panel is open. |
| `Esc` twice within one second | Stop the current task. Works even while the prompt field has focus. |
| **Minimize** button | Collapse the panel to a small pill. Click the pill to reopen it. |
| **Stop** button | Stop the current task and cancel speech. |
| **Action speed** | Deliberate, Balanced, or Fast. Changes pointer travel and step delays. |
| **Model speed** | Default or Fastest. Fastest uses `OPENAI_FAST_MODEL` when it is set. Applies on the next task. |
| **Custom instructions** | Working preferences sent to the planner. Safety rules always override them. |
| **Accent and drawing color** | Sky, Mint, Amber, or Rose for the pointer, drawings, and highlights. |
| **Panel theme** | Midnight, Graphite, or Daylight. |
| **Spoken replies in Voice mode** | Read short replies aloud with the browser speech synthesizer. |
| **Keep focus in OpenSkydive** | In This computer mode, typing outside the panel starts a new instruction instead of going to the app under the pointer. |
| **Reset memory** | Clear the activity log and planner history in this browser. Usage counters stay. |

### Voice mode

Voice mode uses the browser's Web Speech API (`SpeechRecognition`). It works best in current Chrome or Edge and needs microphone permission. If speech recognition is blocked or unavailable, OpenSkydive shows a clear message and switches back to Type mode. You can always type in the prompt field.

Voice replies use the browser's `speechSynthesis` API. The transcript of a final phrase is sent as a normal instruction. While a task is running, saying "stop", "cancel", or "abort" stops it.

## Differences from OpenAI Skydive

OpenSkydive aims to match the useful capabilities of Skydive, but it is not a copy and it is not a native macOS app. The main differences are:

- **The core is a web app.** You start it in a browser tab, or add it to a supported browser's app window using the included web app manifest. On macOS 13 or newer, the optional menu-bar app in `macos/` adds a menu-bar item, a panel window, and a system-wide shortcut. There is still no standard Dock app icon, and Windows and Linux have no menu-bar wrapper or system-wide shortcut. In a plain browser, the configurable shortcut works only while the OpenSkydive window has focus.
- **Voice uses the browser API.** It does not use OpenAI's Realtime audio API. Speech recognition quality and availability depend on the browser and its speech service. Audio is not stored.
- **Steering is applied between steps.** A new instruction sent during a task is queued and used after the current action finishes. It does not interrupt an action that is already running.
- **Stop is not instantaneous inside a step.** A click, type, drag, or wait that is already in progress can finish. The agent then stops before the next step.
- **The built-in planner is limited.** Without an API key, only the demo workspace works, and only for the supported demo commands. Real desktop control requires an OpenAI-compatible vision planner.
- **Real desktop support depends on the OS.** The bridge passes its helper self-test in this repository, but it was not run against a physical display in the build environment. macOS needs explicit permissions; Wayland may block synthetic input.
- **Review is rule-based.** The planner marks actions that leave your control (send, delete, purchase, share, and similar), and demo elements marked risky always require approval. The gate is not a guarantee against every possible harmful action, so review the card before you approve.
- **The demo workspace is a simulation.** Its apps, mail, files, and calendar live only in the current browser tab. They do not connect to your real accounts.

## How it works

```text
Browser (React + Vite)
  ├─ Overlay panel: prompt, voice, review, pause, stop, settings
  ├─ Demo workspace: Notes, Files, Browser, Sheets, Calendar, Mail
  │    └─ exposes a fresh structured snapshot for every step
  └─ This computer: live mirror of the bridge screen
         │
         ▼  POST /api/plan  (goal, history, instructions, screen, settings)
Express server (server/index.js)
  ├─ Built-in demo planner (server/demoPlanner.js), or
  ├─ OpenAI-compatible planner (server/planner.js) with screenshot + prompt
  └─ Proxy /api/bridge/* → local Python bridge (127.0.0.1:8765, X-Bridge-Token)
                               ├─ GET  /health
                               ├─ GET  /screen  → JPEG frame
                               └─ POST /action  → pyautogui + pyperclip
```

The bridge makes a new random token at each launch and writes it to `~/.openskydive/bridge-token` (mode `0600`). The API server reads it (or `BRIDGE_TOKEN`) and sends it as `X-Bridge-Token` on every proxied request. The bridge returns `401` for any request without a valid token.

1. The browser takes a fresh screen snapshot: live DOM state and controls in the demo, or a screenshot from the bridge in desktop mode.
2. The server asks the planner for the next small plan: a short message, zero to six actions, overlays, and a done flag.
3. The browser resolves targets, draws overlays, and runs actions one by one with a moving cursor and visible activity feed.
4. Before a risky action, the loop pauses and asks for approval. After each step, it takes a fresh snapshot and continues. A task stops after 20 planner rounds or when the planner reports it is done.

The agent loop, overlays, review gate, and workspace state live in [`src/App.tsx`](src/App.tsx). Demo apps are in [`src/demo/`](src/demo). The bridge is [`bridge/skydive_bridge.py`](bridge/skydive_bridge.py). The server tests are in [`server/`](server).

## Privacy

- **No screen recording files.** Desktop frames are captured as JPEG in memory, sent to the planner you configured, and returned to the live mirror. They are not written to disk. API responses use `Cache-Control: no-store`.
- **No audio files.** Voice mode uses the browser speech service and does not record or store audio.
- **Demo data stays local.** Demo notes, mail, files, calendar events, and sheet edits live in the browser tab. Settings, memory, and usage counters are stored in `localStorage` under the `openskydive.*` keys.
- **Keys stay server-side.** `OPENAI_API_KEY` is read by the Node server from `.env` or the environment and is never exposed to the browser. Logs redact secrets and never log prompts or screen frames.
- **The bridge is localhost-only and token-protected.** It listens on `127.0.0.1` and needs the per-launch token in `X-Bridge-Token`. Requests without it get `401`, and the bridge sends no CORS headers. The token file is readable only by your user (mode `0600`), so other users and web pages cannot use the port. A process that runs as your own user can still read the token file. Do not expose port `8765` to a network.
- **You choose the planner.** Desktop frames go to the API endpoint in `OPENAI_BASE_URL`. With a local endpoint such as Ollama, they stay on your machine.

## Verification and known limits

Checked while building this version:

- `npm run check`: TypeScript check passes, 50 server tests pass, production build succeeds. The server tests include the token header, the token-file fallback, and the 401 error path.
- `python3 bridge/skydive_bridge.py --self-test` and `py_compile` pass. The self-test covers bridge helper logic, token file permissions, `401` for missing or wrong tokens, action rejection without a token, and preflight rejection. Real screen capture and input were not tested here.
- Browser flows were exercised against the production build: demo note creation, calendar event creation, browser search, spreadsheet cell edit, email draft → review → approve/skip, file deletion with review, guidance overlay, quick style and clear commands, settings dialog, shortcut toggle, panel drag, recenter, minimize/restore, pointer takeover and resume, double-`Esc` stop, and Voice mode with a simulated speech-recognition object.

Not verified in this environment:

- A live call to OpenAI or another hosted planner (no API key was configured here). Request shaping, error handling, retries, and timeouts are covered by server tests with a mocked `fetch`.
- A real microphone and speech service. Voice mode was tested with a simulated `SpeechRecognition`; browser permission errors were tested directly.
- Real desktop capture and input on a physical screen. The bridge needs display and input packages that are not available in a headless build container, and macOS Accessibility and Screen Recording permissions can only be granted on a real Mac.
- The macOS menu-bar app (`macos/OpenSkydiveMenuBar.swift` and `macos/build.sh`). The build environment was Linux and had no Swift toolchain, so the app was not compiled, signed, or run. Build it and test it on a Mac.

If something does not work on your machine, first run `npm run check`. For desktop mode, check the bridge health with the `curl` command above and check that `.env` points to a vision-capable model.

## Security

Please do not open a public issue for a security problem. Report it privately to the repository maintainers. Never include API keys, screen frames, or personal data in a report.

## License

MIT. See [`LICENSE`](LICENSE).
