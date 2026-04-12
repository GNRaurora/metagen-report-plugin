from __future__ import annotations
from typing import Dict


def parse_metabat2_tsv(tsv_text: str) -> Dict[str, int]:
    lines = [x for x in tsv_text.splitlines() if x.strip()]
    if not lines:
        return {
            "bin_count": 0,
            "high_quality_bins": 0,
            "medium_quality_bins": 0,
        }

    # 允许两种输入：
    # 1) 每行一个bin名 -> 仅统计数量
    # 2) 包含 completeness/contamination 列
    header = lines[0].lower()
    has_metrics = ("completeness" in header and "contamination" in header)

    if not has_metrics:
        count = max(len(lines) - 1, 0) if ("bin" in header or "name" in header) else len(lines)
        return {
            "bin_count": count,
            "high_quality_bins": 0,
            "medium_quality_bins": 0,
        }

    cols = [c.strip().lower() for c in lines[0].split("\t")]
    c_idx = cols.index("completeness")
    ct_idx = cols.index("contamination")

    hq = 0
    mq = 0
    count = 0
    for row in lines[1:]:
        parts = row.split("\t")
        if len(parts) <= max(c_idx, ct_idx):
            continue
        count += 1
        comp = float(parts[c_idx])
        cont = float(parts[ct_idx])
        if comp >= 90 and cont <= 5:
            hq += 1
        elif comp >= 50 and cont <= 10:
            mq += 1

    return {
        "bin_count": count,
        "high_quality_bins": hq,
        "medium_quality_bins": mq,
    }
