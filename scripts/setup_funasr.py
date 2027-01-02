#!/usr/bin/env python3
"""One-click installer for the isolated FunASR environment and model cache.

Usage (repository):
    python scripts/setup_funasr.py [--venv-dir DIR] [--python PATH] [--model iic/SenseVoiceSmall]
Usage (portable build, extracted directory root):
    python resources/setup_funasr.py [options]

Creates ``.venv-funasr`` next to the application root (repository or portable
build), installs ``funasr>=1.4.29,<2`` into it, and warms the
``iic/SenseVoiceSmall`` + ``fsmn-vad`` model cache. Idempotent: every step
that is already finished is detected and skipped, so re-running the script on
a ready environment exits quickly.

All progress is written to stdout, one line per step.

Exit codes:
    0  environment ready
    2  bad command line
    3  no Python 3.10+ interpreter available (fixed message on stdout)
    1  install or model warm-up failed (sanitized message on stdout)
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Optional

MIN_PYTHON = (3, 10)
FUNASR_SPEC = "funasr>=1.4.29,<2"
DEFAULT_MODEL = "iic/SenseVoiceSmall"
VAD_MODEL = "fsmn-vad"
ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_VENV_DIR = ROOT_DIR / ".venv-funasr"

EXIT_NO_PYTHON = 3
NO_PYTHON_MESSAGE = (
    "[setup-funasr] FATAL: Python 3.10+ is required. "
    "Please install Python first: https://www.python.org/downloads/"
)
INSTALL_FAILED_MESSAGE = (
    "[setup-funasr] FATAL: FunASR installation or model warm-up failed. "
    "Check network access and try again."
)


def log(message: str) -> None:
    print(f"[setup-funasr] {message}", flush=True)


def run_quiet(cmd: list[str], timeout: Optional[int] = None) -> int:
    """Run a command, discarding its output. Returns the exit code."""
    try:
        proc = subprocess.run(
            cmd, capture_output=True, timeout=timeout
        )
    except (OSError, subprocess.TimeoutExpired):
        return 1
    return proc.returncode


def python_is_usable(cmd: list[str]) -> bool:
    probe = (
        "-c",
        "import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)",
    )
    try:
        proc = subprocess.run(
            [*cmd, *probe], capture_output=True, timeout=30
        )
    except (OSError, subprocess.TimeoutExpired):
        return False
    return proc.returncode == 0


def find_python(override: Optional[str]) -> Optional[list[str]]:
    if override:
        # An explicit --python is authoritative: if it is not a usable
        # Python 3.10+, fail fast (exit 3) instead of silently substituting
        # another interpreter from the system.
        return [override] if python_is_usable([override]) else None
    candidates: list[list[str]] = []
    if sys.version_info >= MIN_PYTHON:
        candidates.append([sys.executable])
    for name in ("python3.13", "python3.12", "python3.11", "python3.10",
                 "python3", "python"):
        exe = shutil.which(name)
        if exe:
            candidates.append([exe])
    py = shutil.which("py")
    if py:
        for version in ("-3.13", "-3.12", "-3.11", "-3.10"):
            candidates.append([py, version])

    seen: set[str] = set()
    for cmd in candidates:
        key = os.pathsep.join(cmd)
        if key in seen:
            continue
        seen.add(key)
        if python_is_usable(cmd):
            return cmd
    return None


def venv_python(venv_dir: Path) -> Path:
    if sys.platform == "win32":
        return venv_dir / "Scripts" / "python.exe"
    return venv_dir / "bin" / "python"


def prepare_venv(python_cmd: list[str], venv_dir: Path) -> bool:
    """Ensure ``venv_dir`` holds a working funasr environment.

    Returns True on success. A ready venv is skipped; a corrupted one is
    deleted and recreated.
    """
    venv_py = venv_python(venv_dir)
    if venv_py.is_file():
        if run_quiet([str(venv_py), "-c", "import funasr"]) == 0:
            log(f"Virtual environment ready, skipping install: {venv_dir}")
            return True
        if run_quiet([str(venv_py), "-m", "pip", "--version"]) == 0:
            log(f"FunASR missing in existing venv, installing: {venv_dir}")
        else:
            log(f"Corrupted venv detected, recreating: {venv_dir}")
            shutil.rmtree(venv_dir, ignore_errors=True)
            if create_venv(python_cmd, venv_dir) is None:
                return False
    else:
        log(f"Creating virtual environment: {venv_dir}")
        if create_venv(python_cmd, venv_dir) is None:
            return False

    log(f"Installing {FUNASR_SPEC} ...")
    if run_quiet([str(venv_py), "-m", "pip", "install", "--upgrade", "pip"]) != 0:
        return False
    if run_quiet([str(venv_py), "-m", "pip", "install", FUNASR_SPEC]) != 0:
        return False
    log("FunASR installed")
    return True


def create_venv(python_cmd: list[str], venv_dir: Path) -> Optional[Path]:
    if run_quiet([*python_cmd, "-m", "venv", str(venv_dir)]) != 0:
        return None
    return venv_python(venv_dir)


def modelscope_hub() -> Path:
    env = os.environ.get("MODELSCOPE_CACHE")
    if env:
        cache = Path(env)
        if (cache / "hub").is_dir():
            return cache / "hub"
        return cache
    return Path.home() / ".cache" / "modelscope" / "hub"


def cache_contains(hub: Path, needle: str) -> bool:
    needle = needle.replace("-", "_").lower()
    for pattern in ("*", "*/*"):
        for entry in hub.glob(pattern):
            if entry.is_dir() and needle in entry.name.replace("-", "_").lower():
                return True
    return False


def models_ready(hub: Path, model_id: str) -> bool:
    main_needle = model_id.rsplit("/", 1)[-1].lower()
    return cache_contains(hub, main_needle) and cache_contains(hub, "fsmn_vad")


def warm_models(venv_py: Path, model_id: str) -> bool:
    snippet = (
        "import sys; from funasr import AutoModel; "
        f'AutoModel(model=sys.argv[1], vad_model="{VAD_MODEL}", '
        'disable_update=True); print("Model ready:", sys.argv[1])'
    )
    if run_quiet([str(venv_py), "-c", snippet, model_id]) != 0:
        return False
    log(f"Model ready: {model_id} + {VAD_MODEL}")
    return True


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description="Create .venv-funasr, install FunASR and warm the model "
        "cache. Idempotent: finished steps are skipped.",
    )
    parser.add_argument(
        "--venv-dir",
        default=str(DEFAULT_VENV_DIR),
        help="Virtual environment directory (default: .venv-funasr next to "
        "the application root)",
    )
    parser.add_argument(
        "--python",
        default=None,
        help="Python 3.10+ interpreter used to create the venv",
    )
    parser.add_argument(
        "--model",
        default=DEFAULT_MODEL,
        help=f"FunASR/ModelScope model id (default: {DEFAULT_MODEL})",
    )
    args = parser.parse_args(argv)

    venv_dir = Path(args.venv_dir)
    venv_py = venv_python(venv_dir)

    # A ready venv is enough to finish (model warm-up uses the venv python),
    # so only require a system Python 3.10+ when the venv must be created.
    if (
        venv_py.is_file()
        and run_quiet([str(venv_py), "-c", "import funasr"]) == 0
    ):
        log(f"Virtual environment ready, skipping install: {venv_dir}")
    else:
        python_cmd = find_python(args.python)
        if python_cmd is None:
            print(NO_PYTHON_MESSAGE, flush=True)
            return EXIT_NO_PYTHON
        log(f"Using Python: {' '.join(python_cmd)}")
        if not prepare_venv(python_cmd, venv_dir):
            print(INSTALL_FAILED_MESSAGE, flush=True)
            return 1
        venv_py = venv_python(venv_dir)
    hub = modelscope_hub()
    if models_ready(hub, args.model):
        log(f"Model cache ready, skipping download: {args.model} + {VAD_MODEL}")
    else:
        log(f"Warming model cache: {args.model} + {VAD_MODEL} ...")
        if not warm_models(venv_py, args.model):
            print(INSTALL_FAILED_MESSAGE, flush=True)
            return 1

    log(f"Done. Python: {venv_py}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
