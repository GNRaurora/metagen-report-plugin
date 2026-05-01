from __future__ import annotations

from typing import Any


def _to_float(value: Any) -> float | None:
    if value in (None, ""):
        return None
    try:
        return float(str(value).strip())
    except ValueError:
        return None


def _mean(values: list[float]) -> float | None:
    if not values:
        return None
    return sum(values) / len(values)


def parse_checkm_tsv(tsv_text: str) -> dict[str, Any]:
    lines = [line.strip() for line in tsv_text.splitlines() if line.strip()]
    if not lines:
        return {}

    header = [column.strip().lower().replace(" ", "_") for column in lines[0].split("\t")]
    if "completeness" not in header or "contamination" not in header:
        return {}

    completeness_idx = header.index("completeness")
    contamination_idx = header.index("contamination")

    count = 0
    high_quality = 0
    medium_quality = 0
    completeness_values: list[float] = []
    contamination_values: list[float] = []

    for row in lines[1:]:
        parts = row.split("\t")
        if len(parts) <= max(completeness_idx, contamination_idx):
            continue

        completeness = _to_float(parts[completeness_idx])
        contamination = _to_float(parts[contamination_idx])
        if completeness is None or contamination is None:
            continue

        count += 1
        completeness_values.append(completeness)
        contamination_values.append(contamination)

        if completeness >= 90 and contamination <= 5:
            high_quality += 1
        elif completeness >= 50 and contamination <= 10:
            medium_quality += 1

    return {
        "bin_count": count or None,
        "high_quality_bins": high_quality if count else None,
        "medium_quality_bins": medium_quality if count else None,
        "average_completeness": _mean(completeness_values),
        "average_contamination": _mean(contamination_values),
    }
