"""Read-only GPU telemetry. GPU records use MiB; native DXGI capacities use bytes."""

from __future__ import annotations

import csv
import ctypes
from dataclasses import dataclass
import json
import logging
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import uuid

LOG = logging.getLogger("hermes-paper")
AMD_VENDOR = 0x1002


@dataclass
class GPU:
    name: str
    used: float | None
    total: float | None
    utilization: float | None
    memory_label: str = "VRAM"
    shared: tuple[float | None, float | None] | None = None


@dataclass
class WindowsAdapter:
    name: str
    vendor: int
    luid: tuple[int, int]
    dedicated: int
    shared: int


def number(value) -> float | None:
    if isinstance(value, bool):
        return None
    try:
        result = float(value)
        return result if math.isfinite(result) and result >= 0 else None
    except (TypeError, ValueError):
        return None


def nvidia_gpus(warnings: list[str]) -> list[GPU]:
    executable = shutil.which("nvidia-smi")
    if not executable and os.name == "nt":
        candidate = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32" / "nvidia-smi.exe"
        executable = str(candidate) if candidate.exists() else None
    if not executable:
        return []
    try:
        result = subprocess.run(
            [executable, "--query-gpu=name,memory.used,memory.total,utilization.gpu", "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=10, check=True,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
        )
        values = []
        for row in csv.reader(result.stdout.splitlines()):
            if len(row) != 4:
                raise ValueError("unexpected nvidia-smi output")
            name, used, total, utilization = (v.strip() for v in row)
            if "NPU" not in name.upper():
                values.append(GPU(name, number(used), number(total), number(utilization)))
        return values
    except (OSError, subprocess.SubprocessError, ValueError) as error:
        LOG.warning("NVIDIA GPU: %s", error)
        warnings.append("NVIDIA GPU query failed")
        return []


def windows_adapters() -> list[WindowsAdapter]:
    if ctypes.sizeof(ctypes.c_void_p) < 8:
        raise OSError("AMD GPU memory reporting on Windows requires 64-bit Python")
    # DXGI has pointer-sized memory capacities, unlike Win32_VideoController's
    # 32-bit AdapterRAM. LUIDs join those capacities to global WDDM counters.
    class LUID(ctypes.Structure):
        _fields_ = [("low", ctypes.c_uint32), ("high", ctypes.c_int32)]

    class Description(ctypes.Structure):
        _fields_ = [
            ("name", ctypes.c_wchar * 128), ("vendor", ctypes.c_uint32),
            ("device", ctypes.c_uint32), ("subsystem", ctypes.c_uint32), ("revision", ctypes.c_uint32),
            ("video", ctypes.c_size_t), ("system", ctypes.c_size_t), ("shared", ctypes.c_size_t),
            ("luid", LUID), ("flags", ctypes.c_uint32),
        ]

    def method(pointer, index, result, *arguments):
        address = ctypes.cast(pointer, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p))).contents[index]
        return ctypes.WINFUNCTYPE(result, ctypes.c_void_p, *arguments)(address)

    def checked(result):
        if result < 0:
            raise OSError(f"DXGI query failed: 0x{result & 0xffffffff:08x}")

    path = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32" / "dxgi.dll"
    library = ctypes.WinDLL(str(path))
    create = library.CreateDXGIFactory1
    create.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p)]
    create.restype = ctypes.c_int32
    iid = (ctypes.c_ubyte * 16).from_buffer_copy(uuid.UUID("770aae78-f26f-4dba-a829-253c83d1b387").bytes_le)
    factory = ctypes.c_void_p()
    checked(create(iid, ctypes.byref(factory)))
    result = []
    try:
        index = 0
        while True:
            adapter = ctypes.c_void_p()
            status = method(factory, 12, ctypes.c_int32, ctypes.c_uint32,
                            ctypes.POINTER(ctypes.c_void_p))(factory, index, ctypes.byref(adapter))
            if status & 0xffffffff == 0x887A0002:  # DXGI_ERROR_NOT_FOUND
                break
            checked(status)
            try:
                description = Description()
                checked(method(adapter, 10, ctypes.c_int32, ctypes.POINTER(Description))(
                    adapter, ctypes.byref(description)))
                if not description.flags & 2:  # DXGI_ADAPTER_FLAG_SOFTWARE
                    result.append(WindowsAdapter(
                        description.name, description.vendor,
                        (description.luid.high & 0xffffffff, description.luid.low),
                        description.video + description.system, description.shared,
                    ))
            finally:
                method(adapter, 2, ctypes.c_uint32)(adapter)
            index += 1
    finally:
        method(factory, 2, ctypes.c_uint32)(factory)
    return result


def windows_counters() -> dict:
    script = """
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$memory = @(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory |
    Select-Object Name,DedicatedUsage,SharedUsage)
$engines = @(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine |
    Select-Object Name,UtilizationPercentage)
@{memory=$memory; engines=$engines} | ConvertTo-Json -Compress -Depth 4
"""
    powershell = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32" / "WindowsPowerShell" / "v1.0" / "powershell.exe"
    result = subprocess.run(
        [str(powershell), "-NoProfile", "-NonInteractive", "-Command", script],
        capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=15, check=True,
        creationflags=subprocess.CREATE_NO_WINDOW,
    )
    payload = json.loads(result.stdout)
    if not isinstance(payload, dict) or not {"memory", "engines"} <= payload.keys():
        raise ValueError("unsupported Windows GPU counter response")
    if any(not isinstance(payload[key], list) or not all(isinstance(row, dict) for row in payload[key])
           for key in ("memory", "engines")):
        raise ValueError("unsupported Windows GPU counter rows")
    return payload


def windows_gpu(adapter: WindowsAdapter, counters: dict) -> GPU:
    def matching(rows):
        for row in rows:
            name = str(row.get("Name", ""))
            match = re.search(r"luid_0x([0-9a-f]+)_0x([0-9a-f]+)", name, re.I)
            if match and tuple(int(part, 16) for part in match.groups()) == adapter.luid:
                yield row, name

    memory = [row for row, _ in matching(counters["memory"])]

    def usage(field):
        values = [number(row.get(field)) for row in memory]
        return sum(values) / 2**20 if values and all(value is not None for value in values) else None

    engines: dict[tuple[int, int], float] = {}
    for row, name in matching(counters["engines"]):
        engine = re.search(r"_phys_(\d+)_eng_(\d+)(?:_|$)", name, re.I)
        value = number(row.get("UtilizationPercentage"))
        if engine and value is not None:
            key = tuple(int(part) for part in engine.groups())
            engines[key] = engines.get(key, 0) + value
    # Per-process contributions add within an engine, not across engines.
    utilization = min(100, max(engines.values())) if engines else None
    return GPU(adapter.name, usage("DedicatedUsage"), adapter.dedicated / 2**20, utilization,
               "DED", (usage("SharedUsage"), adapter.shared / 2**20))


def windows_amd_gpus(warnings: list[str]) -> list[GPU]:
    try:
        adapters = [adapter for adapter in windows_adapters()
                    if adapter.vendor == AMD_VENDOR and "NPU" not in adapter.name.upper()]
        if not adapters:
            return []
        counters = windows_counters()
        values = [windows_gpu(adapter, counters) for adapter in adapters]
        if any(gpu.used is None or gpu.utilization is None or gpu.shared[0] is None for gpu in values):
            warnings.append("AMD GPU metrics incomplete")
        return values
    except (OSError, subprocess.SubprocessError, ValueError) as error:
        LOG.warning("AMD GPU (Windows): %s", getattr(error, "stderr", None) or error)
        warnings.append("AMD GPU query failed")
        return []


def linux_amd_gpus(warnings: list[str], root: Path = Path("/sys/class/drm")) -> list[GPU]:
    values = []
    try:
        cards = sorted(root.iterdir())
    except FileNotFoundError:
        return values
    except OSError as error:
        LOG.warning("AMD GPU (Linux): %s", error)
        warnings.append("AMD GPU query failed")
        return values

    def optional_text(path):
        try:
            return path.read_text().strip()
        except FileNotFoundError:
            return None

    seen: set[Path] = set()
    for card in cards:
        if not re.fullmatch(r"card\d+", card.name):
            continue
        try:
            device = (card / "device").resolve()
            vendor = optional_text(device / "vendor")
            if vendor is None or int(vendor, 16) != AMD_VENDOR or device in seen:
                continue
            seen.add(device)

            def metric(name):
                text = optional_text(device / name)
                if text is None:
                    return None
                value = number(text)
                if value is None:
                    raise ValueError(f"invalid AMD GPU counter: {name}")
                return value

            def memory(name):
                value = metric(name)
                return value / 2**20 if value is not None else None

            name = optional_text(device / "product_name") or f"AMD GPU ({card.name})"
            used, total = memory("mem_info_vram_used"), memory("mem_info_vram_total")
            shared = (memory("mem_info_gtt_used"), memory("mem_info_gtt_total"))
            utilization = metric("gpu_busy_percent")
            if utilization is not None and utilization > 100:
                raise ValueError("invalid AMD GPU utilization")
            if any(value is None for value in (used, total, utilization, *shared)):
                warnings.append("AMD GPU metrics incomplete")
            values.append(GPU(name, used, total, utilization, "DED", shared))
        except (OSError, ValueError) as error:
            LOG.warning("AMD GPU (Linux): %s", error)
            warnings.append("AMD GPU query failed")
    return values


def gpu_data(warnings: list[str]) -> list[GPU]:
    values = nvidia_gpus(warnings)
    if sys.platform == "win32":
        values.extend(windows_amd_gpus(warnings))
    elif sys.platform.startswith("linux"):
        values.extend(linux_amd_gpus(warnings))
    if not values and not any("GPU" in warning for warning in warnings):
        warnings.append("GPU metrics unavailable (no supported GPU source)")
    return values
