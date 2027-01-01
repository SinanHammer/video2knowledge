#!/usr/bin/env python3
"""Local FunASR caption CLI.

Usage:
    .venv-funasr/Scripts/python.exe scripts/asr_caption.py \
        --video test.mp4 --out-dir ./output --language zh --asr-backend funasr

Produces UTF-8 subtitles.srt in --out-dir. All processing is local; no B 站
Cookie or credential is read or forwarded.
"""

from __future__ import annotations

import argparse
import importlib
import os
import sys
from pathlib import Path
from typing import Any

DEFAULT_MODEL = "SenseVoiceSmall"
SUPPORTED_LANGUAGES = frozenset({"auto", "zh", "en", "ja", "ko"})
SUPPORTED_BACKENDS = frozenset({"funasr"})


def format_srt_timestamp(seconds: float) -> str:
    """Format seconds as an SRT HH:MM:SS,mmm timestamp."""
    total_ms = max(0, int(round(seconds * 1000)))
    hours, rem = divmod(total_ms, 3_600_000)
    minutes, rem = divmod(rem, 60_000)
    secs, millis = divmod(rem, 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{millis:03d}"


def parse_segments(result: Any) -> list[dict[str, Any]]:
    """Normalize FunASR output (list/dict of segments) into {start,end,text}."""
    if isinstance(result, dict):
        result = [result]
    if not isinstance(result, list):
        raise ValueError("FunASR result is not a list of segments")

    segments: list[dict[str, Any]] = []
    for item in result:
        if not isinstance(item, dict):
            continue
        text = str(item.get("text") or "").strip()
        if not text:
            continue
        start = float(item.get("start", 0.0) or 0.0)
        end = float(item.get("end", start) or start)
        if end < start:
            end = start
        segments.append({"start": start, "end": end, "text": text})
    return segments


def render_srt(segments: list[dict[str, Any]]) -> str:
    """Render normalized segments as a strict SRT document."""
    blocks: list[str] = []
    for index, seg in enumerate(segments, start=1):
        text = str(seg["text"]).replace("\r\n", "\n").strip()
        if not text:
            continue
        start = format_srt_timestamp(float(seg["start"]))
        end = format_srt_timestamp(float(seg["end"]))
        blocks.append(f"{len(blocks) + 1}\n{start} --> {end}\n{text}\n")
    return "\n".join(blocks)


def load_backend(backend_module: str) -> Any:
    """Load the FunASR module (injectable for offline tests)."""
    return importlib.import_module(backend_module)


def transcribe(
    video: Path,
    language: str,
    model: str,
    backend_module: str,
) -> str:
    funasr = load_backend(backend_module)
    constructor = getattr(funasr, "AutoModel", None)
    if constructor is None:
        raise RuntimeError(f"Backend module {backend_module} has no AutoModel")
    asr_model = constructor(model=model)
    kwargs: dict[str, Any] = {}
    if language and language != "auto":
        kwargs["language"] = language
    result = asr_model.generate(str(video), **kwargs)
    srt = render_srt(parse_segments(result))
    if not srt.strip():
        raise RuntimeError("FunASR produced no subtitle cues")
    return srt


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Transcribe a local video with FunASR into subtitles.srt"
    )
    parser.add_argument("--video", required=True, help="Path to the local video file")
    parser.add_argument("--out-dir", required=True, help="Directory for subtitles.srt")
    parser.add_argument(
        "--language", default="zh", help="Language code: auto|zh|en|ja|ko (default: zh)"
    )
    parser.add_argument(
        "--asr-backend", default="funasr", help="ASR backend (default: funasr)"
    )
    parser.add_argument("--model", default=DEFAULT_MODEL, help="FunASR model id")
    parser.add_argument(
        "--backend-module",
        default="funasr",
        help="Importable Python module providing AutoModel (default: funasr)",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    if args.asr_backend not in SUPPORTED_BACKENDS:
        print(f"Unsupported ASR backend: {args.asr_backend}", file=sys.stderr)
        return 2
    language = str(args.language).strip().lower() or "zh"
    if language not in SUPPORTED_LANGUAGES:
        print(f"Unsupported language: {args.language}", file=sys.stderr)
        return 2
    video = Path(args.video).expanduser()
    if not video.is_file():
        print("Video file does not exist.", file=sys.stderr)
        return 2

    out_dir = Path(args.out_dir).expanduser()
    out_dir.mkdir(parents=True, exist_ok=True)
    try:
        srt = transcribe(video, language, args.model, args.backend_module)
    except Exception as exc:  # noqa: BLE001
        # Never echo local paths or model cache details to stderr for UI display.
        print(f"Transcription failed: {type(exc).__name__}", file=sys.stderr)
        return 1

    target = out_dir / "subtitles.srt"
    tmp = out_dir / "subtitles.srt.tmp"
    tmp.write_text(srt + "\n", encoding="utf-8", newline="\n")
    os.replace(tmp, target)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
