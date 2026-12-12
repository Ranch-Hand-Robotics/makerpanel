import json
from pathlib import Path
import subprocess
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from PIL import ImageDraw

import bridge
import gpu_metrics as gpu

GIB = 2**30
LUID = "luid_0x00000007_0x0000000b"


class WindowsGPUTests(unittest.TestCase):
    def test_32_bit_python_cannot_silently_truncate_large_memory_capacities(self):
        with patch("gpu_metrics.ctypes.sizeof", return_value=4):
            with self.assertRaisesRegex(OSError, "64-bit Python"):
                gpu.windows_adapters()

    def adapter(self, name="Example AMD APU", vendor=gpu.AMD_VENDOR, luid=(7, 11)):
        return gpu.WindowsAdapter(name, vendor, luid, 96 * GIB, 64 * GIB)

    def counters(self):
        return {
            "memory": [{"Name": f"{LUID}_phys_0", "DedicatedUsage": 72 * GIB, "SharedUsage": 12 * GIB},
                       {"Name": "luid_0x00000007_0x0000000c_phys_0",
                        "DedicatedUsage": GIB, "SharedUsage": 2 * GIB}],
            "engines": [
                {"Name": f"pid_100_{LUID}_phys_0_eng_0_engtype_Compute", "UtilizationPercentage": 35},
                {"Name": f"pid_200_{LUID}_phys_0_eng_0_engtype_Compute", "UtilizationPercentage": 40},
                {"Name": f"pid_100_{LUID}_phys_0_eng_1_engtype_Copy", "UtilizationPercentage": 50},
                {"Name": "pid_100_luid_0x00000007_0x0000000c_phys_0_eng_0_engtype_3D",
                 "UtilizationPercentage": 100},
            ],
        }

    def test_large_uma_pools_stay_separate_and_utilization_uses_busiest_engine(self):
        value = gpu.windows_gpu(self.adapter(), self.counters())
        self.assertEqual((value.used, value.total), (72 * 1024, 96 * 1024))
        self.assertEqual(value.shared, (12 * 1024, 64 * 1024))
        self.assertEqual(value.memory_label, "DED")
        self.assertEqual(value.utilization, 75)

    def test_unavailable_counters_are_unknown_not_idle(self):
        value = gpu.windows_gpu(self.adapter(), {"memory": [], "engines": []})
        self.assertIsNone(value.used)
        self.assertIsNone(value.utilization)
        self.assertEqual(value.shared, (None, 64 * 1024))
        counters = self.counters()
        counters["memory"][0]["SharedUsage"] = None
        counters["engines"][0]["UtilizationPercentage"] = "N/A"
        counters["engines"][1]["UtilizationPercentage"] = float("nan")
        self.assertIsNone(gpu.windows_gpu(self.adapter(), counters).shared[0])

    def test_windows_provider_selects_amd_and_reports_partial_data(self):
        adapters = [self.adapter(), self.adapter("Example other GPU", 0x10DE),
                    self.adapter("Example NPU")]
        warnings = []
        with patch("gpu_metrics.windows_adapters", return_value=adapters), \
                patch("gpu_metrics.windows_counters", return_value={"memory": [], "engines": []}):
            values = gpu.windows_amd_gpus(warnings)
        self.assertEqual([value.name for value in values], ["Example AMD APU"])
        self.assertTrue(warnings)

    def test_no_amd_skips_query_and_missing_driver_counters_are_visible(self):
        with patch("gpu_metrics.windows_adapters", return_value=[]), \
                patch("gpu_metrics.windows_counters") as query:
            self.assertEqual(gpu.windows_amd_gpus([]), [])
            query.assert_not_called()
        warnings = []
        with patch("gpu_metrics.windows_adapters", return_value=[self.adapter()]), \
                patch("gpu_metrics.windows_counters", side_effect=subprocess.TimeoutExpired("example", 15)), \
                self.assertLogs("hermes-paper", level="WARNING"):
            self.assertEqual(gpu.windows_amd_gpus(warnings), [])
        self.assertTrue(warnings)

    def test_windows_counter_response_validation(self):
        with patch("gpu_metrics.subprocess.CREATE_NO_WINDOW", 0, create=True), \
                patch("gpu_metrics.subprocess.run") as run:
            run.return_value = SimpleNamespace(stdout=json.dumps(self.counters()))
            self.assertEqual(gpu.windows_counters(), self.counters())
            command = run.call_args.args[0]
            self.assertIn("-NoProfile", command)
            self.assertIn("GPUAdapterMemory", command[-1])
            self.assertNotIn("GPUProcessMemory", command[-1])
            for payload in ("not json", "null", '{"memory":{},"engines":[]}'):
                with self.subTest(payload=payload), self.assertRaises(ValueError):
                    run.return_value = SimpleNamespace(stdout=payload)
                    gpu.windows_counters()


class LinuxGPUTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def card(self, name="card0", vendor="0x1002", **overrides):
        device = self.root / name / "device"
        device.mkdir(parents=True)
        fields = {"vendor": vendor, "product_name": "Example AMD APU", "gpu_busy_percent": 37,
                  "mem_info_vram_used": GIB // 2, "mem_info_vram_total": 2 * GIB,
                  "mem_info_gtt_used": 48 * GIB, "mem_info_gtt_total": 126 * GIB}
        fields.update(overrides)
        for field, value in fields.items():
            if value is not None:
                (device / field).write_text(str(value), encoding="ascii")
        return device

    def test_unified_memory_and_only_actual_amd_cards(self):
        self.card()
        self.card("card0-HDMI-A-1")
        self.card("renderD128")
        self.card("card1", vendor="0x10de")
        warnings = []
        values = gpu.linux_amd_gpus(warnings, self.root)
        self.assertEqual(len(values), 1)
        self.assertEqual((values[0].used, values[0].total), (512, 2048))
        self.assertEqual(values[0].shared, (48 * 1024, 126 * 1024))
        self.assertEqual(values[0].utilization, 37)
        self.assertFalse(warnings)

    def test_discrete_card_and_missing_busy_counter_are_not_uma_guesses(self):
        self.card(product_name=None, gpu_busy_percent=None,
                  mem_info_vram_used=8 * GIB, mem_info_vram_total=24 * GIB, mem_info_gtt_used=0)
        warnings = []
        value, = gpu.linux_amd_gpus(warnings, self.root)
        self.assertEqual(value.name, "AMD GPU (card0)")
        self.assertEqual((value.used, value.total), (8 * 1024, 24 * 1024))
        self.assertEqual(value.shared[0], 0)
        self.assertIsNone(value.utilization)
        self.assertTrue(warnings)

    def test_missing_shared_memory_is_unknown_not_zero(self):
        self.card(mem_info_gtt_used=None, mem_info_gtt_total=None)
        warnings = []
        value, = gpu.linux_amd_gpus(warnings, self.root)
        self.assertEqual(value.shared, (None, None))
        self.assertTrue(warnings)

    def test_unreadable_counters_do_not_crash_the_dashboard_or_become_zero(self):
        self.card()
        read_text = Path.read_text

        def denied(path, *args, **kwargs):
            if path.name == "mem_info_gtt_used":
                raise PermissionError("example GPU counter access denied")
            return read_text(path, *args, **kwargs)

        warnings = []
        with patch.object(Path, "read_text", denied), self.assertLogs("hermes-paper", level="WARNING"):
            self.assertEqual(gpu.linux_amd_gpus(warnings, self.root), [])
        self.assertTrue(warnings)

    def test_bad_counter_is_visible_and_other_cards_still_work(self):
        for bad in ("not a number", "-1", "nan", "inf", "101"):
            with self.subTest(counter=bad):
                with tempfile.TemporaryDirectory() as path:
                    original = self.root
                    self.root = Path(path)
                    self.card(gpu_busy_percent=bad)
                    self.card("card1")
                    warnings = []
                    with self.assertLogs("hermes-paper", level="WARNING"):
                        values = gpu.linux_amd_gpus(warnings, self.root)
                    self.assertEqual(len(values), 1)
                    self.assertTrue(warnings)
                    self.root = original


class GPUIntegrationTests(unittest.TestCase):
    def test_vendor_results_coexist_on_windows_and_linux(self):
        nvidia = gpu.GPU("Example discrete GPU", 1024, 16384, 20)
        amd = gpu.GPU("Example AMD APU", 512, 2048, 30, "DED", (49152, 129024))
        for platform, provider in (("win32", "windows_amd_gpus"), ("linux", "linux_amd_gpus")):
            with self.subTest(platform=platform), patch("gpu_metrics.sys.platform", platform), \
                    patch("gpu_metrics.nvidia_gpus", return_value=[nvidia]), \
                    patch("gpu_metrics." + provider, return_value=[amd]):
                warnings = []
                self.assertEqual(gpu.gpu_data(warnings), [nvidia, amd])
                self.assertFalse(warnings)
        with patch("gpu_metrics.sys.platform", "darwin"), patch("gpu_metrics.nvidia_gpus", return_value=[]):
            warnings = []
            self.assertEqual(gpu.gpu_data(warnings), [])
            self.assertTrue(warnings)

    def test_amd_render_does_not_call_shared_ram_vram_or_add_pools(self):
        amd = gpu.GPU("Example AMD APU", 512, 2048, 37, "DED", (49152, 129024))
        snapshot = bridge.Snapshot([], 20, 10, 128, [amd])
        with patch.object(ImageDraw.ImageDraw, "text") as text:
            bridge.render(snapshot, 0, 300)
        line, = [call.args[1] for call in text.call_args_list if call.args[1].startswith("GPU 1")]
        self.assertIn("DED 0.5/2.0 + shared 48.0/126.0 GiB", line)
        self.assertNotIn("VRAM", line)
        self.assertTrue(any("RAM  10.0 / 128.0 GiB" == call.args[1] for call in text.call_args_list))
        amd.shared = (None, None)
        amd.utilization = None
        with patch.object(ImageDraw.ImageDraw, "text") as text:
            bridge.render(snapshot, 0, 300)
        line, = [call.args[1] for call in text.call_args_list if call.args[1].startswith("GPU 1")]
        self.assertIn("N/A", line)
        self.assertIn("shared ?/?", line)


if __name__ == "__main__":
    unittest.main()
