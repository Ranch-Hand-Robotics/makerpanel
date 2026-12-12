import io
import itertools
import json
from collections import deque
from pathlib import Path
import sqlite3
import struct
import tempfile
import time
import unittest
from types import SimpleNamespace
from unittest.mock import patch
import zlib

from PIL import Image, ImageChops, ImageDraw

import bridge
import gpu_metrics


class Fixture(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        (self.root / "config.yaml").write_text("model:\n  default: configured-model\n", encoding="utf-8")

    def database(self):
        connection = sqlite3.connect(self.root / "state.db")
        self.addCleanup(connection.close)
        connection.executescript("""
            CREATE TABLE sessions (
                id TEXT, model TEXT, title TEXT, started_at REAL, last_activity_at REAL,
                last_activity_description TEXT, profile_name TEXT, ended_at REAL
            );
            CREATE TABLE session_turn_leases (conversation_id TEXT, expires_at REAL);
            CREATE TABLE gateway_heartbeats (profile TEXT,pid INTEGER,started_at REAL,last_heartbeat REAL);
        """)
        return connection

    def activity_database(self, root=None):
        root = root or self.root
        root.mkdir(parents=True, exist_ok=True)
        connection = sqlite3.connect(root / "state.db")
        self.addCleanup(connection.close)
        connection.executescript("""
            CREATE TABLE sessions (id TEXT, profile_name TEXT, hidden INTEGER DEFAULT 0, system_prompt TEXT);
            CREATE TABLE messages (
                session_id TEXT, role TEXT, timestamp REAL, active INTEGER DEFAULT 1,
                content TEXT, reasoning TEXT, tool_calls TEXT
            );
        """)
        return connection

    def test_activity_hour_boundaries_visibility_roles_and_future_records(self):
        now = 1700000000.25
        start = now - 86400
        with self.activity_database() as connection:
            connection.executemany("INSERT INTO sessions VALUES (?,?,?,NULL)",
                                   [("visible", "default", 0), ("hidden", "default", 1),
                                    ("other", "other", 0), ("legacy", None, 0)])
            records = [
                ("visible", "assistant", start - 1, 1),
                ("visible", "assistant", start, 1),
                ("visible", "assistant", start + 3599.5, 1),
                ("visible", "assistant", start + 3600, 1),
                ("visible", "assistant", now - 0.1, 1),
                ("visible", "assistant", now, 1),
                ("visible", "assistant", now + 60, 1),
                ("visible", "user", now - 1, 1),
                ("visible", "tool", now - 1, 1),
                ("visible", "assistant", now - 1, 0),
                ("hidden", "assistant", now - 1, 1),
                ("other", "assistant", now - 1, 1),
                ("legacy", "assistant", start + 7200, 1),
            ]
            connection.executemany(
                "INSERT INTO messages (session_id,role,timestamp,active) VALUES (?,?,?,?)", records,
            )
        warnings = []
        histogram = bridge.collect_activity([bridge.Bot("default", self.root)], now, warnings)
        self.assertEqual(histogram.bins, [2, 1, 1] + [0] * 20 + [1])
        self.assertEqual((histogram.start, histogram.end), (start, now))
        self.assertTrue(histogram.available)
        self.assertFalse(histogram.partial)
        self.assertEqual(warnings, [])

    def test_activity_combines_profiles_and_reads_shared_database_once(self):
        now = 1700000000
        other_root = self.root / "profiles" / "example"
        with self.activity_database() as connection:
            connection.executemany("INSERT INTO sessions VALUES (?,?,0,NULL)",
                                   [("main", "default"), ("shared", "shared"), ("excluded", "excluded")])
            connection.executemany("INSERT INTO messages (session_id,role,timestamp) VALUES (?,'assistant',?)",
                                   [(identity, now - 1) for identity in ("main", "shared", "excluded")])
        with self.activity_database(other_root) as connection:
            connection.execute("INSERT INTO sessions VALUES ('separate','example',0,NULL)")
            connection.execute("INSERT INTO messages (session_id,role,timestamp) VALUES ('separate','assistant',?)",
                               (now - 1,))
        bots = [bridge.Bot("default", self.root), bridge.Bot("default", self.root),
                bridge.Bot("shared", self.root), bridge.Bot("example", other_root)]
        with patch("bridge.read_db", wraps=bridge.read_db) as read:
            histogram = bridge.collect_activity(bots, now, [])
        self.assertEqual(read.call_count, 2)
        self.assertEqual(histogram.bins, [0] * 23 + [3])

    def test_activity_query_reads_only_allowed_metadata(self):
        now = 1700000000
        with self.activity_database() as connection:
            connection.execute("INSERT INTO sessions VALUES ('example','default',0,'PRIVATE_TEST_PROMPT')")
            connection.execute(
                "INSERT INTO messages VALUES ('example','assistant',?,1,?,?,?)",
                (now - 1, "PRIVATE_TEST_BODY", "PRIVATE_TEST_REASONING", "PRIVATE_TEST_TOOLS"),
            )
        original_read = bridge.read_db
        allowed = {"messages": {"role", "timestamp", "session_id", "active", ""},
                   "sessions": {"id", "profile_name", "hidden", ""},
                   "sqlite_master": {"name", "type", ""}}

        def metadata_only(path):
            connection = original_read(path)
            connection.set_authorizer(
                lambda action, table, column, *_: sqlite3.SQLITE_DENY
                if action == sqlite3.SQLITE_READ and column not in allowed.get(table, set())
                else sqlite3.SQLITE_OK
            )
            return connection

        warnings = []
        with patch("bridge.read_db", side_effect=metadata_only):
            histogram = bridge.collect_activity([bridge.Bot("default", self.root)], now, warnings)
        self.assertEqual(sum(histogram.bins), 1)
        self.assertTrue(histogram.available)
        self.assertEqual(warnings, [])

    def test_activity_zero_missing_partial_and_failed_sources_are_distinct(self):
        bots = [bridge.Bot("default", self.root)]
        self.assertFalse(bridge.collect_activity(bots, 1700000000, []).available)
        with self.activity_database() as connection:
            pass
        empty = bridge.collect_activity(bots, 1700000000, [])
        self.assertTrue(empty.available)
        self.assertFalse(empty.partial)
        self.assertEqual(sum(empty.bins), 0)
        with connection:
            connection.execute("DROP TABLE messages")
        warnings = []
        with self.assertLogs("hermes-paper", level="WARNING"):
            failed = bridge.collect_activity(bots, 1700000000, warnings)
        self.assertFalse(failed.available)
        self.assertTrue(failed.partial)
        self.assertEqual(warnings, ["Activity data incomplete"])
        other_root = self.root / "profiles" / "example"
        with self.activity_database(other_root):
            pass
        with self.assertLogs("hermes-paper", level="WARNING"):
            partial = bridge.collect_activity(bots + [bridge.Bot("example", other_root)], 1700000000, [])
        self.assertTrue(partial.available)
        self.assertTrue(partial.partial)

    def test_histogram_bars_scale_and_do_not_displace_cards_or_navigation(self):
        bins = [0] * 24
        bins[0], bins[12], bins[23] = 4, 2, 1
        histogram = bridge.ActivityHistogram(bins, 1700000000 - 86400, 1700000000)
        image = Image.new("L", (960, 540), 255)
        bridge.draw_activity(ImageDraw.Draw(image), histogram)
        self.assertEqual(image.getpixel((615, 452)), 0)
        self.assertEqual(image.getpixel((779, 460)), 255)
        self.assertEqual(image.getpixel((779, 466)), 0)
        self.assertEqual(image.getpixel((930, 466)), 255)
        self.assertEqual(image.getpixel((930, 472)), 0)
        self.assertEqual(image.getpixel((635, 470)), 255)
        snapshot = bridge.Snapshot([bridge.Bot("example", self.root, title="Example bot")],
                                   20, 10, 32, [bridge.GPU("Example GPU", 1024, 4096, 8)])
        before = bridge.render(snapshot, 0, 300)
        snapshot.activity = histogram
        after = bridge.render(snapshot, 0, 300)
        changed = ImageChops.difference(before, after).getbbox()
        self.assertIsNotNone(changed)
        self.assertGreaterEqual(changed[0], 580)
        self.assertGreaterEqual(changed[1], 430)
        self.assertLess(changed[3], 494)
        for value in (bridge.ActivityHistogram([0] * 24, 0, 86400),
                      bridge.ActivityHistogram(bins, 0, 86400, partial=True),
                      bridge.ActivityHistogram([0] * 24, 0, 86400, available=False)):
            snapshot.activity = value
            self.assertEqual(bridge.render(snapshot, 0, 300).size, (960, 540))

    def test_idle_open_session_is_not_a_running_task(self):
        now = time.time()
        with self.database() as connection:
            connection.execute("INSERT INTO sessions VALUES (?,?,?,?,?,?,?,?)",
                               ("idle", "last-model", "Old task", now, now, "", "default", None))
        warnings = []
        bot = bridge.collect_bots(self.root, warnings)[0]
        self.assertEqual(bot.running, 0)
        self.assertEqual((bot.model, bot.model_source), ("last-model", "last used"))
        self.assertEqual(warnings, [])

    def test_only_unexpired_lease_runs_and_uses_actual_model(self):
        now = time.time()
        with self.database() as connection:
            for identity, profile in [("active", "default"), ("expired", "default"), ("other", "other")]:
                connection.execute("INSERT INTO sessions VALUES (?,?,?,?,?,?,?,?)",
                                   (identity, identity + "-model", identity + "-task", now, now, "", profile, None))
            connection.executemany("INSERT INTO session_turn_leases VALUES (?,?)",
                                   [("active", now + 60), ("expired", now - 60), ("other", now + 60)])
        bot = bridge.collect_bots(self.root, [])[0]
        self.assertEqual((bot.running, bot.status, bot.model, bot.task),
                         (1, "working", "active-model", "active-task"))

    def test_hidden_active_session_does_not_affect_dashboard(self):
        now = time.time()
        with self.database() as connection:
            connection.execute("ALTER TABLE sessions ADD COLUMN hidden INTEGER")
            connection.executemany("INSERT INTO sessions VALUES (?,?,?,?,?,?,?,?,?)", [
                ("visible", "visible-model", "visible-task", now - 1, now - 1, "", "default", None, None),
                ("hidden", "hidden-model", "hidden-task", now, now, "", "default", None, 1),
            ])
            connection.executemany("INSERT INTO session_turn_leases VALUES (?,?)",
                                   [("visible", now + 60), ("hidden", now + 60)])
        bot = bridge.collect_bots(self.root, [])[0]
        self.assertEqual((bot.running, bot.status, bot.model, bot.task),
                         (1, "working", "visible-model", "visible-task"))
        self.assertEqual([entry.title for entry in bot.history], ["visible-task"])
        with connection:
            connection.execute("UPDATE sessions SET hidden=1")
        bot = bridge.collect_bots(self.root, [])[0]
        self.assertEqual((bot.running, bot.status, bot.model, bot.task),
                         (0, "offline", "configured-model", "No running task"))
        self.assertEqual(bot.history, [])

    def test_last_used_model_excludes_hidden_sessions(self):
        now = time.time()
        with self.database() as connection:
            connection.execute("ALTER TABLE sessions ADD COLUMN hidden INTEGER")
            connection.executemany("INSERT INTO sessions VALUES (?,?,?,?,?,?,?,?,?)", [
                ("visible", "visible-model", "visible-task", now - 1, now - 1, "", "default", None, 0),
                ("hidden", "hidden-model", "hidden-task", now, now, "", "default", None, 1),
            ])
        bot = bridge.collect_bots(self.root, [])[0]
        self.assertEqual((bot.running, bot.model, bot.model_source), (0, "visible-model", "last used"))
        with connection:
            connection.execute("UPDATE sessions SET hidden=1")
        bot = bridge.collect_bots(self.root, [])[0]
        self.assertEqual((bot.running, bot.model, bot.model_source), (0, "configured-model", "configured"))

    def test_gateway_logical_start_can_follow_process_start(self):
        now = time.time()
        with self.database() as connection:
            connection.execute("INSERT INTO gateway_heartbeats VALUES (?,?,?,?)",
                               ("default", 123, now - 100, now))
        with patch("bridge.psutil.Process") as process:
            process.return_value.create_time.return_value = now - 200
            self.assertEqual(bridge.collect_bots(self.root, [])[0].status, "idle")
            process.return_value.create_time.return_value = now - 10
            self.assertEqual(bridge.collect_bots(self.root, [])[0].status, "offline")

    def test_missing_lease_schema_is_visible_not_false_idle(self):
        with self.database() as connection:
            connection.execute("DROP TABLE session_turn_leases")
        warnings = []
        self.assertEqual(bridge.collect_bots(self.root, warnings)[0].status, "data error")
        self.assertTrue(warnings)

    def test_multiplexed_gateway_serves_profiles_without_individual_heartbeats(self):
        now = time.time()
        with self.database():
            pass
        state = {"served_profiles": ["default"], "pid": 123, "start_time": now - 100,
                 "updated_at": bridge.datetime.fromtimestamp(now).astimezone().isoformat()}
        path = self.root / "gateway_state.json"
        path.write_text(json.dumps(state), encoding="utf-8")
        with patch("bridge.psutil.Process") as process:
            process.return_value.create_time.return_value = now - 200
            self.assertEqual(bridge.collect_bots(self.root, [])[0].status, "idle")
            state["updated_at"] = bridge.datetime.fromtimestamp(now - 600).astimezone().isoformat()
            path.write_text(json.dumps(state), encoding="utf-8")
            self.assertEqual(bridge.collect_bots(self.root, [])[0].status, "offline")

    def test_expired_kanban_claim_is_marked_stale(self):
        with self.database():
            pass
        with sqlite3.connect(self.root / "kanban.db") as connection:
            self.addCleanup(connection.close)
            connection.execute("CREATE TABLE tasks(assignee TEXT,title TEXT,status TEXT,claim_expires REAL,started_at REAL)")
            connection.execute("INSERT INTO tasks VALUES ('default','Check board','running',?,?)",
                               (time.time() - 10, time.time() - 100))
        bot = bridge.collect_bots(self.root, [])[0]
        self.assertEqual((bot.running, bot.status, bot.task), (0, "stale task", "Check board"))

    def test_pet_is_first_idle_frame_with_alpha(self):
        directory = self.root / "pets" / "cat"
        directory.mkdir(parents=True)
        image = Image.new("RGBA", (384, 416), (255, 0, 0, 255))
        image.paste((0, 0, 255, 255), (192, 0, 384, 208))
        image.save(directory / "spritesheet.png")
        result = bridge.bot_avatar(self.root, {"display": {"pet": {"slug": "cat"}}}, {})
        self.assertEqual(result.size, (192, 208))
        self.assertEqual(result.getpixel((191, 0)), (255, 0, 0, 255))
        with self.assertRaises(ValueError):
            bridge.bot_avatar(self.root, {"display": {"pet": {"slug": "../escape"}}}, {})

    def test_all_profiles_are_rotated_in_pages(self):
        bots = [bridge.Bot(f"Bot {i}", self.root, title=f"Bot {i}") for i in range(14)]
        snapshot = bridge.Snapshot(bots, 20, 10, 32, [bridge.GPU("Test GPU", 1024, 4096, 8)])
        first = bridge.render(snapshot, 0, 300)
        second = bridge.render(snapshot, 1, 300)
        self.assertEqual(first.size, (960, 540))
        self.assertNotEqual(first.tobytes(), second.tobytes())
        self.assertEqual(first.tobytes(), bridge.render(snapshot, 3, 300).tobytes())

    def test_read_only_connection_cannot_write(self):
        with self.database():
            pass
        connection = bridge.read_db(self.root / "state.db")
        try:
            with self.assertRaises(sqlite3.OperationalError):
                connection.execute("DELETE FROM sessions")
        finally:
            connection.close()

    def test_history_is_limited_ordered_and_does_not_read_prompts(self):
        now = time.time()
        with self.database() as connection:
            connection.execute("ALTER TABLE sessions ADD COLUMN system_prompt TEXT")
            connection.execute("ALTER TABLE sessions ADD COLUMN hidden INTEGER DEFAULT 0")
            for index in range(8):
                connection.execute(
                    "INSERT INTO sessions VALUES (?,?,?,?,?,?,?,?,?,?)",
                    (str(index), "example-model", f"Example task {index}", now + index, now + index, "",
                     "default", now + index, "PRIVATE_TEST_PROMPT", index == 7),
                )
        original_read = bridge.read_db

        def metadata_only(path):
            connection = original_read(path)
            connection.set_authorizer(
                lambda action, table, column, *_: sqlite3.SQLITE_DENY
                if action == sqlite3.SQLITE_READ and (table == "messages" or column == "system_prompt")
                else sqlite3.SQLITE_OK
            )
            return connection

        with patch("bridge.read_db", side_effect=metadata_only):
            bot = bridge.collect_bots(self.root, [])[0]
        self.assertEqual([entry.title for entry in bot.history], [f"Example task {i}" for i in range(6, 1, -1)])
        self.assertEqual(bot.status, "offline")
        self.assertNotIn("PRIVATE_TEST_PROMPT", repr(bot.history))

    def test_kanban_history_merges_by_time_and_marks_expired_claims_stale(self):
        now = time.time()
        with self.database() as connection:
            connection.execute("INSERT INTO sessions VALUES (?,?,?,?,?,?,?,?)",
                               ("session", "example-model", "Example session", now - 30, now - 30, "",
                                "default", now - 30))
        with sqlite3.connect(self.root / "kanban.db") as connection:
            self.addCleanup(connection.close)
            connection.execute(
                "CREATE TABLE tasks(assignee TEXT,title TEXT,status TEXT,claim_expires REAL,"
                "started_at REAL,created_at REAL,completed_at REAL)"
            )
            connection.execute("INSERT INTO tasks VALUES (?,?,?,?,?,?,?)",
                               ("default", "Example stale task", "running", now - 10, now - 10, now - 60, None))
        bot = bridge.collect_bots(self.root, [])[0]
        self.assertEqual([(entry.title, entry.status) for entry in bot.history],
                         [("Example stale task", "stale"), ("Example session", "ended")])


class NavigationTests(unittest.TestCase):
    def snapshot(self):
        bots = [bridge.Bot(f"example-{i}", Path("."), title=f"Example bot {i}") for i in range(14)]
        bots[0].history = [bridge.HistoryEntry(1700000000, "Example completed task", "ended", "example-model")]
        return bridge.Snapshot(bots, 15, 8, 32, [])

    def test_page_arrows_numbers_bot_details_and_back(self):
        snapshot, view = self.snapshot(), bridge.ViewState()
        self.assertTrue(bridge.handle_event(snapshot, view, b"EVENT TAP 820 515"))
        self.assertEqual(view.page, 1)
        target, box = bridge.page_buttons(1, 3)[2]
        self.assertTrue(bridge.handle_event(snapshot, view, f"EVENT TAP {box[0] + 10} 515".encode()))
        self.assertEqual(view.page, target)
        self.assertTrue(bridge.handle_event(snapshot, view, b"EVENT TAP 100 120"))
        self.assertEqual(view.selected, "example-12")
        self.assertTrue(bridge.handle_event(snapshot, view, b"EVENT TAP 50 515"))
        self.assertIsNone(view.selected)
        self.assertEqual(view.page, 2)

    def test_empty_slots_gaps_invalid_events_and_same_page_do_not_refresh(self):
        snapshot, view = self.snapshot(), bridge.ViewState(page=2)
        for line in [b"EVENT TAP 700 350", b"EVENT TAP 480 120", b"EVENT TAP -1 100",
                     b"EVENT TAP 960 100", b"EVENT TAP no 100", b"EVENT BUTTON UNKNOWN"]:
            self.assertFalse(bridge.handle_event(snapshot, view, line))
        target, box = bridge.page_buttons(2, 3)[2]
        self.assertFalse(bridge.handle_event(snapshot, view, f"EVENT TAP {box[0] + 10} 515".encode()))

    def test_button_opens_first_bot_and_advances_then_returns(self):
        snapshot, view = self.snapshot(), bridge.ViewState(page=1)
        self.assertTrue(bridge.handle_event(snapshot, view, b"EVENT BUTTON LONG"))
        self.assertEqual(view.selected, "example-6")
        self.assertTrue(bridge.handle_event(snapshot, view, b"EVENT BUTTON SHORT"))
        self.assertEqual(view.selected, "example-7")
        self.assertTrue(bridge.handle_event(snapshot, view, b"EVENT BUTTON LONG"))
        self.assertIsNone(view.selected)

    def test_detail_and_removed_bot_render_safely(self):
        snapshot, view = self.snapshot(), bridge.ViewState(selected="example-0")
        detail = bridge.render_view(snapshot, view, 300)
        self.assertEqual(detail.size, (960, 540))
        self.assertNotEqual(detail.tobytes(), bridge.render(snapshot, 0, 300).tobytes())
        view.selected = "removed-profile"
        bridge.render_view(snapshot, view, 300)
        self.assertIsNone(view.selected)

    def test_large_fleet_has_bounded_selectable_page_buttons(self):
        buttons = bridge.page_buttons(15, 30)
        self.assertEqual(len(buttons), 7)
        self.assertIn(15, [target for target, box in buttons])
        self.assertTrue(all(180 < box[0] < box[2] < 780 for target, box in buttons))

    def test_persistent_session_routes_taps_without_resampling(self):
        snapshot, view = self.snapshot(), bridge.ViewState()

        class FakeScreen:
            def __init__(self):
                self.responses = deque()
                self.events = deque([b"EVENT TAP 820 515", b"EVENT TAP 100 120", b"EVENT TAP 50 515"])
                self.packet = bytearray()
                self.versions = []
                self.crc = 0
                self.granted = False
                self.hellos = 0

            def __enter__(self):
                return self

            def __exit__(self, *args):
                pass

            def reset_input_buffer(self):
                pass

            def flush(self):
                pass

            def write(self, data):
                if self.packet or data.startswith(bridge.MAGIC):
                    self.packet.extend(data)
                    if len(self.packet) == 259220:
                        magic, version, length, crc = bridge.HEADER.unpack(self.packet[:20])
                        assert crc == zlib.crc32(self.packet[20:])
                        assert version == 1 or self.granted
                        self.versions.append(version)
                        self.crc, self.granted = crc, False
                        self.packet.clear()
                        self.responses.append(f"ACK {crc}\n".encode())
                elif data == b"HELLO\n":
                    self.hellos += 1
                    self.responses.append(b"READY HERMES47 2\n")
                elif data == b"CAPS\n":
                    self.responses.append(b"CAPS TOUCH 1 BUTTON 1\n")
                elif data == b"CANCEL\n":
                    self.granted = False
                    self.responses.append(b"CANCELLED\n")
                elif data == b"STATUS\n":
                    self.responses.append(f"STATUS {self.crc} 0\n".encode())
                elif data == b"NAVSTATUS\n":
                    self.responses.append(f"NAVSTATUS {int(self.granted)} 0\n".encode())
                else:
                    raise AssertionError(f"Unexpected screen command: {data!r}")
                return len(data)

            def readline(self):
                if self.responses:
                    return self.responses.popleft()
                if self.events:
                    self.granted = True
                    return self.events.popleft()
                raise KeyboardInterrupt

        screen = FakeScreen()
        args = SimpleNamespace(interval=300, hermes_home=Path("."), port="COM8")
        with patch("bridge.open_device", return_value=screen), patch("bridge.time.sleep"), \
                patch("bridge.collect") as collect:
            with self.assertRaises(KeyboardInterrupt):
                bridge.run_dashboard(args, snapshot, view)
        collect.assert_not_called()
        self.assertEqual(screen.versions, [1, 2, 2, 2])
        self.assertEqual(screen.hellos, 5)
        self.assertEqual((view.page, view.selected), (1, None))


class ProtocolTests(unittest.TestCase):
    def frame(self):
        image = Image.new("L", (960, 540), 255)
        image.putpixel((0, 0), 0)
        frame = bridge.pack_frame(image)
        self.assertEqual(len(frame), 259200)
        self.assertEqual(frame[0], 0xF0)
        return frame

    def device(self, responses):
        class FakeSerial:
            def __init__(self):
                self.lines = io.BytesIO(responses)
                self.data = bytearray()

            def __enter__(self):
                if self.dtr or self.rts:
                    raise AssertionError("Control lines must be deasserted before opening")
                return self

            def __exit__(self, *args):
                pass

            def reset_input_buffer(self):
                pass

            def write(self, data):
                self.data.extend(data)
                return len(data)

            def readline(self):
                return self.lines.readline()

            def flush(self):
                pass
        return FakeSerial()

    def test_frame_header_crc_and_ack(self):
        frame = self.frame()
        crc = zlib.crc32(frame)
        device = self.device(f"READY HERMES47 1\nSTATUS 0 0\nACK {crc}\n".encode())
        with patch("bridge.serial.Serial", return_value=device), patch("bridge.time.sleep"):
            self.assertEqual(bridge.send_frame("COM8", frame), 0)
        packet = bytes(device.data)[len(b"HELLO\nSTATUS\n"):]
        self.assertEqual(struct.unpack("<8sIII", packet[:20]), (b"HERMES47", 1, len(frame), crc))
        self.assertEqual(packet[20:], frame)

    def test_rate_limit_does_not_send_a_frame(self):
        device = self.device(b"READY HERMES47 1\nSTATUS 123 120000\n")
        with patch("bridge.serial.Serial", return_value=device), patch("bridge.time.sleep"):
            self.assertEqual(bridge.send_frame("COM8", self.frame()), 121)
        self.assertEqual(device.data, b"HELLO\nSTATUS\n")

    def test_wrong_ack_or_crc_failure_is_not_success(self):
        for reply in [b"ACK 1\n", b"ERR crc\n"]:
            device = self.device(b"READY HERMES47 1\nSTATUS 0 0\n" + reply)
            with patch("bridge.serial.Serial", return_value=device), patch("bridge.time.sleep"):
                with self.assertRaises(RuntimeError):
                    bridge.send_frame("COM8", self.frame())

    def test_idle_usb_ack_is_recovered_by_status_keepalive(self):
        frame = self.frame()
        crc = zlib.crc32(frame)
        device = self.device(b"READY HERMES47 1\nSTATUS 0 0\n")
        original_write = device.write

        def write(data):
            written = original_write(data)
            if data == b"STATUS\n" and device.data.count(b"STATUS\n") == 2:
                device.lines = io.BytesIO(f"ACK {crc}\n".encode())
            return written

        device.write = write
        with patch("bridge.serial.Serial", return_value=device), patch("bridge.time.sleep"), \
                patch("bridge.time.monotonic", side_effect=itertools.count(0, 0.25)):
            self.assertEqual(bridge.send_frame("COM8", frame), 0)
        self.assertTrue(device.data.endswith(b"STATUS\n"))

    def test_npu_na_memory_does_not_break_gpu_metrics(self):
        output = "Example GPU, 4096, 16384, 12\nNVIDIA NPU, [N/A], [N/A], 0\n"
        with patch("gpu_metrics.shutil.which", return_value="nvidia-smi"), patch("gpu_metrics.subprocess.run") as run:
            run.return_value.stdout = output
            gpus = gpu_metrics.nvidia_gpus([])
        self.assertEqual(len(gpus), 1)
        self.assertEqual(gpus[0].used, 4096)

    def test_gpu_failure_is_visible(self):
        import subprocess
        warnings = []
        with patch("gpu_metrics.shutil.which", return_value="nvidia-smi"), patch("gpu_metrics.subprocess.run", side_effect=subprocess.TimeoutExpired("gpu", 10)):
            self.assertEqual(gpu_metrics.nvidia_gpus(warnings), [])
        self.assertTrue(warnings)


if __name__ == "__main__":
    unittest.main()
