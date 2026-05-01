from __future__ import annotations
import re
from typing import Any, Dict


def _to_int(value: Any) -> int | None:
    if value in (None, ""):
        return None
    text = str(value).strip().replace(",", "")
    match = re.search(r"-?\d+(?:\.\d+)?", text)
    if not match:
        return None
    return int(float(match.group(0)))


def _to_float(value: Any) -> float | None:
    if value in (None, ""):
        return None
    text = str(value).strip().replace(",", "")
    match = re.search(r"-?\d+(?:\.\d+)?", text)
    if not match:
        return None
    return float(match.group(0))


def _to_rate(value: Any) -> float | None:
    numeric = _to_float(value)
    if numeric is None:
        return None
    if isinstance(value, str) and "%" in value:
        return numeric / 100.0
    if numeric > 1 and numeric <= 100:
        return numeric / 100.0
    return numeric


def parse_fastp(data: Dict[str, Any]) -> Dict[str, Any]:
    summary = data.get("summary", {})
    before = summary.get("before_filtering", {})
    after = summary.get("after_filtering", {})

    raw_reads = _to_int(before.get("total_reads"))
    clean_reads = _to_int(after.get("total_reads"))

    q20_rate = _to_rate(after.get("q20_rate"))
    q30_rate = _to_rate(after.get("q30_rate"))
    gc_content = _to_rate(after.get("gc_content"))

    dup = data.get("duplication", {})
    duplication_rate = _to_rate(dup.get("rate"))

    adapter_cutting = data.get("adapter_cutting", {})
    adapter_trimmed_reads = _to_int(adapter_cutting.get("adapter_trimmed_reads"))

    return {
        "raw_reads": raw_reads,
        "clean_reads": clean_reads,
        "q20_rate": q20_rate,
        "q30_rate": q30_rate,
        "gc_content": gc_content,
        "duplication_rate": duplication_rate,
        "adapter_trimmed_reads": adapter_trimmed_reads,
    }
