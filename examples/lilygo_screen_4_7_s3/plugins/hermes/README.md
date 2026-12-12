# Connect Hermes to your e-paper screen

This plugin lets Hermes update your USB-connected screen automatically. Set it
up once, then leave it to Hermes: **you do not need to start a separate script.**

Your screen shows bots and their Pets or avatars, tasks, models, recent activity,
and your computer's load. Information updates every five minutes. It uses USB,
not Wi-Fi, and does not ask an AI model to generate the dashboard.

## Before you start

- Install the screen software using the
  [screen setup guide](../../firmware/README.md), if you have not already.
- Install Hermes and Python 3.11 or newer on the computer plugged into the screen.
  Use 64-bit Python on Windows for AMD GPU memory reporting.
- Open a terminal in the **`firmware` folder**, not this plugin folder.
  Keep using that terminal for the commands below.
- Stop any older manually launched `bridge.py` script. Only one program can
  use the screen's USB connection at a time.

Already have a working plugin installation? See
[updating](#updating-an-existing-installation) to add new features such as AMD
reporting, or go straight to [everyday use](#everyday-use).

## One-time setup

### 1. Choose your operating system

Expand your section and run its commands in order. These copy the plugin into
Hermes's folder and install the few Python packages it needs.

<details>
<summary><strong>Windows</strong> - PowerShell</summary>

```powershell
$hermesHome = $env:HERMES_HOME
if (-not $hermesHome) { $hermesHome = Join-Path $env:LOCALAPPDATA 'hermes' }
$plugin = Join-Path $hermesHome 'plugins\hermes-paper'
New-Item -ItemType Directory -Force -Path $plugin
$files = '__init__.py', 'plugin.yaml', 'usb_plugin.py', 'worker.py',
    'bridge.py', 'gpu_metrics.py', 'requirements.txt', 'README.md'
$files | ForEach-Object { Copy-Item -LiteralPath (Join-Path '..\plugins\hermes' $_) -Destination $plugin }
python -m venv "$plugin\.venv"
& "$plugin\.venv\Scripts\python.exe" -m pip install -r "$plugin\requirements.txt"
hermes plugins doctor $plugin --ci
```

Look for **OK** in the final check, then continue to step 2.

</details>

<details>
<summary><strong>Linux</strong> - Terminal</summary>

```bash
plugin="${HERMES_HOME:-$HOME/.hermes}/plugins/hermes-paper"
mkdir -p "$plugin"
cp ../plugins/hermes/{__init__.py,plugin.yaml,usb_plugin.py,worker.py,bridge.py,gpu_metrics.py,requirements.txt,README.md} "$plugin/"
python3 -m venv "$plugin/.venv"
"$plugin/.venv/bin/python" -m pip install -r "$plugin/requirements.txt"
hermes plugins doctor "$plugin" --ci
```

Look for **OK** in the final check, then continue to step 2.
On Ubuntu/Debian, install `python3-venv` if Python reports that `venv` is missing.
Your account also needs permission to use USB serial devices; see
[Need help?](#need-help) if access is denied.

</details>

<details>
<summary><strong>macOS</strong> - Terminal</summary>

```bash
plugin="${HERMES_HOME:-$HOME/.hermes}/plugins/hermes-paper"
mkdir -p "$plugin"
cp ../plugins/hermes/{__init__.py,plugin.yaml,usb_plugin.py,worker.py,bridge.py,gpu_metrics.py,requirements.txt,README.md} "$plugin/"
python3 -m venv "$plugin/.venv"
"$plugin/.venv/bin/python" -m pip install -r "$plugin/requirements.txt"
hermes plugins doctor "$plugin" --ci
```

Look for **OK** in the final check, then continue to step 2.
AMD GPU reporting supports Windows and Linux, not macOS. Most Macs show GPU
numbers as unavailable; bot information, CPU, and ordinary memory use still work.

</details>

### 2. Turn on the plugin

These two commands are the same on Windows, Linux, and macOS:

```text
hermes plugins enable hermes-paper --no-allow-tool-override
hermes config set platforms.hermes_paper.enabled true
```

Hermes's **gateway** is its background service. It must run on the computer
attached to the screen; starting only `hermes chat` does not start this plugin.
If the gateway is not running, start it with:

```text
hermes gateway start
```

If Hermes reports that no background service is installed, run
`hermes gateway install` first, then try `hermes gateway start` again.

The plugin normally finds the screen automatically. If you have more than one
ESP32 connected, choose the correct USB port as described under [settings](#settings).

### 3. Give it a moment

Allow **up to five minutes** for the screen to update. E-paper keeps its previous
image while it waits, so an unchanged picture does not necessarily mean setup failed.

Once it is working, there is nothing extra to launch each day.

Current Hermes applies this to a running gateway immediately. The CLI reports
`started hermes_paper`; no full gateway restart or interruption of other bots is
needed. With an older Hermes that does not apply the change live, restart the
gateway once when it is idle using `hermes gateway restart`.

## Updating an existing installation

AMD support is part of the computer-side plugin. **You do not need to reflash
an already-working dashboard or change its USB connection.**

1. Pause the screen connector:

```text
hermes config set platforms.hermes_paper.enabled false
```

2. Wait for `stopped hermes_paper`. With the latest example files, open a terminal
in the `firmware` folder and rerun your operating system's commands under
[one-time setup](#1-choose-your-operating-system), **skipping the line that
creates `.venv`** so you keep your working Python environment. This copies the
updated plugin, including `gpu_metrics.py`, and checks its installation. Your
Hermes settings are kept. AMD on Windows requires a 64-bit plugin environment;
an existing 32-bit environment must be replaced with one created by 64-bit
Python before AMD reporting can work.

3. Resume the connector:

```text
hermes config set platforms.hermes_paper.enabled true
```

Allow up to five minutes for a fresh reading. There is no separate AMD plugin
to enable or bridge script to launch.

## Everyday use

Keep the screen plugged in and let Hermes run as usual. The plugin reconnects
if you unplug and reconnect the cable. When the gateway stops, updates stop too;
the last picture stays on the screen.

You can also start Hermes with the screen unplugged. The plugin keeps waiting
and retries about every 20 seconds without stopping Hermes. Currently, each
failed connection attempt is written to the log, rather than logging only once.
It connects automatically when the screen becomes available.

Tap the page arrows or numbers to browse bots. Tap a bot to see its current task,
model, and up to five recent session/task records. **All bots** returns to the
overview; **Next bot** moves to the next bot. A detail page stays open until
you leave it.

Without a touch layer, short-press the board button to move forward. Hold it
for about a second to open a bot or return to the overview.
Wait about three seconds between actions.

### GPU memory, including Ryzen AI Max

**AMD Radeon GPUs work on Windows and Linux**, including the integrated GPU in
Ryzen AI Max computers. Keep your graphics driver up to date; no ROCm installation
or separate monitoring app is needed. NVIDIA GPUs still use `nvidia-smi`.

| Computer | What AMD reporting needs |
| --- | --- |
| Windows | 64-bit Python, the AMD graphics driver, and working Windows GPU performance counters |
| Linux | The `amdgpu` graphics driver with readable GPU load and memory counters |
| macOS | AMD GPU reporting is not supported; bots, activity, CPU, and RAM still work |

These are statistics from the computer attached to the screen, not from a
remote model provider. A compatible GPU driver must expose the counters;
installing an AI framework alone does not provide them.

The AMD readout separates **DED** (GPU-reserved memory) from **shared** (ordinary
RAM used by the GPU). Both show used/limit in GiB. On Ryzen AI Max these come from
the same physical RAM, not separate VRAM chips. **Do not add them to the RAM row
or treat the shared limit as extra installed memory.** That limit is what the
driver/operating system permits, not how much RAM is currently free.

The plugin only reads these values; it does not change memory reservations,
BIOS settings, or driver settings. Missing readings show `?` or `N/A`, not zero.
GPU reporting is not NPU reporting.

GPU readings use the same five-minute snapshots as the rest of the dashboard.
They are not live graphs. If readings are missing, check the plugin log using
[Need help?](#need-help); do not change BIOS reservations or run Hermes as
administrator/root just to populate the display.

## Settings

To open the plugin's settings:

```text
hermes plugins config hermes-paper
```

The useful settings are **port** (normally automatic) and **interval** (seconds
between data updates; 300 is five minutes and is the minimum).
The **python** setting is for advanced setups; normally leave it empty.

Pause the screen before changing settings:

```text
hermes config set platforms.hermes_paper.enabled false
```

After saving changes, resume it:

```text
hermes config set platforms.hermes_paper.enabled true
```

Use the same pause command **before uploading new screen software or opening
a serial monitor**. Wait for `stopped hermes_paper` so the USB port is free.

### Choosing a USB port

In the settings, enter the screen's port name. Typical names look like:

| System | Where to look | Example only |
| --- | --- | --- |
| Windows | Device Manager > Ports (COM & LPT) | `COM5` |
| Linux | Compare USB serial devices before/after connecting | `/dev/ttyACM0` |
| macOS | Compare `cu.usbmodem` devices before/after connecting | `/dev/cu.usbmodem1101` |

Use the actual name on your computer, not necessarily the example. Leaving
**port** empty restores automatic selection.

## Privacy

The display uses your local Hermes data. It does not upload it, make model
calls, show chat transcripts, or send API keys to the screen. The activity chart
counts messages without reading their contents.

**Names, avatars, model names, and task titles can still be private.** Anyone
nearby can read the screen, and unplugging it does not erase its picture.
Keep screenshots and preview images private. The example files use generic data,
not your personal information.

## Need help?

| What you see | What to try |
| --- | --- |
| The image has not changed | Wait five minutes and check the displayed timestamp. Make sure the gateway is running. |
| The screen is not found | Try a data-capable USB cable, unplug other ESP32 boards, or choose the USB port in settings. |
| The USB port is busy | Stop any manual bridge or serial monitor. Do not enable this plugin for multiple profiles using the same screen. |
| Linux says permission denied | Follow the [Linux USB permissions guide](https://docs.platformio.org/en/latest/core/installation/udev-rules.html), then sign out and back in if required. Do not run Hermes as root. |
| GPU numbers are unavailable | AMD needs a working graphics driver on Windows/Linux; NVIDIA needs `nvidia-smi`. macOS GPU reporting is not supported. Other dashboard features still work. |
| AMD shows `?`, `N/A`, or a data warning | On Windows, check that the plugin uses 64-bit Python and GPU performance counters are available. On Linux, check that `amdgpu` exposes readable load/memory counters. See the log for failures; missing values are not zero usage. |
| Taps do nothing | Wait for the refresh to finish and try again. Non-touch screens use the board button. |

For more information, open the plugin's log:

<details>
<summary><strong>Windows</strong> - open the log</summary>

```powershell
$hermesHome = $env:HERMES_HOME
if (-not $hermesHome) { $hermesHome = Join-Path $env:LOCALAPPDATA 'hermes' }
Get-Content (Join-Path $hermesHome 'logs\hermes-paper.log') -Tail 30
```

</details>

<details>
<summary><strong>Linux</strong> - read the log</summary>

```bash
tail -n 30 "${HERMES_HOME:-$HOME/.hermes}/logs/hermes-paper.log"
```

</details>

<details>
<summary><strong>macOS</strong> - read the log</summary>

```bash
tail -n 30 "${HERMES_HOME:-$HOME/.hermes}/logs/hermes-paper.log"
```

</details>

`Screen acknowledged frame` means the screen accepted an update.
`Screen refresh guard: waiting` is a normal wait between e-paper updates.
An enabled plugin alone does not mean an unplugged screen is reachable.
Logs may include local paths; review them before sharing.

<details>
<summary><strong>For developers:</strong> manual mode, tests, and data details</summary>

## Developer reference

The native `hermes-paper` plugin registers the `hermes_paper` platform using
Hermes's supported [platform-adapter lifecycle](https://hermesagent.com/docs/developer-guide/adding-platform-adapters).
It manages a rendering subprocess rather than registering agent tools or chat
ingress. Dependencies live in the plugin's `.venv`; isolated Python mode prevents
Hermes's own Python packages from leaking into it. Unexpected worker exits are
logged and retried after 20 seconds. A private stdin pipe ends the worker when
the gateway exits, including during long USB/cooldown waits.

For custom Hermes homes or profiles, install in the gateway's primary profile
and use that home/profile consistently for Hermes commands. Setup respects
`HERMES_HOME`; otherwise the defaults are `%LOCALAPPDATA%\hermes` on Windows
and `~/.hermes` on Linux/macOS. Only enable one instance per physical screen.
To reuse a different worker environment, set the **python** setting to its
absolute Python executable path.

### Tests and manual mode

The standalone `bridge.py` is still available for development. Pause the plugin
first; never run it and a manual bridge against the same USB port.
From the `firmware` directory, prepare a development environment and run the tests:

**Windows (PowerShell)**

```powershell
python -m venv ..\plugins\hermes\.venv
..\plugins\hermes\.venv\Scripts\python.exe -m pip install -r ..\plugins\hermes\requirements.txt
..\plugins\hermes\.venv\Scripts\python.exe -W error::ResourceWarning -m unittest discover -s ..\plugins\hermes -p "test_*.py" -v
```

**Linux / macOS (Terminal)**

```bash
python3 -m venv ../plugins/hermes/.venv
../plugins/hermes/.venv/bin/python -m pip install -r ../plugins/hermes/requirements.txt
../plugins/hermes/.venv/bin/python -W error::ResourceWarning -m unittest discover -s ../plugins/hermes -p 'test_*.py' -v
```

Start manual mode with the development environment's Python:

**Windows (PowerShell)**

```powershell
..\plugins\hermes\.venv\Scripts\python.exe ..\plugins\hermes\bridge.py
```

**Linux / macOS (Terminal)**

```bash
../plugins/hermes/.venv/bin/python ../plugins/hermes/bridge.py
```

| Option | Purpose |
| --- | --- |
| `--port` | Select a port instead of auto-detecting one ESP32-S3 (VID 303A / PID 1001). |
| `--interval 600` | Sample every ten minutes; the minimum is 300 seconds. |
| `--page 2` | Start on the second overview page. |
| `--bot example-profile` | Start with one bot's details. |
| `--preview preview.png` | Save a private image without opening USB. |
| `--once` | Send one update and exit; fails if the cooldown has not elapsed. |
| `--hermes-home` | Read a different local Hermes home. |
| `--log-file` | Record diagnostics to a chosen file. |

Manual mode keeps USB open for navigation and reconnects after failures.
Use the matching protocol-v2 firmware. Navigation uses cached snapshots, does
not resample data, and resets the fleet auto-rotation deadline. Empty-area taps
do not refresh. Hidden sessions are excluded from task, model, history, and
activity data when the database provides a visibility flag. Recent history
never extracts prompt text for untitled sessions.

### How the display data is chosen

- **Bots:** default profile and named `profiles` directories containing
  `config.yaml`. Working bots sort first; all bots rotate across six-card pages.
- **Picture:** locally installed Pet's first idle sprite (192 x 208), otherwise
  the saved bot image/avatar, otherwise initials. Nothing is downloaded.
- **Task:** unexpired `session_turn_leases` joined to `sessions`, or a running
  Kanban task with an unexpired claim. Only a task title/activity label is used;
  message bodies and prompts are never queried. Expired Kanban claims are labeled
  stale, not working. An idle conversation with no `ended_at` is not a live task.
- **Model:** `connected` comes from a visible session with a live turn lease; `last used`
  comes from the newest visible recorded session; `configured` is the fallback profile
  default. Idle bots cannot truthfully claim to have an active model connection.
- **Status:** idle requires a fresh gateway heartbeat or a fresh multiplexed
  gateway `served_profiles` snapshot, plus a still-existing local process;
  otherwise offline, unknown, no history, or data error. Ready means the gateway
  serves a profile that has no session database yet.
- **Load:** sampled host CPU utilization, RAM, and GPU utilization/memory.
  NVIDIA uses `nvidia-smi`. AMD on Windows uses DXGI adapter identities and
  64-bit capacities joined by LUID to global WDDM `GPUAdapterMemory` counters,
  not per-process memory accounting. Utilization is the busiest engine after
  summing its per-process contributions, capped at 100%, not a sum of engines.
  AMD on Linux reads the driver's `gpu_busy_percent`, `mem_info_vram_*`, and
  `mem_info_gtt_*` files under `/sys/class/drm/card*/device`.
  `DED` means driver-reported dedicated/reserved memory, including an APU's
  RAM carveout; `shared` means WDDM shared system memory or Linux GTT usage/limit.
  GTT is an addressable mapping limit, not extra physical memory or free RAM.
  Capacities are not added together or added to host RAM. Windows needs its
  GPU performance-counter classes; Linux needs readable `amdgpu` sysfs counters.
  No AMD SMI/ROCm package, administrator privileges, or driver changes are
  requested. Unsupported/failed queries show unavailable with diagnostics;
  partially missing AMD counters produce a data warning. NPUs are excluded.
  Mixed NVIDIA/AMD hosts keep both readings; up to two GPUs fit on the display.
- **History:** the five newest visible session/task metadata records, merged
  by timestamp. A session with no end marker is labeled recent, not completed.
  History uses session/task metadata, never message bodies or stored system prompts.
- **Activity histogram:** each fleet page shows the fleet-wide count of active
  assistant-message records in 24 one-hour bins, oldest on the left. The window
  ends at the snapshot time and covers exactly the preceding 24 hours; bins are
  relative to that time, not local clock hours, so timezone/DST changes do not
  change their duration. The left scale is the busiest hour and `msgs` is the
  total. These are message events (including tool-call steps), not token counts,
  completed tasks, or elapsed work. Hidden sessions, inactive message branches,
  user/tool messages, and future timestamps are excluded. SQL returns aggregate
  counts using only role/time/session/visibility metadata, never content,
  reasoning, tool arguments, or prompts. Shared databases are counted once and
  scoped to discovered profiles. Empty sources show no recorded activity;
  missing sources show unavailable, and failed sources produce a data warning.
  A `*` marks a partial total. The chart samples on the same five-minute cadence.

The bridge supports the SQLite schema with `sessions`, `session_turn_leases`,
`gateway_heartbeats`, `messages` metadata for the histogram, and optional shared
`kanban.db/tasks`. Unknown or broken
schemas produce visible data warnings and diagnostics rather than false idle
status. These are Hermes implementation details, so future storage changes may
require an adapter update. Existing WAL files are read normally; no migrations,
repairs, or database writes are performed.

The screen is a five-minute **snapshot**, not an alerting or live monitoring
surface. Each fleet page adds one interval to a complete rotation. E-paper retains
the last snapshot if the bridge or PC stops. The display is physically visible;
task titles and model names are not secret-filtered. No API keys, `.env`,
auth stores, chat transcripts, or model endpoints are sent to the device.

No actual local bot names, model choices, task history, avatars, home-directory
paths, or credentials belong in the publishable example sources. Test fixtures
are synthetic. Runtime PNGs/logs, `.env` files, databases, `.venv`, and build
outputs are Git-ignored; keep other machine-specific files under ignored `local`
directories or outside the repository. Diagnostics log page/view changes, not
selected bot names or history titles.

</details>
