#!/usr/bin/env python3
"""Compare corresponding PNG renders as a parity diagnostic."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from PIL import Image, ImageChops


def pngs(directory: Path) -> list[Path]:
    return sorted(p for p in directory.iterdir() if p.suffix.lower() == ".png")


def compare(reference: Path, candidate: Path, threshold: int) -> dict:
    with Image.open(reference).convert("RGB") as ref, Image.open(candidate).convert("RGB") as cand:
        if ref.size != cand.size:
            return {
                "reference": reference.name,
                "candidate": candidate.name,
                "status": "size-mismatch",
                "reference_size": ref.size,
                "candidate_size": cand.size,
            }

        diff = ImageChops.difference(ref, cand)
        channel_pixels = ref.width * ref.height * 3
        absolute_sum = 0
        for channel in diff.split():
            absolute_sum += sum(value * count for value, count in enumerate(channel.histogram()))
        mean_absolute_error = absolute_sum / channel_pixels

        max_channel = diff.getchannel("R")
        max_channel = ImageChops.lighter(max_channel, diff.getchannel("G"))
        max_channel = ImageChops.lighter(max_channel, diff.getchannel("B"))
        changed = max_channel.point(lambda value: 255 if value > threshold else 0)
        changed_histogram = changed.histogram()
        changed_fraction = changed_histogram[255] / (ref.width * ref.height)

        return {
            "reference": reference.name,
            "candidate": candidate.name,
            "status": "compared",
            "size": ref.size,
            "mean_absolute_error": round(mean_absolute_error, 4),
            "changed_fraction": round(changed_fraction, 6),
            "pixel_threshold": threshold,
        }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("reference_dir", type=Path)
    parser.add_argument("candidate_dir", type=Path)
    parser.add_argument("--threshold", type=int, default=16)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()

    reference_files = pngs(args.reference_dir)
    candidate_files = pngs(args.candidate_dir)
    report = {
        "reference_dir": str(args.reference_dir),
        "candidate_dir": str(args.candidate_dir),
        "reference_count": len(reference_files),
        "candidate_count": len(candidate_files),
        "count_match": len(reference_files) == len(candidate_files),
        "comparisons": [
            compare(reference, candidate, args.threshold)
            for reference, candidate in zip(reference_files, candidate_files)
        ],
        "note": "Use these metrics diagnostically; complete parity still requires full-size visual inspection.",
    }

    payload = json.dumps(report, ensure_ascii=False, indent=2)
    if args.output:
        args.output.write_text(payload + "\n", encoding="utf-8")
    print(payload)
    return 0 if report["count_match"] else 2


if __name__ == "__main__":
    raise SystemExit(main())
