# Hermes on your e-paper screen

A quiet, glanceable display for your Hermes bots. Plug the screen into your
computer with USB-C to see your bots and their Pets or avatars, current tasks,
models, a 24-hour activity chart, and your computer's CPU, memory, and GPU usage.

It updates every five minutes, not every few seconds. After a one-time setup,
Hermes takes care of it automatically. **No Wi-Fi setup or separate script to
keep running.**

## What you'll need

- A **LILYGO T5 4.7-inch ESP32-S3** display and a USB cable that carries data.
  Check for **S3** on the board: this example is not for the older ESP32 model
  or the 4.7-inch Plus.
- Hermes installed on the computer connected to the screen.
- [Python](https://www.python.org/downloads/) 3.11 or newer. On Windows, enable
  **Add Python to PATH** during installation.

GPU numbers work with NVIDIA GPUs (`nvidia-smi`) and AMD Radeon GPUs on Windows
or Linux, including **Ryzen AI Max**. AMD uses the computer's built-in reporting;
you do not need to install ROCm. Use 64-bit Python on Windows for AMD reporting.
See [GPU support](#gpu-support-including-amd-ryzen-ai-max) for memory labels and
requirements. Most Macs show GPU numbers as unavailable, but the rest of the
dashboard still works.

## 1. Put the dashboard on the screen

This is a one-time step. **It replaces the screen's existing software.**
If the dashboard is already installed on your screen, skip to step 2.

Connect the screen, unplug any other ESP32 boards, and open a terminal in this
`firmware` folder (the folder containing `platformio.ini`).

**Already using the dashboard?** Before uploading again, pause its USB connection:

```text
hermes config set platforms.hermes_paper.enabled false
```

Wait for Hermes to report `stopped hermes_paper`. If you were running the older
manual bridge instead, stop that script. Close any serial monitor too.

**Choose your operating system** by expanding one section below. Run the commands
in order; the first build may take several minutes while tools download.

<details>
<summary><strong>Windows</strong> - PowerShell</summary>

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install platformio
.\.venv\Scripts\python.exe -m platformio run --target upload
```

Wait for **SUCCESS** before continuing.

</details>

<details>
<summary><strong>Linux</strong> - Terminal</summary>

```bash
python3 -m venv .venv
.venv/bin/python -m pip install platformio
.venv/bin/python -m platformio run --target upload
```

Wait for **SUCCESS** before continuing. On Ubuntu/Debian, a missing `venv`
module can be installed with `sudo apt install python3-venv`.

If USB access is denied, follow the
[Linux USB permissions guide](https://docs.platformio.org/en/latest/core/installation/udev-rules.html).
Do not run Hermes as root to work around it.

</details>

<details>
<summary><strong>macOS</strong> - Terminal</summary>

```bash
python3 -m venv .venv
.venv/bin/python -m pip install platformio
.venv/bin/python -m platformio run --target upload
```

Wait for **SUCCESS** before continuing. Use the Python you installed, rather
than assuming macOS already includes a suitable version.

</details>

If the upload cannot connect, hold **BOOT**, briefly press **RESET**, release
**BOOT**, and try the upload command again. The screen's USB port name may change.

## 2. Connect it to Hermes

Follow the [Hermes plugin setup guide](../plugins/hermes/README.md).
It also has Windows, Linux, and macOS instructions.

The plugin lets Hermes look after the screen for you. Hermes's **gateway**
(its background service) needs to be running on the computer attached to the
screen; starting only a chat window is not enough.

After setup, allow up to five minutes for the first update. There is nothing
else to launch each day.

**Updating an older installation for AMD support?** Follow the
[plugin update steps](../plugins/hermes/README.md#updating-an-existing-installation).
Only the computer-side plugin changes; you do not need to reflash the screen.

## Using the screen

| What you want to do | What to tap |
| --- | --- |
| Change pages | **Previous**, **Next**, or a page number |
| See a bot's task, model, and recent history | That bot's card |
| Return to the overview | **All bots** |
| Browse bot details | **Next bot** |

Wait for each refresh to finish before tapping again; leave about three seconds
between actions. Changing pages uses the most recent saved snapshot, rather
than requesting new data or asking the agent to do anything.

Without a touch layer, use the board button: a short press moves forward.
Hold for about a second to open the first bot on a page, or return to the
overview from a bot's details.

The overview rotates through six bots at a time. A bot's detail page stays open
until you leave it. The activity chart counts assistant messages over the past
24 hours, including tool-call steps; it is not a count of completed tasks.

## GPU support, including AMD Ryzen AI Max

AMD reporting works through the graphics driver on **Windows and Linux**.
Windows needs 64-bit Python and the system's GPU performance counters; Linux
needs the `amdgpu` driver's readable memory and load counters. Keep the graphics
driver current. No ROCm, AMD SMI, or separate monitoring app is required.

On AMD systems, **DED** is memory reserved for the GPU; **shared** is ordinary
RAM used by it. Each pair shows **used / limit in GiB**. On Ryzen AI Max, both
come from the same physical RAM, rather than separate VRAM chips. Do not add
these readings to the RAM row, and do not treat the shared limit as free RAM.

Missing counters show `?` or `N/A`, not zero. The display reports the GPU, not
the processor's NPU, and keeps the same five-minute update schedule. The plugin
only reads statistics; it does not change BIOS or memory-allocation settings.

NVIDIA reporting still uses `nvidia-smi`. For platform details and help, see
[GPU memory in the plugin guide](../plugins/hermes/README.md#gpu-memory-including-ryzen-ai-max).

## Things to know

- **A still image is normal.** E-paper keeps its last image even when unplugged
  or when Hermes stops. Check the displayed timestamp to see how old it is.
- **Updates are deliberately slow.** After a restart, the screen may wait up
  to five minutes before updating again.
- **Your screen can show private information.** Bot names, task titles, models,
  and avatars come from your own Hermes installation. Keep screenshots private.
  The example files contain only generic data, not your personal configuration.
- **No chat transcripts or credentials are displayed.** The chart uses message
  counts, not message contents.

For connection problems or changing settings, see the
[plugin guide](../plugins/hermes/README.md#need-help).

<details>
<summary><strong>For developers:</strong> hardware, USB protocol, and tests</summary>

The board configuration targets a 960 x 540 ESP32-S3 display with 16 MB flash
and OPI PSRAM. Touch uses the optional GT911 controller at I2C address 0x14 or
0x5D; the fallback board button is GPIO21.

Automatic panel writes are limited to one every five minutes. Physical input
can authorize a navigation refresh after three seconds. The display supply
powers down after each refresh; the ESP32 stays awake to receive USB input.

## USB protocol v2

115200 baud, native USB CDC. `HELLO\n` returns `READY HERMES47 2\n`.
`STATUS\n` returns `STATUS <last-crc32> <remaining-refresh-delay-ms>\n`.
All integers in those text responses are decimal.

A frame is a 20-byte little-endian `<8sIII` header:
`HERMES47`, frame version `1` (automatic) or `2` (physical navigation),
payload length `259200`, CRC32 of the payload
(the standard CRC used by Python `zlib.crc32`), followed by the payload.
Each byte holds two grayscale pixels, **left pixel in the low nibble**,
0 black / 15 white, row-major, 960 x 540.

Firmware returns `ACK <crc32>\n` only after a successful panel refresh.
Invalid frames return `ERR <reason>\n`; incomplete transfers expire after
15 seconds without updating the screen. A too-early valid frame is consumed
and rejected rather than refreshing. The host checks `STATUS` first to avoid
sending such frames. A corrupted/partial transfer requires waiting for the
receiver's timeout before retrying the handshake.

`CAPS\n` returns `CAPS TOUCH <0-or-1> BUTTON 1\n`. A new touch emits
`EVENT TAP <x> <y>\n`; a released button emits `EVENT BUTTON SHORT\n` or
`EVENT BUTTON LONG\n`. A held finger does not repeat. Input grants one navigation
frame, expiring after 30 seconds; it cannot bypass the three-second panel guard.
`NAVSTATUS\n` returns `NAVSTATUS <grant-0-or-1> <remaining-navigation-delay-ms>\n`.
`CANCEL\n` clears an unused grant and returns `CANCELLED\n` (for empty-area taps).
Version-2 frames without physical authorization are rejected. Version-1 frames
retain the automatic five-minute limit. The bridge keeps USB open to receive
events and periodically sends `STATUS` to keep native CDC responsive.

The vendor display driver is pinned in `platformio.ini`; it is distributed by
LILYGO under its upstream license. No third-party Pet artwork is bundled.

### Keeping examples private

Source and test fixtures use generic data, not a local user's bot configuration,
history, images, identifiers, or credentials. Actual metadata is loaded at runtime
and sent only to the attached display. Local virtual environments, build outputs,
PNG previews, logs, environment files, and databases are ignored by Git. Keep any
other local artifacts outside the example tree or under an ignored `local` folder.
Previews and the physical screen may contain private titles; do not publish them.

### Running firmware checks

With PlatformIO and Clang available, from the `firmware` directory:

**Windows (PowerShell)**

```powershell
.\.venv\Scripts\python.exe -m platformio run
clang++ -std=c++14 -Wall -Wextra -Werror -Iinclude test\protocol_test.cpp -o .pio\protocol_test.exe
.\.pio\protocol_test.exe
```

**Linux / macOS (Terminal)**

```bash
.venv/bin/python -m platformio run
clang++ -std=c++14 -Wall -Wextra -Werror -Iinclude test/protocol_test.cpp -o .pio/protocol_test
.pio/protocol_test
```

The standalone C++ tests cover framing, timeouts, CRC failures, buffer bounds,
reconnection, display failure, reboot cooldown, and rate limiting without
refreshing real hardware, including expiring single-use navigation grants.

Python dashboard checks are described in the
[plugin guide](../plugins/hermes/README.md#developer-reference).

</details>
