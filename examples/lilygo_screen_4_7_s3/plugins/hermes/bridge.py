"""Local, read-only Hermes dashboard -> LilyGo USB e-paper bridge."""

from __future__ import annotations

import argparse
import base64
from contextlib import closing
from dataclasses import dataclass, field
from datetime import datetime
import io
import json
import logging
import math
import os
from pathlib import Path
import sqlite3
import struct
import time
import zlib

from PIL import Image, ImageDraw, ImageFont, ImageOps
import psutil
import serial
from serial.tools import list_ports
import yaml

from gpu_metrics import GPU, gpu_data

LOG = logging.getLogger("hermes-paper")
WIDTH, HEIGHT = 960, 540
MIN_INTERVAL = 300
HEADER = struct.Struct("<8sIII")
MAGIC = b"HERMES47"
CARDS_PER_PAGE = 6


@dataclass
class HistoryEntry:
    timestamp: float
    title: str
    status: str
    model: str = ""
    source: str = "session"


@dataclass
class Bot:
    name: str
    home: Path
    title: str = ""
    model: str = "not configured"
    model_source: str = "configured"
    status: str = "offline"
    task: str = "No running task"
    running: int = 0
    avatar: Image.Image | None = None
    history: list[HistoryEntry] = field(default_factory=list)


@dataclass
class ViewState:
    page: int = 0
    selected: str | None = None


@dataclass
class ActivityHistogram:
    bins: list[int]
    start: float
    end: float
    available: bool = True
    partial: bool = False


@dataclass
class Snapshot:
    bots: list[Bot]
    cpu: float
    ram_used: float
    ram_total: float
    gpus: list[GPU]
    warnings: list[str] = field(default_factory=list)
    timestamp: datetime = field(default_factory=lambda: datetime.now().astimezone())
    activity: ActivityHistogram | None = None


def hermes_home() -> Path:
    if os.environ.get("HERMES_HOME"):
        return Path(os.environ["HERMES_HOME"]).expanduser()
    if os.name == "nt":
        return Path(os.environ["LOCALAPPDATA"]) / "hermes"
    return Path.home() / ".hermes"


def load_yaml(path: Path) -> dict:
    if not path.exists():
        return {}
    value = yaml.safe_load(path.read_text(encoding="utf-8-sig"))
    if value is not None and not isinstance(value, dict):
        raise ValueError(f"{path.name} must contain a mapping")
    return value or {}


def read_db(path: Path) -> sqlite3.Connection:
    connection = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True, timeout=2)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA query_only=ON")
    return connection


def tables(connection: sqlite3.Connection) -> set[str]:
    return {r[0] for r in connection.execute("SELECT name FROM sqlite_master WHERE type='table'")}


def columns(connection: sqlite3.Connection, table: str) -> set[str]:
    # The table names passed here are constants owned by this module.
    return {r[1] for r in connection.execute(f"PRAGMA table_info({table})")}


def local_image(path: Path, *, sheet: bool = False) -> Image.Image:
    with Image.open(path) as source:
        image = source.convert("RGBA")
    if sheet:
        image = image.crop((0, 0, min(192, image.width), min(208, image.height)))
    return image


def bot_avatar(home: Path, config: dict, meta: dict) -> Image.Image | None:
    pet = config.get("display", {}).get("pet", {})
    pet = pet if isinstance(pet, dict) else {}
    root = home / "pets"
    slug = pet.get("slug")
    candidates: list[Path] = []
    if slug:
        directory = (root / str(slug)).resolve()
        if directory.parent != root.resolve():
            raise ValueError("pet slug must be a single directory name")
        candidates.append(directory)
    elif root.is_dir():
        candidates.extend(sorted(p for p in root.iterdir() if p.is_dir() and not p.name.startswith(".")))
    for directory in candidates:
        metadata_path = directory / "pet.json"
        metadata = json.loads(metadata_path.read_text(encoding="utf-8-sig")) if metadata_path.exists() else {}
        names = [metadata.get("spritesheetPath", ""), "spritesheet.webp", "spritesheet.png", "sprite.webp", "sprite.png"]
        for name in filter(None, names):
            image_path = (directory / name).resolve()
            if image_path.parent != directory.resolve():
                raise ValueError("pet spritesheet must stay inside its directory")
            if image_path.is_file():
                return local_image(image_path, sheet=True)
    image = meta.get("image", "")
    if isinstance(image, str) and image.startswith("data:image/"):
        data = base64.b64decode(image.split(",", 1)[1], validate=True)
        with Image.open(io.BytesIO(data)) as source:
            return source.convert("RGBA")
    avatar_path = home / "assets" / "avatar.png"
    return local_image(avatar_path) if avatar_path.exists() else None


def session_data(bot: Bot, now: float) -> None:
    path = bot.home / "state.db"
    if not path.exists():
        bot.status = "no history"
        return
    with closing(read_db(path)) as connection:
        available = tables(connection)
        if "sessions" not in available:
            raise ValueError("unsupported state.db: missing sessions")
        fields = columns(connection, "sessions")
        if not {"id", "model", "title", "started_at"} <= fields:
            raise ValueError("unsupported sessions schema")
        profile_filter = " AND COALESCE(s.profile_name,'default')=?" if "profile_name" in fields else ""
        parameters = (bot.name,) if profile_filter else ()
        activity = "COALESCE(s.last_activity_at,s.started_at)" if "last_activity_at" in fields else "s.started_at"
        visible = " AND COALESCE(s.hidden,0)=0" if "hidden" in fields else ""
        # A session without ended_at is often just an idle conversation. Only a
        # live, expiring turn lease is evidence that it is currently working.
        if "session_turn_leases" in available:
            description_field = "s.last_activity_description" if "last_activity_description" in fields else "''"
            running = connection.execute(
                f"SELECT s.model,s.title,{description_field} AS activity_description "
                "FROM sessions s JOIN session_turn_leases l ON l.conversation_id=s.id "
                "WHERE l.expires_at>?" + profile_filter + visible + f" ORDER BY {activity} DESC",
                (now, *parameters),
            ).fetchall()
            if running:
                bot.running = len(running)
                bot.status = "working"
                row = running[0]
                description = row["activity_description"]
                bot.task = row["title"] or description or "Agent turn in progress"
                if row["model"]:
                    bot.model, bot.model_source = row["model"], "connected"
        else:
            raise ValueError("unsupported state.db: no live turn leases")
        source_field = "s.source" if "source" in fields else "'session'"
        ended_field = "s.ended_at" if "ended_at" in fields else "NULL"
        recent = connection.execute(
            f"SELECT s.title,s.model,{activity} AS activity_at,{source_field} AS source,"
            f"{ended_field} AS ended_at,"
            "EXISTS(SELECT 1 FROM session_turn_leases l WHERE l.conversation_id=s.id AND l.expires_at>?) AS working "
            "FROM sessions s WHERE 1=1" + profile_filter + visible + f" ORDER BY {activity} DESC LIMIT 5",
            (now, *parameters),
        ).fetchall()
        bot.history = [
            HistoryEntry(row["activity_at"], row["title"] or "Untitled session",
                         "working" if row["working"] else ("ended" if row["ended_at"] else "recent"),
                         row["model"] or "", row["source"] or "session")
            for row in recent
        ]
        if not bot.running:
            row = connection.execute(
                "SELECT s.model FROM sessions s WHERE s.model IS NOT NULL AND s.model<>''"
                + profile_filter + visible + f" ORDER BY {activity} DESC LIMIT 1", parameters,
            ).fetchone()
            if row:
                bot.model, bot.model_source = row["model"], "last used"
        if "gateway_heartbeats" in available:
            heartbeat = connection.execute(
                "SELECT pid,started_at,last_heartbeat FROM gateway_heartbeats WHERE profile=? "
                "ORDER BY last_heartbeat DESC LIMIT 1", (bot.name,),
            ).fetchone()
            if not bot.running and heartbeat and now - heartbeat["last_heartbeat"] < 180:
                try:
                    process = psutil.Process(heartbeat["pid"])
                    if process.create_time() <= heartbeat["started_at"] + 5:
                        bot.status = "idle"
                except (psutil.NoSuchProcess, psutil.AccessDenied):
                    bot.status = "unknown"


def kanban_data(root: Path, bots: list[Bot], now: float) -> None:
    path = root / "kanban.db"
    if not path.exists():
        return
    by_name = {b.name: b for b in bots}
    with closing(read_db(path)) as connection:
        if "tasks" not in tables(connection):
            raise ValueError("unsupported kanban schema")
        fields = columns(connection, "tasks")
        if not {"assignee", "title", "status", "claim_expires"} <= fields:
            raise ValueError("unsupported kanban task schema")
        rows = connection.execute(
            "SELECT assignee,title,claim_expires FROM tasks WHERE status='running' ORDER BY started_at DESC"
        ).fetchall()
        grouped: dict[str, list[sqlite3.Row]] = {}
        for row in rows:
            grouped.setdefault(row["assignee"], []).append(row)
        for name, tasks in grouped.items():
            if name not in by_name:
                continue
            bot = by_name[name]
            live = [r for r in tasks if r["claim_expires"] and r["claim_expires"] > now]
            if live:
                bot.running = max(bot.running, len(live))
                bot.status = "working"
                bot.task = live[0]["title"]
            elif not bot.running:
                bot.status = "stale task"
                bot.task = tasks[0]["title"]
        if {"created_at", "completed_at"} <= fields:
            for bot in bots:
                recent = connection.execute(
                    "SELECT title,status,claim_expires,COALESCE(completed_at,started_at,created_at) AS activity_at "
                    "FROM tasks WHERE assignee=? ORDER BY activity_at DESC LIMIT 5", (bot.name,),
                ).fetchall()
                for row in recent:
                    status = row["status"]
                    if status == "running" and (not row["claim_expires"] or row["claim_expires"] <= now):
                        status = "stale"
                    bot.history.append(HistoryEntry(row["activity_at"], row["title"], status, source="kanban"))
                bot.history = sorted(bot.history, key=lambda item: item.timestamp, reverse=True)[:5]


def gateway_liveness(root: Path, bots: list[Bot], now: float) -> None:
    path = root / "gateway_state.json"
    if not path.exists():
        return
    state = json.loads(path.read_text(encoding="utf-8-sig"))
    served = state.get("served_profiles", [])
    updated = state.get("updated_at")
    if not updated or not isinstance(served, list):
        return
    age = now - datetime.fromisoformat(updated).timestamp()
    if not -5 <= age < 180:
        return
    try:
        process = psutil.Process(int(state["pid"]))
        if process.create_time() > float(state["start_time"]) + 5:
            return
    except (psutil.NoSuchProcess, psutil.AccessDenied):
        return
    # A multiplexed gateway serves many profiles from one process. It need not
    # have a heartbeat row in every profile's separate session database.
    for bot in bots:
        if bot.name in served and bot.status in {"offline", "unknown", "no history"}:
            bot.status = "ready" if bot.status == "no history" else "idle"


def collect_bots(root: Path, warnings: list[str]) -> list[Bot]:
    if not root.is_dir() or not (root / "config.yaml").exists():
        raise ValueError(f"No Hermes installation at {root}; pass --hermes-home")
    homes = [("default", root)]
    profiles = root / "profiles"
    if profiles.is_dir():
        homes.extend((p.name, p) for p in sorted(profiles.iterdir()) if p.is_dir() and (p / "config.yaml").exists())
    bots = []
    for name, home in homes:
        bot = Bot(name, home, title=name)
        try:
            config = load_yaml(home / "config.yaml")
            model = config.get("model", {})
            bot.model = str(model.get("default") or "not configured") if isinstance(model, dict) else str(model)
            metadata = load_yaml(home / "profile.yaml").get("ui_meta", {}).get("hermes-bots", {})
            bot.title = metadata.get("title") or name
            try:
                bot.avatar = bot_avatar(home, config, metadata)
            except (OSError, ValueError, Image.DecompressionBombError) as error:
                LOG.warning("%s pet/avatar: %s", name, error)
                warnings.append(f"{name}: avatar unavailable")
            session_data(bot, time.time())
        except (OSError, ValueError, sqlite3.Error, yaml.YAMLError) as error:
            LOG.warning("%s: %s", name, type(error).__name__)
            warnings.append(f"{name}: data unavailable")
            bot.status, bot.task = "data error", "Check bridge log"
        bots.append(bot)
    try:
        kanban_data(root, bots, time.time())
    except (OSError, ValueError, sqlite3.Error) as error:
        LOG.warning("Kanban: %s", error)
        warnings.append("Kanban data unavailable")
    try:
        gateway_liveness(root, bots, time.time())
    except (OSError, ValueError, KeyError, TypeError) as error:
        LOG.warning("Gateway state: %s", type(error).__name__)
        warnings.append("Gateway status unavailable")
    return sorted(bots, key=lambda b: (not b.running, b.name))


def collect_activity(bots: list[Bot], now: float, warnings: list[str]) -> ActivityHistogram:
    histogram = ActivityHistogram([0] * 24, now - 24 * 3600, now, available=False)
    databases: dict[Path, set[str]] = {}
    for bot in bots:
        path = bot.home / "state.db"
        if path.exists():
            databases.setdefault(path.resolve(), set()).add(bot.name)
    for path, profiles in databases.items():
        try:
            with closing(read_db(path)) as connection:
                available = tables(connection)
                if not {"messages", "sessions"} <= available:
                    raise ValueError("activity tables unavailable")
                message_fields = columns(connection, "messages")
                session_fields = columns(connection, "sessions")
                if not {"timestamp", "role", "session_id"} <= message_fields or "id" not in session_fields:
                    raise ValueError("unsupported activity schema")
                profile_filter = ""
                parameters: tuple = (histogram.start, histogram.start, histogram.end)
                if "profile_name" in session_fields:
                    placeholders = ",".join("?" for _ in profiles)
                    profile_filter = f" AND COALESCE(s.profile_name,'default') IN ({placeholders})"
                    parameters += tuple(sorted(profiles))
                visible = " AND COALESCE(s.hidden,0)=0" if "hidden" in session_fields else ""
                active = " AND COALESCE(m.active,1)=1" if "active" in message_fields else ""
                # Aggregate only role/time metadata inside SQLite. No message
                # bodies, tool arguments, reasoning, or prompts enter the bridge.
                rows = connection.execute(
                    "SELECT CAST((m.timestamp-?)/3600 AS INTEGER) AS bucket,COUNT(*) AS events "
                    "FROM messages m JOIN sessions s ON s.id=m.session_id "
                    "WHERE m.role='assistant' AND m.timestamp>=? AND m.timestamp<?"
                    + profile_filter + visible + active + " GROUP BY bucket", parameters,
                ).fetchall()
                for row in rows:
                    histogram.bins[row["bucket"]] += row["events"]
                histogram.available = True
        except (OSError, ValueError, sqlite3.Error) as error:
            LOG.warning("Activity database: %s", error)
            histogram.partial = True
    if histogram.partial:
        warnings.append("Activity data incomplete")
    return histogram


def collect(root: Path) -> Snapshot:
    warnings: list[str] = []
    bots = collect_bots(root, warnings)
    now = time.time()
    activity = collect_activity(bots, now, warnings)
    cpu = psutil.cpu_percent(interval=0.3)
    ram = psutil.virtual_memory()
    return Snapshot(bots, cpu, ram.used / 2**30, ram.total / 2**30, gpu_data(warnings), warnings,
                    timestamp=datetime.fromtimestamp(now).astimezone(), activity=activity)


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    if os.name == "nt":
        path = Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts" / ("segoeuib.ttf" if bold else "segoeui.ttf")
        if path.exists():
            return ImageFont.truetype(str(path), size)
    try:
        return ImageFont.truetype("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf", size)
    except OSError:
        return ImageFont.load_default(size=size)


def fit(draw: ImageDraw.ImageDraw, text: str, face: ImageFont.ImageFont, width: int) -> str:
    text = " ".join(str(text).split())
    if draw.textlength(text, font=face) <= width:
        return text
    while text and draw.textlength(text + "...", font=face) > width:
        text = text[:-1]
    return text + "..."


def wrap(draw: ImageDraw.ImageDraw, text: str, face: ImageFont.ImageFont, width: int, lines: int) -> list[str]:
    words = str(text).split()
    result: list[str] = []
    while words and len(result) < lines:
        current = words.pop(0)
        while words and draw.textlength(current + " " + words[0], font=face) <= width:
            current += " " + words.pop(0)
        if len(result) == lines - 1 and words:
            current += " " + " ".join(words)
        result.append(fit(draw, current, face, width))
    return result


def page_buttons(page: int, pages: int) -> list[tuple[int, tuple[int, int, int, int]]]:
    count = min(pages, 7)
    start = min(max(0, page - count // 2), pages - count)
    left = WIDTH // 2 - count * 28
    return [(start + i, (left + i * 56, 494, left + i * 56 + 48, 538)) for i in range(count)]


def button(draw: ImageDraw.ImageDraw, box: tuple[int, int, int, int], label: str, *, selected: bool = False) -> None:
    face = font(17, selected)
    draw.rounded_rectangle(box, radius=5, outline=0, fill=0 if selected else 255)
    x = (box[0] + box[2] - draw.textlength(label, font=face)) / 2
    draw.text((x, box[1] + 10), label, font=face, fill=255 if selected else 0)


def draw_avatar(image: Image.Image, bot: Bot, x: int, y: int) -> None:
    if bot.avatar:
        avatar = ImageOps.contain(bot.avatar, (62, 70), Image.Resampling.NEAREST)
        backing = Image.new("RGBA", avatar.size, "white")
        backing.alpha_composite(avatar)
        image.paste(backing.convert("L"), (x, y))
    else:
        draw = ImageDraw.Draw(image)
        draw.ellipse((x + 2, y + 3, x + 57, y + 58), outline=0, width=2)
        initials = "".join(word[0] for word in bot.title.replace("-", " ").split()[:2]).upper() or "H"
        draw.text((x + 12, y + 17), initials, font=font(19, True), fill=0)


def draw_activity(draw: ImageDraw.ImageDraw, histogram: ActivityHistogram | None) -> None:
    left, right, top, baseline = 612, 940, 451, 476
    draw.text((580, 431), "ACTIVITY / HOUR - 24H", font=font(12, True), fill=0)
    if histogram is None or not histogram.available:
        draw.text((612, 454), "Activity unavailable", font=font(13), fill=0)
        return
    total = f"{sum(histogram.bins):,} msgs" + (" *" if histogram.partial else "")
    draw.text((right - draw.textlength(total, font=font(12)), 431), total, font=font(12), fill=0)
    peak = max(histogram.bins)
    draw.line((left, baseline, right, baseline), fill=0)
    if peak:
        draw.text((580, 447), str(peak), font=font(10), fill=0)
        draw.line((left, top, right, top), fill=210)
        step = (right - left) / len(histogram.bins)
        for index, count in enumerate(histogram.bins):
            if count:
                x = left + int(index * step) + 1
                height = max(1, round(count / peak * (baseline - top)))
                draw.rectangle((x, baseline - height, left + int((index + 1) * step) - 2, baseline - 1), fill=0)
    else:
        draw.text((680, 452), "No recorded activity", font=font(12), fill=0)
    draw.text((left, 479), "-24h", font=font(10), fill=0)
    draw.text(((left + right) // 2 - 12, 479), "-12h", font=font(10), fill=0)
    draw.text((right - draw.textlength("now", font=font(10)), 479), "now", font=font(10), fill=0)


def render(snapshot: Snapshot, page: int, interval: int) -> Image.Image:
    image = Image.new("L", (WIDTH, HEIGHT), 255)
    draw = ImageDraw.Draw(image)
    large, heading, body, small = font(28, True), font(19, True), font(16), font(13)
    pages = max(1, math.ceil(len(snapshot.bots) / CARDS_PER_PAGE))
    page %= pages
    working = sum(b.running > 0 for b in snapshot.bots)
    draw.text((20, 10), "HERMES / AGENT FIELD NOTES", font=large, fill=0)
    subtitle = f"{len(snapshot.bots)} bots / {working} working / page {page + 1} of {pages} / tap a bot"
    if snapshot.warnings:
        subtitle = "DATA WARNING: " + "; ".join(snapshot.warnings)
    draw.text((20, 47), fit(draw, subtitle, body, 495), font=body, fill=0)
    stamp = snapshot.timestamp.strftime("%a %d %b  %H:%M %Z")
    draw.text((WIDTH - 20 - draw.textlength(stamp, font=body), 48), stamp, font=body, fill=0)
    draw.line((20, 76, 940, 76), fill=0, width=2)
    for index, bot in enumerate(snapshot.bots[page * CARDS_PER_PAGE:(page + 1) * CARDS_PER_PAGE]):
        x, y = 20 + (index % 2) * 470, 86 + (index // 2) * 112
        draw.rounded_rectangle((x, y, x + 450, y + 103), radius=7, outline=0, width=1)
        draw_avatar(image, bot, x + 8, y + 10)
        left, text_width = x + 80, 359
        draw.text((left, y + 5), fit(draw, bot.title, heading, 250), font=heading, fill=0)
        status = bot.status.upper()
        draw.text((x + 440 - draw.textlength(status, font=small), y + 10), status, font=small, fill=0)
        model = f"{bot.model_source}: {bot.model}"
        draw.text((left, y + 31), fit(draw, model, small, text_width), font=small, fill=0)
        task = f"[{bot.running}] {bot.task}" if bot.running > 1 else bot.task
        for line_index, line in enumerate(wrap(draw, task, body, text_width, 2)):
            draw.text((left, y + 51 + line_index * 20), line, font=body, fill=0)
    draw.line((20, 428, 940, 428), fill=0, width=2)
    draw.text((20, 432), f"CPU  {snapshot.cpu:.0f}%", font=heading, fill=0)
    draw.text((200, 432), f"RAM  {snapshot.ram_used:.1f} / {snapshot.ram_total:.1f} GiB", font=heading, fill=0)
    if snapshot.gpus:
        for index, gpu in enumerate(snapshot.gpus[:2]):
            used = f"{gpu.used / 1024:.1f}" if gpu.used is not None else "?"
            total = f"{gpu.total / 1024:.1f}" if gpu.total is not None else "?"
            utilization = f"{gpu.utilization:.0f}%" if gpu.utilization is not None else "N/A"
            memory = f"{gpu.memory_label} {used} / {total}"
            if gpu.shared is not None:
                shared_used, shared_total = (f"{value / 1024:.1f}" if value is not None else "?"
                                             for value in gpu.shared)
                memory = f"{gpu.memory_label} {used}/{total} + shared {shared_used}/{shared_total}"
            label = f"GPU {index + 1}  {utilization}   {memory} GiB   {gpu.name}"
            draw.text((20, 457 + index * 17), fit(draw, label, small, 540), font=small, fill=0)
    else:
        draw.text((20, 457), "GPU metrics unavailable - see bridge log", font=body, fill=0)
    draw.text((510, 435), f"{interval // 60}m data", font=font(11), fill=0)
    draw_activity(draw, snapshot.activity)
    button(draw, (20, 494, 180, 538), "< Previous")
    button(draw, (780, 494, 940, 538), "Next >")
    for target, box in page_buttons(page, pages):
        button(draw, box, str(target + 1), selected=target == page)
    return image


def render_detail(snapshot: Snapshot, bot: Bot, interval: int) -> Image.Image:
    image = Image.new("L", (WIDTH, HEIGHT), 255)
    draw = ImageDraw.Draw(image)
    draw_avatar(image, bot, 20, 5)
    draw.text((100, 8), fit(draw, bot.title, font(28, True), 820), font=font(28, True), fill=0)
    stamp = snapshot.timestamp.strftime("%d %b %H:%M")
    draw.text((100, 48), f"{bot.status.upper()} / {bot.running} running / snapshot {stamp} / {interval // 60} min samples",
              font=font(16), fill=0)
    draw.line((20, 80, 940, 80), fill=0, width=2)
    for index, line in enumerate(wrap(draw, f"Model ({bot.model_source}): {bot.model}", font(18), 920, 2)):
        draw.text((20, 88 + index * 22), line, font=font(18), fill=0)
    draw.text((20, 138), "CURRENT TASK", font=font(17, True), fill=0)
    for index, line in enumerate(wrap(draw, bot.task, font(19), 920, 2)):
        draw.text((20, 161 + index * 24), line, font=font(19), fill=0)
    draw.text((20, 214), "RECENT ACTIVITY / newest first", font=font(17, True), fill=0)
    if not bot.history:
        draw.text((20, 254), "No recorded session or task history.", font=font(18), fill=0)
    for index, entry in enumerate(bot.history[:5]):
        y = 243 + index * 49
        when = datetime.fromtimestamp(entry.timestamp).astimezone().strftime("%d %b %H:%M")
        label = f"{when} / {entry.source} / {entry.status}"
        if entry.model:
            label += f" / {entry.model}"
        draw.text((20, y), fit(draw, label, font(13), 920), font=font(13), fill=0)
        draw.text((20, y + 17), fit(draw, entry.title, font(18), 920), font=font(18), fill=0)
        draw.line((20, y + 45, 940, y + 45), fill=210)
    button(draw, (20, 494, 180, 538), "< All bots")
    draw.text((220, 508), "Local history metadata only; no chat transcripts", font=font(14), fill=0)
    button(draw, (780, 494, 940, 538), "Next bot >")
    return image


def render_view(snapshot: Snapshot, view: ViewState, interval: int) -> Image.Image:
    bot = next((bot for bot in snapshot.bots if bot.name == view.selected), None)
    if bot:
        return render_detail(snapshot, bot, interval)
    view.selected = None
    view.page %= max(1, math.ceil(len(snapshot.bots) / CARDS_PER_PAGE))
    return render(snapshot, view.page, interval)


def handle_event(snapshot: Snapshot, view: ViewState, line: bytes) -> bool:
    pages = max(1, math.ceil(len(snapshot.bots) / CARDS_PER_PAGE))
    previous = (view.page, view.selected)

    def next_bot() -> None:
        index = next((i for i, bot in enumerate(snapshot.bots) if bot.name == view.selected), -1)
        if snapshot.bots:
            index = (index + 1) % len(snapshot.bots)
            view.selected = snapshot.bots[index].name
            view.page = index // CARDS_PER_PAGE

    if line == b"EVENT BUTTON SHORT":
        if view.selected is None:
            view.page = (view.page + 1) % pages
        else:
            next_bot()
    elif line == b"EVENT BUTTON LONG":
        if view.selected is not None:
            view.selected = None
        elif snapshot.bots:
            view.selected = snapshot.bots[min(view.page * CARDS_PER_PAGE, len(snapshot.bots) - 1)].name
    else:
        parts = line.split()
        if len(parts) != 4 or parts[:2] != [b"EVENT", b"TAP"]:
            return False
        try:
            x, y = int(parts[2]), int(parts[3])
        except ValueError:
            return False
        if not (0 <= x < WIDTH and 0 <= y < HEIGHT):
            return False
        if 494 <= y <= 538:
            if 20 <= x <= 180:
                if view.selected is not None:
                    view.selected = None
                else:
                    view.page = (view.page - 1) % pages
            elif 780 <= x <= 940:
                if view.selected is not None:
                    next_bot()
                else:
                    view.page = (view.page + 1) % pages
            elif view.selected is None:
                for target, box in page_buttons(view.page, pages):
                    if box[0] <= x <= box[2]:
                        view.page = target
                        break
        elif view.selected is None:
            for index in range(CARDS_PER_PAGE):
                left, top = 20 + index % 2 * 470, 86 + index // 2 * 112
                bot_index = view.page * CARDS_PER_PAGE + index
                if left <= x <= left + 450 and top <= y <= top + 103 and bot_index < len(snapshot.bots):
                    view.selected = snapshot.bots[bot_index].name
                    break
    return previous != (view.page, view.selected)


def pack_frame(image: Image.Image) -> bytes:
    if image.size != (WIDTH, HEIGHT):
        raise ValueError("frame must be 960x540")
    pixels = image.convert("L").tobytes()
    return bytes((pixels[i] >> 4) | (pixels[i + 1] & 0xF0) for i in range(0, len(pixels), 2))


def choose_port(requested: str | None) -> str:
    if requested:
        return requested
    candidates = [p.device for p in list_ports.comports() if p.vid == 0x303A and p.pid == 0x1001]
    if len(candidates) != 1:
        raise ValueError(f"Expected one ESP32-S3 USB port, found {len(candidates)}; pass --port")
    return candidates[0]


def read_until(device: serial.Serial, prefix: bytes, timeout: float, *, keepalive: bool = False) -> bytes:
    deadline = time.monotonic() + timeout
    next_poll = time.monotonic() + 2
    last_line = b""
    while time.monotonic() < deadline:
        line = device.readline().strip()
        if line:
            last_line = line
        if line.startswith(b"ERR "):
            raise RuntimeError(line.decode("ascii", errors="replace"))
        if line.startswith(prefix):
            return line
        if keepalive and time.monotonic() >= next_poll:
            # Keep native USB CDC responsive while the blocking waveform runs.
            # STATUS bytes queue after the complete payload, never inside it.
            device.write(b"STATUS\n")
            next_poll = time.monotonic() + 2
    detail = f"; last response: {last_line.decode('ascii', errors='replace')}" if last_line else ""
    raise TimeoutError(f"No {prefix.decode().strip()} response from screen{detail}")


def open_device(port: str) -> serial.Serial:
    device = serial.Serial(baudrate=115200, timeout=0.5, write_timeout=20)
    # Set control lines before opening: an open with pyserial's default asserted
    # DTR/RTS can reset native-USB ESP32 boards and restart the cooldown.
    device.dtr = False
    device.rts = False
    device.port = port
    return device


def handshake(device: serial.Serial, *, interactive: bool = False) -> None:
    time.sleep(2)
    device.reset_input_buffer()
    device.write(b"HELLO\n")
    ready = read_until(device, b"READY ", 20)
    accepted = {b"READY HERMES47 2"} if interactive else {b"READY HERMES47 1", b"READY HERMES47 2"}
    if ready not in accepted:
        raise RuntimeError(f"Incompatible firmware: {ready!r}; flash current PlatformIO firmware")


def transfer_frame(device: serial.Serial, frame: bytes, *, navigation: bool = False, wake: bool = False) -> float:
    if len(frame) != WIDTH * HEIGHT // 2:
        raise ValueError("incorrect frame length")
    crc = zlib.crc32(frame)
    if wake:
        # Re-arm the receiver and wake native USB after a long idle period.
        # HELLO deliberately preserves a physical navigation grant.
        device.write(b"HELLO\n")
        if read_until(device, b"READY ", 5) != b"READY HERMES47 2":
            raise RuntimeError("Interactive firmware handshake failed")
    prefix = b"NAVSTATUS " if navigation else b"STATUS "
    device.write(prefix.strip() + b"\n")
    status = read_until(device, prefix, 3).split()
    if len(status) != 3:
        raise RuntimeError("Invalid screen status response")
    if navigation and status[1] != b"1":
        raise RuntimeError("Navigation requires a fresh physical touch or button press")
    remaining = int(status[2]) / 1000
    if remaining > 0:
        LOG.info("Screen refresh guard: waiting %.1fs", remaining)
        return remaining + 1
    packet = HEADER.pack(MAGIC, 2 if navigation else 1, len(frame), crc) + frame
    # Small, paced USB writes keep the ESP32 CDC receive buffer from overflowing.
    for offset in range(0, len(packet), 1024):
        chunk = packet[offset:offset + 1024]
        if device.write(chunk) != len(chunk):
            raise IOError("Incomplete USB write")
        time.sleep(0.005)
    device.flush()
    response = read_until(device, b"ACK ", 90, keepalive=True)
    if response != f"ACK {crc}".encode("ascii"):
        raise RuntimeError(f"Frame acknowledgement mismatch: {response!r}")
    LOG.info("Screen acknowledged frame crc=%d", crc)
    return 0


def send_frame(port: str, frame: bytes) -> float:
    if len(frame) != WIDTH * HEIGHT // 2:
        raise ValueError("incorrect frame length")
    device = open_device(port)
    with device:
        handshake(device)
        return transfer_frame(device, frame)


def run_dashboard(args: argparse.Namespace, snapshot: Snapshot, view: ViewState) -> int:
    sample_due = time.monotonic() + args.interval
    while True:
        try:
            with open_device(choose_port(args.port)) as device:
                handshake(device, interactive=True)
                device.write(b"CAPS\n")
                capabilities = read_until(device, b"CAPS ", 5)
                if capabilities not in {b"CAPS TOUCH 1 BUTTON 1", b"CAPS TOUCH 0 BUTTON 1"}:
                    raise RuntimeError(f"Invalid input capabilities: {capabilities!r}")
                LOG.info("Input capabilities: %s", capabilities.decode("ascii"))
                if b"TOUCH 0" in capabilities:
                    LOG.warning("No touch controller detected; use short button presses to advance, hold to select/back")
                device.write(b"CANCEL\n")
                read_until(device, b"CANCELLED", 3)
                shown: Snapshot | None = None
                auto_due = time.monotonic()
                next_keepalive = time.monotonic() + 10
                while True:
                    now = time.monotonic()
                    if now >= sample_due:
                        snapshot = collect(args.hermes_home)
                        sample_due = time.monotonic() + args.interval
                    if now >= auto_due:
                        previous_page = view.page
                        if shown is not None and view.selected is None:
                            view.page = (view.page + 1) % max(1, math.ceil(len(snapshot.bots) / CARDS_PER_PAGE))
                        delay = transfer_frame(device, pack_frame(render_view(snapshot, view, args.interval)), wake=True)
                        if delay:
                            view.page = previous_page
                            auto_due = time.monotonic() + delay
                        else:
                            shown = snapshot
                            auto_due = time.monotonic() + args.interval
                            LOG.info("Updated %s view, page %d", "detail" if view.selected else "fleet", view.page + 1)
                    line = device.readline().strip()
                    if line.startswith(b"ERR "):
                        raise RuntimeError(line.decode("ascii", errors="replace"))
                    if line.startswith(b"EVENT "):
                        previous_view = ViewState(view.page, view.selected)
                        changed = shown is None or handle_event(shown, view, line)
                        if changed:
                            delay = transfer_frame(device, pack_frame(render_view(snapshot, view, args.interval)), navigation=True, wake=True)
                            if delay:
                                view.page, view.selected = previous_view.page, previous_view.selected
                                device.write(b"CANCEL\n")
                            else:
                                shown = snapshot
                                auto_due = time.monotonic() + args.interval
                                LOG.info("Navigation: %s view, page %d", "detail" if view.selected else "fleet", view.page + 1)
                        else:
                            device.write(b"CANCEL\n")
                    if time.monotonic() >= next_keepalive:
                        device.write(b"STATUS\n")
                        next_keepalive = time.monotonic() + 10
        except (OSError, ValueError, sqlite3.Error, serial.SerialException, RuntimeError, TimeoutError) as error:
            LOG.error("%s", error)
            time.sleep(20)


def parser() -> argparse.ArgumentParser:
    result = argparse.ArgumentParser(description=__doc__)
    result.add_argument("--hermes-home", type=Path, default=hermes_home())
    result.add_argument("--port", help="USB serial port, e.g. COM8 (otherwise auto-detect)")
    result.add_argument("--interval", type=int, default=MIN_INTERVAL, help="sample interval, minimum 300 seconds")
    result.add_argument("--page", type=int, default=1, help="first page, numbered from 1")
    result.add_argument("--bot", help="start with one bot profile's recent-activity detail view")
    result.add_argument("--once", action="store_true", help="send one snapshot and exit")
    result.add_argument("--preview", type=Path, help="write one local PNG without accessing USB")
    result.add_argument("--log-file", type=Path, help="optional diagnostic log (no prompts or credentials)")
    return result


def main(argv: list[str] | None = None) -> int:
    args = parser().parse_args(argv)
    if args.interval < MIN_INTERVAL or args.page < 1:
        parser().error("--interval must be >=300 seconds and --page must be >=1")
    handlers: list[logging.Handler] = [logging.StreamHandler()]
    if args.log_file:
        handlers.append(logging.FileHandler(args.log_file, encoding="utf-8"))
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s", handlers=handlers)
    try:
        snapshot = collect(args.hermes_home)
        if args.bot and not any(bot.name == args.bot for bot in snapshot.bots):
            raise ValueError("Unknown --bot profile")
        view = ViewState(args.page - 1, args.bot)
        if args.preview:
            render_view(snapshot, view, args.interval).save(args.preview)
            LOG.info("Wrote preview: %s (%d bots)", args.preview, len(snapshot.bots))
            return 0
        if args.once:
            delay = send_frame(choose_port(args.port), pack_frame(render_view(snapshot, view, args.interval)))
            if delay:
                LOG.error("Screen has refreshed recently; retry in %.0f seconds", delay)
                return 1
            return 0
        return run_dashboard(args, snapshot, view)
    except KeyboardInterrupt:
        LOG.info("Bridge stopped")
        return 0
    except (OSError, ValueError, sqlite3.Error, serial.SerialException, RuntimeError, TimeoutError) as error:
        LOG.error("%s", error)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
