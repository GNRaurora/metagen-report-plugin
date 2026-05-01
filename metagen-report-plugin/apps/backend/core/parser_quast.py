from __future__ import annotations

import csv
import re
from io import StringIO
from typing import Any


def _to_int(value: Any) -> int | None:
    if value in (None, ""):
        return None
    text = str(value).strip().replace(",", "")
    match = re.search(r"-?\d+(?:\.\d+)?", text)
    if not match:
        return None
    return int(float(match.group(0)))


def _normalize_metric(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", name.lower()).strip()


def _assign_metric(target: dict[str, Any], metric_name: str, value: Any) -> None:
    normalized = _normalize_metric(metric_name)
    mapping = {
        "# contigs": "contig_count",
        "contigs": "contig_count",
        "contig count": "contig_count",
        "total length": "total_length",
        "total length 0 bp": "total_length",
        "total length 1000 bp": "total_length",
        "n50": "n50",
        "largest contig": "max_contig",
        "max contig": "max_contig",
    }
    key = mapping.get(normalized)
    if key is None:
        return
    numeric = _to_int(value)
    if numeric is not None:
        target[key] = numeric


def parse_quast_report(report_text: str) -> dict[str, Any]:
    lines = [line.strip() for line in report_text.splitlines() if line.strip()]
    if not lines:
        return {}

    result: dict[str, Any] = {}

    if len(lines) >= 2 and ("\t" in lines[0] or "," in lines[0]):
        delimiter = "\t" if "\t" in lines[0] else ","
        reader = csv.DictReader(StringIO("\n".join(lines[:2])), delimiter=delimiter)
        row = next(reader, None)
        if row:
            for key, value in row.items():
                if key is not None:
                    _assign_metric(result, key, value)
            if result:
                return result

    for line in lines:
        if "\t" in line:
            parts = line.split("\t", 1)
        elif "," in line:
            parts = line.split(",", 1)
        elif ":" in line:
            parts = line.split(":", 1)
        else:
            continue

        if len(parts) != 2:
            continue
        metric_name, metric_value = parts
        _assign_metric(result, metric_name, metric_value)

    return result
