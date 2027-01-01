#!/usr/bin/env bash
# One-time, user-run installer for the isolated FunASR environment and model.
# Usage: bash scripts/setup_models.sh --with-funasr [--python /path/to/python3.10+] [--model iic/SenseVoiceSmall]
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VENV_DIR="$ROOT_DIR/.venv-funasr"
MODEL_ID="iic/SenseVoiceSmall"
PYTHON_OVERRIDE=""
WITH_FUNASR=0

usage() {
  cat <<'EOF'
Usage: bash scripts/setup_models.sh --with-funasr [options]

Creates an isolated .venv-funasr Python environment, installs FunASR, and
downloads the SenseVoice-Small model. Run manually when local transcription
is needed; the desktop application never runs this script automatically.

Options:
  --with-funasr       Install FunASR and download the ASR model
  --python PATH       Python 3.10+ interpreter used to create .venv-funasr
  --model MODEL       FunASR/ModelScope model id (default: iic/SenseVoiceSmall)
  -h, --help          Show this help
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --with-funasr) WITH_FUNASR=1; shift ;;
    --python)
      if [ "$#" -lt 2 ]; then echo "Missing value for --python" >&2; exit 2; fi
      PYTHON_OVERRIDE="$2"; shift 2 ;;
    --model)
      if [ "$#" -lt 2 ]; then echo "Missing value for --model" >&2; exit 2; fi
      MODEL_ID="$2"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done

if [ "$WITH_FUNASR" -ne 1 ]; then
  echo "Specify --with-funasr to install FunASR." >&2
  usage >&2
  exit 2
fi

check_python() {
  local candidate="$1"
  if [ -z "$candidate" ] || ! command -v "$candidate" >/dev/null 2>&1; then
    return 1
  fi
  "$candidate" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)' >/dev/null 2>&1
}

find_python() {
  local candidates=(
    "$PYTHON_OVERRIDE"
    "python3.12"
    "python3.11"
    "python3.10"
    "python3"
    "python"
    "py -3.12"
    "py -3.11"
    "py -3.10"
  )
  local candidate
  for candidate in "${candidates[@]}"; do
    if [ -n "$candidate" ] && check_python "$candidate"; then
      echo "$candidate"
      return 0
    fi
  done
  if [ -n "${USERPROFILE:-}" ]; then
    local win_root
    win_root="$(cygpath -u "$USERPROFILE" 2>/dev/null || echo "$USERPROFILE")"
    for candidate in "$win_root/.pyenv/pyenv-win/versions/"3.12.*/python.exe \
                     "$win_root/.pyenv/pyenv-win/versions/"3.11.*/python.exe \
                     "$win_root/.pyenv/pyenv-win/versions/"3.10.*/python.exe; do
      if [ -f "$candidate" ] && check_python "$candidate"; then
        echo "$candidate"
        return 0
      fi
    done
  fi
  return 1
}

PYTHON_BIN="$(find_python || true)"
if [ -z "$PYTHON_BIN" ]; then
  echo "Python 3.10+ is required for FunASR. Install it or pass --python PATH." >&2
  exit 1
fi
echo "Using Python: $PYTHON_BIN"
"$PYTHON_BIN" --version

if [ ! -d "$VENV_DIR" ]; then
  echo "Creating isolated virtual environment: $VENV_DIR"
  # shellcheck disable=SC2086
  $PYTHON_BIN -m venv "$VENV_DIR"
fi

if [ -x "$VENV_DIR/Scripts/python.exe" ]; then
  VENV_PY="$VENV_DIR/Scripts/python.exe"
else
  VENV_PY="$VENV_DIR/bin/python"
fi

echo "Installing/upgrading pip and FunASR..."
"$VENV_PY" -m pip install --upgrade pip
"$VENV_PY" -m pip install 'funasr>=1.0,<2'

echo "Downloading model: $MODEL_ID"
"$VENV_PY" -c 'import sys; from funasr import AutoModel; AutoModel(model=sys.argv[1]); print("Model ready:", sys.argv[1])' "$MODEL_ID"

echo "FunASR environment ready: $VENV_PY"
echo "Verify with: \"$VENV_PY\" -c 'import funasr'"
