#!/usr/bin/env python3
"""Local FunASR caption CLI.

Usage (repository):
    .venv-funasr/Scripts/python.exe scripts/asr_caption.py \
        --video test.mp4 --out-dir ./output --language zh --asr-backend funasr
Usage (portable build, extracted directory root):
    .venv-funasr/Scripts/python.exe resources/asr_caption.py \
        --video test.mp4 --out-dir ./output --language zh --asr-backend funasr

Produces UTF-8 subtitles.srt in --out-dir. All processing is local; no B 站
Cookie or credential is read or forwarded. FunASR is run in offline/model-cache
only mode so clicking transcription never downloads models at runtime.
"""

from __future__ import annotations

import argparse
import importlib
import math
import os
import re
import sys
from pathlib import Path
from typing import Any

DEFAULT_MODEL = "iic/SenseVoiceSmall"
DEFAULT_VAD_MODEL = "fsmn-vad"
SUPPORTED_LANGUAGES = frozenset({"auto", "zh", "en", "yue", "ja", "ko"})
SUPPORTED_BACKENDS = frozenset({"funasr"})
RICH_TAG_PATTERN = re.compile(r"<\|[^|]*\|>")


def format_srt_timestamp(seconds: float) -> str:
    """Format seconds as an SRT HH:MM:SS,mmm timestamp."""
    total_ms = max(0, int(round(seconds * 1000)))
    hours, rem = divmod(total_ms, 3_600_000)
    minutes, rem = divmod(rem, 60_000)
    secs, millis = divmod(rem, 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{millis:03d}"


def clean_text(text: Any) -> str:
    """Remove SenseVoice rich tags and normalize display text."""
    raw = str(text or "")
    try:
        from funasr.utils.postprocess_utils import (  # type: ignore[import-not-found]
            rich_transcription_postprocess,
        )

        raw = rich_transcription_postprocess(raw)
    except Exception:  # noqa: BLE001
        # Unit tests inject a lightweight backend without funasr installed.
        pass
    return RICH_TAG_PATTERN.sub("", raw).strip()


def _valid_bounds_ms(start: Any, end: Any) -> tuple[float, float] | None:
    if start is None or end is None:
        return None
    try:
        start_ms = float(start)
        end_ms = float(end)
    except (TypeError, ValueError):
        return None
    if not (math.isfinite(start_ms) and math.isfinite(end_ms)):
        return None
    if start_ms < 0 or end_ms <= start_ms:
        return None
    return start_ms, end_ms


def _timestamp_bounds_ms(timestamps: Any) -> tuple[float, float] | None:
    """Extract first/last bounds (milliseconds) from FunASR timestamp fields."""
    if not isinstance(timestamps, (list, tuple)):
        return None
    bounds: list[tuple[float, float]] = []
    for entry in timestamps:
        if isinstance(entry, (list, tuple)) and len(entry) >= 2:
            pair = _valid_bounds_ms(entry[0], entry[1])
        elif isinstance(entry, dict):
            start = entry.get("start_time", entry.get("start"))
            end = entry.get("end_time", entry.get("end"))
            # Dict timestamp entries are documented in seconds.
            try:
                start = float(start) * 1000 if start is not None else None
                end = float(end) * 1000 if end is not None else None
            except (TypeError, ValueError):
                continue
            pair = _valid_bounds_ms(start, end)
        else:
            continue
        if pair is not None:
            bounds.append(pair)
    if not bounds:
        return None
    return min(start for start, _ in bounds), max(end for _, end in bounds)


def parse_segments(result: Any) -> list[dict[str, Any]]:
    """Normalize FunASR output into {start,end,text} with seconds bounds.

    Real VAD + SenseVoice output provides `sentence_info` entries whose
    `start`/`end` are milliseconds. Results without sentence_info fall back to
    top-level `text` plus `timestamp`/`timestamps` bounds. Cues with missing or
    zero-duration timestamps are rejected instead of silently emitting 0s cues.
    """
    if isinstance(result, dict):
        result = [result]
    if not isinstance(result, list):
        raise ValueError("FunASR result is not a list of segments")

    segments: list[dict[str, Any]] = []
    for item in result:
        if not isinstance(item, dict):
            continue
        item_segments: list[dict[str, Any]] = []
        sentences = item.get("sentence_info")
        if isinstance(sentences, list):
            for sentence in sentences:
                if not isinstance(sentence, dict):
                    continue
                text = clean_text(sentence.get("sentence") or sentence.get("text"))
                if not text:
                    continue
                bounds = _valid_bounds_ms(sentence.get("start"), sentence.get("end"))
                if bounds is None:
                    continue
                start_ms, end_ms = bounds
                item_segments.append(
                    {
                        "start": start_ms / 1000.0,
                        "end": end_ms / 1000.0,
                        "text": text,
                    }
                )
        if not item_segments:
            text = clean_text(item.get("text"))
            if text:
                bounds = _timestamp_bounds_ms(
                    item.get("timestamp")
                ) or _timestamp_bounds_ms(item.get("timestamps"))
                if bounds is not None:
                    start_ms, end_ms = bounds
                    item_segments.append(
                        {
                            "start": start_ms / 1000.0,
                            "end": end_ms / 1000.0,
                            "text": text,
                        }
                    )
        segments.extend(item_segments)

    if not segments:
        raise ValueError("FunASR produced no subtitle cues with valid timestamps")
    return segments


def render_srt(segments: list[dict[str, Any]]) -> str:
    """Render normalized segments as a strict SRT document."""
    blocks: list[str] = []
    for seg in segments:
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
    os.environ["FUNASR_MODELSCOPE_LOCAL_ONLY"] = "1"
    funasr = load_backend(backend_module)
    constructor = getattr(funasr, "AutoModel", None)
    if constructor is None:
        raise RuntimeError(f"Backend module {backend_module} has no AutoModel")
    asr_model = constructor(
        model=model,
        vad_model=DEFAULT_VAD_MODEL,
        disable_update=True,
    )
    kwargs: dict[str, Any] = {
        "input": str(video),
        "output_timestamp": True,
        "sentence_timestamp": True,
    }
    if language and language != "auto":
        kwargs["language"] = language
    result = asr_model.generate(**kwargs)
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
        "--language",
        default="zh",
        help="Language code: auto|zh|en|yue|ja|ko (default: zh)",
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
    with tmp.open("w", encoding="utf-8", newline="\n") as handle:
        handle.write(srt)
    os.replace(tmp, target)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
