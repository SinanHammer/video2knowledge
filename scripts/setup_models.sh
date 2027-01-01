#!/usr/bin/env bash
# One-time, user-run installer for the isolated FunASR environment and model.
# Usage (repository): bash scripts/setup_models.sh --with-funasr [--python /path/to/python3.10+] [--model iic/SenseVoiceSmall]
# Usage (portable build, extracted directory root): bash resources/setup_models.sh --with-funasr [options]
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VENV_DIR="$ROOT_DIR/.venv-funasr"
MODEL_ID="iic/SenseVoiceSmall"
PYTHON_OVERRIDE=""
WITH_FUNASR=0
DRY_RUN=0
PYTHON_CMD=()

usage() {
  cat <<'EOF'
Usage (repository): bash scripts/setup_models.sh --with-funasr [options]
Usage (portable build): bash resources/setup_models.sh --with-funasr [options]

Creates an isolated .venv-funasr Python environment, installs FunASR, and
downloads the SenseVoice-Small and FSMN-VAD models into the local model cache.
Run manually when local transcription is needed; the desktop application never
runs this script automatically.

Options:
  --with-funasr       Install FunASR and download the ASR/VAD models
  --python PATH       Python 3.10+ interpreter used to create .venv-funasr
  --model MODEL       FunASR/ModelScope model id (default: iic/SenseVoiceSmall)
  --dry-run           Print the selected Python interpreter and exit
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
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done

if [ "$WITH_FUNASR" -ne 1 ]; then
  echo "Specify --with-funasr to install FunASR." >&2
  usage >&2
  exit 2
fi

check_python_command() {
  if [ "$#" -eq 0 ]; then
    return 1
  fi
  if ! command -v "$1" >/dev/null 2>&1; then
    return 1
  fi
  "$@" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)' >/dev/null 2>&1
}

find_python() {
  if [ -n "$PYTHON_OVERRIDE" ]; then
    if check_python_command "$PYTHON_OVERRIDE"; then
      PYTHON_CMD=("$PYTHON_OVERRIDE")
      return 0
    fi
    return 1
  fi
  local candidate version
  for candidate in python3.12 python3.11 python3.10 python3 python; do
    if check_python_command "$candidate"; then
      PYTHON_CMD=("$candidate")
      return 0
    fi
  done
  for version in 3.12 3.11 3.10; do
    if command -v py >/dev/null 2>&1 &&
       check_python_command py "-$version"; then
      PYTHON_CMD=(py "-$version")
      return 0
    fi
  done
  if [ -n "${USERPROFILE:-}" ]; then
    local win_root
    win_root="$(cygpath -u "$USERPROFILE" 2>/dev/null || echo "$USERPROFILE")"
    for candidate in "$win_root/.pyenv/pyenv-win/versions/"3.12.*/python.exe \
                     "$win_root/.pyenv/pyenv-win/versions/"3.11.*/python.exe \
                     "$win_root/.pyenv/pyenv-win/versions/"3.10.*/python.exe; do
      if [ -f "$candidate" ] && check_python_command "$candidate"; then
        PYTHON_CMD=("$candidate")
        return 0
      fi
    done
  fi
  return 1
}

if ! find_python; then
  echo "Python 3.10+ is required for FunASR. Install it or pass --python PATH." >&2
  exit 1
fi
echo "Using Python: ${PYTHON_CMD[*]}"
if [ "$DRY_RUN" -eq 1 ]; then
  exit 0
fi
"${PYTHON_CMD[@]}" --version

if [ ! -d "$VENV_DIR" ]; then
  echo "Creating isolated virtual environment: $VENV_DIR"
  "${PYTHON_CMD[@]}" -m venv "$VENV_DIR"
fi

if [ -x "$VENV_DIR/Scripts/python.exe" ]; then
  VENV_PY="$VENV_DIR/Scripts/python.exe"
else
  VENV_PY="$VENV_DIR/bin/python"
fi

echo "Installing/upgrading pip and FunASR..."
"$VENV_PY" -m pip install --upgrade pip
"$VENV_PY" -m pip install 'funasr>=1.4.29,<2'

echo "Downloading model and VAD cache: $MODEL_ID"
"$VENV_PY" -c 'import sys; from funasr import AutoModel; AutoModel(model=sys.argv[1], vad_model="fsmn-vad", disable_update=True); print("Model ready:", sys.argv[1], "+ fsmn-vad")' "$MODEL_ID"

echo "FunASR environment ready: $VENV_PY"
echo "Verify with: \"$VENV_PY\" -c 'import funasr'"
