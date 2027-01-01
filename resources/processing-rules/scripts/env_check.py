#!/usr/bin/env python3
"""Host-agnostic environment capability probe.

Prints a JSON report of what this runtime can support so any agent can pick
the right evidence route instead of guessing. Always exits 0; unavailability
is reported, never raised. Standard library only.
"""
import argparse, importlib.util, json, shutil, sys

OPTIONAL_MODULES = {
    "PIL": "Pillow (evidence sheet rendering)",
    "cv2": "OpenCV (adaptive burned-in subtitle scan)",
    "numpy": "NumPy (adaptive scan features)",
    "faster_whisper": "faster-whisper (local ASR, requires an existing local model)",
}


def probe():
    ffprobe = shutil.which("ffprobe")
    ffmpeg = shutil.which("ffmpeg")
    modules = {}
    for name, purpose in OPTIONAL_MODULES.items():
        try:
            ok = importlib.util.find_spec(name) is not None
        except (ImportError, ValueError):
            ok = False
        modules[name] = {"available": ok, "purpose": purpose}
    routes = {
        "text_multisource": True,
        "media_duration_probe": ffprobe is not None,
        "frame_extraction": ffprobe is not None,
        "visual_sheet_render": modules["PIL"]["available"],
        "adaptive_subtitle_scan": ffprobe is not None and modules["cv2"]["available"] and modules["numpy"]["available"],
        "local_asr": modules["faster_whisper"]["available"],
    }
    return {
        "tool": "env_check",
        "python": sys.version.split()[0],
        "ffmpeg": {"ffprobe": ffprobe, "ffmpeg": ffmpeg},
        "optional_modules": modules,
        "routes": routes,
        "notes": [
            "routes.local_asr=True only means the library imports; a local model must still exist.",
            "Image viewing ability of the agent itself is not probed here; the agent must self-assess and record the result.",
        ],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--compact", action="store_true", help="single-line JSON")
    args = parser.parse_args()
    report = probe()
    print(json.dumps(report, ensure_ascii=False, indent=None if args.compact else 2))


if __name__ == "__main__":
    main()
