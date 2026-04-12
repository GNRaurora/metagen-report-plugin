from __future__ import annotations
from typing import Dict, Any


def parse_fastp(data: Dict[str, Any]) -> Dict[str, Any]:
    summary = data.get("summary", {})
    before = summary.get("before_filtering", {})
    after = summary.get("after_filtering", {})

    raw_reads = int(before.get("total_reads", 0) or 0)
    clean_reads = int(after.get("total_reads", 0) or 0)

    q20_rate = float(after.get("q20_rate", 0.0) or 0.0)
    q30_rate = float(after.get("q30_rate", 0.0) or 0.0)
    gc_content = float(after.get("gc_content", 0.0) or 0.0)

    dup = data.get("duplication", {})
    duplication_rate = float(dup.get("rate", 0.0) or 0.0)

    adapter_cutting = data.get("adapter_cutting", {})
    adapter_trimmed_reads = int(adapter_cutting.get("adapter_trimmed_reads", 0) or 0)

    return {
        "raw_reads": raw_reads,
        "clean_reads": clean_reads,
        "q20_rate": q20_rate,
        "q30_rate": q30_rate,
        "gc_content": gc_content,
        "duplication_rate": duplication_rate,
        "adapter_trimmed_reads": adapter_trimmed_reads,
    }
