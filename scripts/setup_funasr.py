#!/usr/bin/env python3
"""One-click installer for the isolated FunASR environment and model cache.

Usage (repository):
    python scripts/setup_funasr.py [--venv-dir DIR] [--python PATH] [--model iic/SenseVoiceSmall]
Usage (portable build, extracted directory root):
    python resources/setup_funasr.py [options]

Creates ``.venv-funasr`` next to the application root (repository or portable
build), installs ``funasr>=1.4.29,<2`` plus PyTorch and kaldi-native-fbank into
it, and warms the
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
# funasr 1.5.0 no longer lists torch or an audio fbank backend as install
# dependencies, but SenseVoice inference requires both:
#   - torch for model execution;
#   - kaldi-native-fbank for feature extraction (lighter than torchaudio and
#     independent of the torch version).
TORCH_SPEC = "torch"
FBANK_SPEC = "kaldi-native-fbank"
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

    # The first `python` on PATH may be an older shim (e.g. pyenv-win 3.8)
    # while newer interpreters live in other PATH entries or pyenv-win version
    # directories; inspect them all before giving up.
    exe_names = (
        ("python.exe", "python3.exe")
        if os.name == "nt"
        else ("python3", "python")
    )
    for directory in os.environ.get("PATH", "").split(os.pathsep):
        if not directory:
            continue
        for name in exe_names:
            candidate = os.path.join(directory, name)
            if os.path.isfile(candidate):
                candidates.append([candidate])
    pyenv_versions = Path.home() / ".pyenv" / "pyenv-win" / "versions"
    if pyenv_versions.is_dir():
        versioned: list[tuple[tuple[int, ...], str]] = []
        for child in pyenv_versions.iterdir():
            exe = child / "python.exe"
            if not exe.is_file():
                continue
            parts = child.name.split(".")
            try:
                key = tuple(int(part) for part in parts[:3])
            except ValueError:
                continue
            versioned.append((key, str(exe)))
        for _, exe in sorted(versioned, reverse=True):
            candidates.append([exe])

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


def venv_ready(venv_py: Path) -> bool:
    """A usable venv needs funasr, torch and an fbank backend importable."""
    return (
        run_quiet(
            [
                str(venv_py),
                "-c",
                "import funasr, torch, kaldi_native_fbank",
            ]
        )
        == 0
    )


def ensure_torch(venv_py: Path) -> bool:
    if run_quiet([str(venv_py), "-c", "import torch"]) != 0:
        log(f"Installing {TORCH_SPEC} ...")
        if run_quiet([str(venv_py), "-m", "pip", "install", TORCH_SPEC]) != 0:
            return False
    return True


def ensure_fbank(venv_py: Path) -> bool:
    if run_quiet([str(venv_py), "-c", "import kaldi_native_fbank"]) != 0:
        log(f"Installing {FBANK_SPEC} ...")
        if run_quiet([str(venv_py), "-m", "pip", "install", FBANK_SPEC]) != 0:
            return False
    return True


def prepare_venv(python_cmd: Optional[list[str]], venv_dir: Path) -> bool:
    """Ensure ``venv_dir`` holds a working funasr environment.

    Returns True on success. A ready venv (funasr and torch importable) is
    skipped; an incomplete venv whose pip still works installs the missing
    packages in place; a corrupted one is deleted and recreated (which needs
    ``python_cmd``).
    """
    venv_py = venv_python(venv_dir)
    if venv_py.is_file():
        if venv_ready(venv_py):
            log(f"Virtual environment ready, skipping install: {venv_dir}")
            return True
        if run_quiet([str(venv_py), "-m", "pip", "--version"]) == 0:
            if run_quiet([str(venv_py), "-c", "import funasr"]) == 0:
                log(f"Incomplete existing venv, installing missing deps: {venv_dir}")
            else:
                log(f"FunASR missing in existing venv, installing: {venv_dir}")
        else:
            log(f"Corrupted venv detected, recreating: {venv_dir}")
            if python_cmd is None:
                return False
            shutil.rmtree(venv_dir, ignore_errors=True)
            if create_venv(python_cmd, venv_dir) is None:
                return False
    else:
        log(f"Creating virtual environment: {venv_dir}")
        if python_cmd is None or create_venv(python_cmd, venv_dir) is None:
            return False

    log(f"Installing {FUNASR_SPEC} ...")
    if run_quiet([str(venv_py), "-m", "pip", "install", "--upgrade", "pip"]) != 0:
        return False
    if run_quiet([str(venv_py), "-m", "pip", "install", FUNASR_SPEC]) != 0:
        return False
    if not ensure_torch(venv_py):
        return False
    if not ensure_fbank(venv_py):
        return False
    if not venv_ready(venv_py):
        return False
    log("FunASR installed")
    return True


def create_venv(python_cmd: list[str], venv_dir: Path) -> Optional[Path]:
    if run_quiet([*python_cmd, "-m", "venv", str(venv_dir)]) != 0:
        return None
    return venv_python(venv_dir)


def modelscope_cache_dirs() -> list[Path]:
    """Directories used by ModelScope caches (legacy hub and current models)."""
    env = os.environ.get("MODELSCOPE_CACHE")
    base = Path(env) if env else Path.home() / ".cache" / "modelscope"
    return [base / "hub", base / "models", base]


def cache_contains(root: Path, needle: str) -> bool:
    if not root.is_dir():
        return False
    target = needle.replace("-", "_").lower()
    for pattern in ("*", "*/*", "*/*/*"):
        try:
            entries = list(root.glob(pattern))
        except OSError:
            continue
        for entry in entries:
            try:
                is_dir = entry.is_dir()
            except OSError:
                continue
            if is_dir and target in entry.name.replace("-", "_").lower():
                return True
    return False


def models_ready(model_id: str) -> bool:
    main_needle = model_id.rsplit("/", 1)[-1].lower()
    dirs = modelscope_cache_dirs()

    def has(needle: str) -> bool:
        return any(cache_contains(root, needle) for root in dirs)

    return has(main_needle) and has("fsmn_vad")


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

    # A ready venv is enough to finish (model warm-up uses the venv python).
    # An incomplete venv with a working pip is repaired in place without
    # needing a system Python; only creating/recreating a venv requires 3.10+.
    if venv_py.is_file() and venv_ready(venv_py):
        log(f"Virtual environment ready, skipping install: {venv_dir}")
    else:
        can_repair = (
            venv_py.is_file()
            and run_quiet([str(venv_py), "-m", "pip", "--version"]) == 0
        )
        python_cmd: Optional[list[str]] = None
        if not can_repair:
            python_cmd = find_python(args.python)
            if python_cmd is None:
                print(NO_PYTHON_MESSAGE, flush=True)
                return EXIT_NO_PYTHON
            log(f"Using Python: {' '.join(python_cmd)}")
        if not prepare_venv(python_cmd, venv_dir):
            print(INSTALL_FAILED_MESSAGE, flush=True)
            return 1
        venv_py = venv_python(venv_dir)
    hub = modelscope_cache_dirs()
    if models_ready(args.model):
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
