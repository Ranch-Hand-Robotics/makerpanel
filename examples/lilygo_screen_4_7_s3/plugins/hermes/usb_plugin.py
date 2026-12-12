"""Gateway lifecycle and supervision, without graphics/serial imports in Hermes."""

from __future__ import annotations

import asyncio
from contextlib import suppress
import logging
import os
from pathlib import Path
import subprocess

LOG = logging.getLogger("hermes-paper.plugin")
RESTART_DELAY = 20
STOP_TIMEOUT = 5


class USBService:
    def __init__(self, directory: Path, home: Path, settings: dict):
        self.directory = directory
        self.home = home
        self.python, self.port, self.interval = self.configuration(directory, settings)
        self.log = home / "logs" / "hermes-paper.log"
        self.process: asyncio.subprocess.Process | None = None
        self.task: asyncio.Task | None = None

    @staticmethod
    def configuration(directory: Path, settings: dict) -> tuple[Path, str, int]:
        interval = settings.get("interval", 300)
        port = settings.get("port", "")
        executable = settings.get("python", "")
        if isinstance(interval, bool) or not isinstance(interval, int) or interval < 300:
            raise ValueError("hermes-paper interval must be an integer >=300 seconds")
        if not isinstance(port, str) or not isinstance(executable, str):
            raise ValueError("hermes-paper port and python settings must be strings")
        python = Path(executable).expanduser() if executable else directory / ".venv" / (
            "Scripts" if os.name == "nt" else "bin") / ("python.exe" if os.name == "nt" else "python")
        if not python.is_absolute() or not python.is_file():
            raise ValueError("hermes-paper worker Python is missing; create .venv or configure an absolute python path")
        return python, port, interval

    @staticmethod
    def requirements_present(directory: Path, settings: dict) -> bool:
        try:
            USBService.configuration(directory, settings)
        except ValueError as error:
            LOG.error("%s", error)
            return False
        return True

    def command(self) -> list[str]:
        args = [str(self.python), "-I", "-u", str(self.directory / "worker.py"),
                "--hermes-home", str(self.home), "--interval", str(self.interval)]
        if self.port:
            args.extend(["--port", self.port])
        return args

    async def _launch(self) -> None:
        self.log.parent.mkdir(parents=True, exist_ok=True)
        with self.log.open("a", encoding="utf-8") as output:
            self.process = await asyncio.create_subprocess_exec(
                *self.command(), stdin=asyncio.subprocess.PIPE, stdout=output,
                stderr=asyncio.subprocess.STDOUT,
                creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
            )
        LOG.info("USB dashboard worker started (pid %d); diagnostics: %s", self.process.pid, self.log)

    async def start(self) -> None:
        if self.task and not self.task.done():
            return
        await self._launch()
        self.task = asyncio.create_task(self._supervise(), name="hermes-paper:usb")

    async def _supervise(self) -> None:
        while True:
            code = await self.process.wait()
            self.process.stdin.close()
            LOG.error("USB dashboard worker exited unexpectedly (%d); restarting in %ds", code, RESTART_DELAY)
            while True:
                await asyncio.sleep(RESTART_DELAY)
                try:
                    await self._launch()
                    break
                except OSError:
                    LOG.exception("Could not restart USB dashboard worker")

    async def stop(self) -> None:
        if self.task:
            self.task.cancel()
            with suppress(asyncio.CancelledError):
                await self.task
            self.task = None
        process, self.process = self.process, None
        if process is None:
            return
        # Closing this private pipe also happens if Hermes crashes or is killed.
        # The worker treats EOF as its lifetime boundary, even during USB waits.
        process.stdin.close()
        try:
            await asyncio.wait_for(process.wait(), STOP_TIMEOUT)
        except TimeoutError:
            LOG.warning("USB dashboard worker did not stop on EOF; terminating")
            with suppress(ProcessLookupError):
                process.terminate()
            try:
                await asyncio.wait_for(process.wait(), STOP_TIMEOUT)
            except TimeoutError:
                LOG.error("USB dashboard worker did not terminate; killing")
                with suppress(ProcessLookupError):
                    process.kill()
                await process.wait()
        LOG.info("USB dashboard worker stopped")


def make_adapter(config, service: USBService):
    from gateway.config import Platform
    from gateway.platforms.base import BasePlatformAdapter, SendResult

    class PaperAdapter(BasePlatformAdapter):
        async def connect(self, *, is_reconnect=False):
            await service.start()
            self._mark_connected()
            return True

        async def disconnect(self):
            await service.stop()
            self._mark_disconnected()

        async def send(self, chat_id, content, reply_to=None, metadata=None):
            return SendResult(success=False, error="The e-paper dashboard is read-only, not a chat delivery target")

        async def get_chat_info(self, chat_id):
            return {"name": "Read-only e-paper dashboard", "type": "dm"}

    return PaperAdapter(config=config, platform=Platform("hermes_paper"))
