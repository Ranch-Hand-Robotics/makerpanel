import asyncio
from abc import ABC, abstractmethod
import importlib.util
import os
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, Mock, patch

import usb_plugin
import worker


class PluginTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.service = usb_plugin.USBService(self.root, self.root,
                                            {"python": sys.executable, "port": "EXAMPLE_PORT", "interval": 600})
        self.addAsyncCleanup(self.service.stop)

    async def test_service_starts_once_and_stops_child_on_pipe_eof(self):
        code = "import sys; print('ready',flush=True); sys.stdin.buffer.read()"
        with patch.object(self.service, "command", return_value=[sys.executable, "-u", "-c", code]):
            await self.service.start()
            process = self.service.process
            await self.service.start()
            self.assertIs(self.service.process, process)
            for _ in range(100):
                if "ready" in self.service.log.read_text(encoding="utf-8"):
                    break
                await asyncio.sleep(0.02)
            self.assertIn("ready", self.service.log.read_text(encoding="utf-8"))
            await self.service.stop()
        self.assertEqual(process.returncode, 0)
        self.assertIsNone(self.service.task)
        await self.service.stop()

    async def test_crashed_worker_is_logged_and_restarted(self):
        with patch.object(self.service, "command", return_value=[sys.executable, "-c", "raise SystemExit(7)"]), \
                patch("usb_plugin.RESTART_DELAY", 0.02), self.assertLogs("hermes-paper.plugin", level="ERROR"):
            await self.service.start()
            first = self.service.process
            for _ in range(150):
                if self.service.process is not first:
                    break
                await asyncio.sleep(0.02)
            self.assertIsNot(self.service.process, first)
            self.assertEqual(first.returncode, 7)
            await self.service.stop()

    async def test_launch_failure_is_not_reported_as_started(self):
        with patch.object(self.service, "command", return_value=[str(self.root / "missing-python")]):
            with self.assertRaises(OSError):
                await self.service.start()
        self.assertIsNone(self.service.task)

    async def test_worker_stops_when_its_owner_pipe_closes(self):
        path = Path(worker.__file__).resolve()
        with tempfile.TemporaryFile() as output:
            process = await asyncio.create_subprocess_exec(
                sys.executable, "-u", "-c",
                "import sys,time; import worker; "
                "import threading; threading.Thread(target=worker.watch_parent,args=(sys.stdin.fileno(),),daemon=True).start(); "
                "print('ready',flush=True); time.sleep(60)",
                stdin=asyncio.subprocess.PIPE, stdout=output, stderr=output, cwd=path.parent,
            )
            try:
                for _ in range(100):
                    output.seek(0)
                    if b"ready" in output.read():
                        break
                    await asyncio.sleep(0.02)
                output.seek(0)
                self.assertIn(b"ready", output.read())
                process.stdin.close()
                self.assertEqual(await asyncio.wait_for(process.wait(), 5), 0)
            finally:
                if process.returncode is None:
                    process.kill()
                    await process.wait()

    def test_settings_validate_and_forward_without_a_shell(self):
        command = self.service.command()
        self.assertEqual(command[-2:], ["--port", "EXAMPLE_PORT"])
        self.assertIn("600", command)
        for value in (0, 299, "300", True):
            with self.subTest(interval=value), self.assertRaises(ValueError):
                usb_plugin.USBService(self.root, self.root, {"python": sys.executable, "interval": value})
        with self.assertRaises(ValueError):
            usb_plugin.USBService(self.root, self.root, {"python": "relative-python"})
        read, write = os.pipe()
        os.close(write)
        try:
            with patch("worker.os._exit") as terminate:
                worker.watch_parent(read)
                terminate.assert_called_once_with(0)
        finally:
            os.close(read)

    async def test_worker_does_not_inherit_hermes_python_packages(self):
        poison = self.root / "poison"
        poison.mkdir()
        (poison / "paper_poison.py").write_text("loaded = True\n", encoding="utf-8")
        (self.root / "worker.py").write_text(
            "import sys\n"
            "try:\n"
            "    import paper_poison\n"
            "except ModuleNotFoundError:\n"
            "    print('isolated', flush=True)\n"
            "else:\n"
            "    raise RuntimeError('Inherited Hermes Python packages leaked')\n"
            "sys.stdin.buffer.read()\n", encoding="utf-8",
        )
        with patch.dict(os.environ, {"PYTHONPATH": str(poison)}):
            await self.service.start()
        for _ in range(100):
            if "isolated" in self.service.log.read_text(encoding="utf-8"):
                break
            await asyncio.sleep(0.02)
        self.assertIn("isolated", self.service.log.read_text(encoding="utf-8"))
        await self.service.stop()

    async def test_startup_error_exits_cleanly_with_parent_pipe_still_open(self):
        code = (
            "import sys,types; sys.path.insert(0,sys.argv[1]); import worker; "
            "def_fail = lambda: (_ for _ in ()).throw(RuntimeError('example startup failure')); "
            "sys.modules['bridge'] = types.SimpleNamespace(main=def_fail); worker.main()"
        )
        with tempfile.TemporaryFile() as output:
            process = await asyncio.create_subprocess_exec(
                sys.executable, "-I", "-u", "-c", code, str(Path(worker.__file__).resolve().parent),
                stdin=asyncio.subprocess.PIPE, stdout=output, stderr=output,
            )
            try:
                self.assertEqual(await asyncio.wait_for(process.wait(), 5), 1)
                output.seek(0)
                diagnostic = output.read().decode("utf-8")
                self.assertIn("example startup failure", diagnostic)
                self.assertNotIn("Fatal Python error", diagnostic)
            finally:
                process.stdin.close()
                if process.returncode is None:
                    process.kill()
                    await process.wait()

    def test_registration_is_passive_and_exposes_gateway_lifecycle(self):
        directory = Path(__file__).resolve().parent
        spec = importlib.util.spec_from_file_location("paper_test_package", directory / "__init__.py",
                                                    submodule_search_locations=[str(directory)])
        package = importlib.util.module_from_spec(spec)
        sys.modules[spec.name] = package
        self.addCleanup(lambda: [sys.modules.pop(name, None) for name in list(sys.modules)
                                 if name == spec.name or name.startswith(spec.name + ".")])
        spec.loader.exec_module(package)
        context = Mock()
        configured = {"python": sys.executable}
        context.get_config.side_effect = lambda key, default: configured.get(key, default)
        with patch("asyncio.create_subprocess_exec") as spawn:
            package.register(context)
        spawn.assert_not_called()
        self.assertEqual(context.register_platform.call_args.kwargs["name"], "hermes_paper")
        check = context.register_platform.call_args.kwargs["check_fn"]
        self.assertTrue(check())
        configured["interval"] = 299
        with self.assertLogs("hermes-paper.plugin", level="ERROR"):
            self.assertFalse(check())

    async def test_native_adapter_lifecycle_and_read_only_delivery(self):
        class Base(ABC):
            def __init__(self, **kwargs):
                self._mark_connected = Mock()
                self._mark_disconnected = Mock()

            @abstractmethod
            async def get_chat_info(self, chat_id):
                pass

        modules = {"gateway.config": SimpleNamespace(Platform=lambda value: value),
                   "gateway.platforms.base": SimpleNamespace(BasePlatformAdapter=Base, SendResult=SimpleNamespace)}
        service = SimpleNamespace(start=AsyncMock(), stop=AsyncMock())
        with patch.dict(sys.modules, modules):
            adapter = usb_plugin.make_adapter(SimpleNamespace(), service)
        self.assertTrue(await adapter.connect())
        service.start.assert_awaited_once()
        adapter._mark_connected.assert_called_once()
        result = await adapter.send("example", "Do not send this to an agent")
        self.assertFalse(result.success)
        self.assertIn("read-only", result.error)
        self.assertEqual((await adapter.get_chat_info("example"))["type"], "dm")
        await adapter.disconnect()
        service.stop.assert_awaited_once()
        adapter._mark_disconnected.assert_called_once()


if __name__ == "__main__":
    unittest.main()
