from __future__ import annotations
from typing import Any, Dict, List


def _to_fraction(raw_pct: str) -> float | None:
    try:
        return float(raw_pct) / 100.0
    except (TypeError, ValueError):
        return None


def parse_kraken2_report(report_text: str, top_n: int = 10) -> Dict[str, Any]:
    lines = [x for x in report_text.splitlines() if x.strip()]
    if not lines:
        return {"classified_rate": None, "top_taxa": []}

    taxa: List[Dict[str, Any]] = []
    unclassified_rate: float | None = None
    root_rate: float | None = None
    classified_fragments = 0.0

    for ln in lines:
        # Kraken2 常见格式：pct\tclade_reads\ttaxon_reads\trank\ttaxid\tname
        parts = ln.split("\t")
        if len(parts) < 6:
            continue
        pct = _to_fraction(parts[0])
        if pct is None:
            continue
        rank = parts[3].strip()
        name = parts[5].strip()

        if name.lower() == "unclassified":
            unclassified_rate = pct
            continue
        if rank == "R" or name.lower() == "root":
            root_rate = pct
            continue

        if rank in {"G", "S", "F", "O", "C", "P", "D"}:
            rank_map = {
                "G": "genus",
                "S": "species",
                "F": "family",
                "O": "order",
                "C": "class",
                "P": "phylum",
                "D": "domain",
            }
            taxa.append({"name": name, "rank": rank_map.get(rank, "genus"), "abundance": pct})
            classified_fragments += pct

    taxa_sorted = sorted(taxa, key=lambda x: x["abundance"], reverse=True)[:top_n]
    classified_rate = None
    if unclassified_rate is not None:
        classified_rate = min(max(1.0 - unclassified_rate, 0.0), 1.0)
    elif root_rate is not None:
        classified_rate = min(max(root_rate, 0.0), 1.0)
    elif classified_fragments:
        classified_rate = min(max(classified_fragments, 0.0), 1.0)

    return {
        "classified_rate": classified_rate,
        "top_taxa": taxa_sorted,
    }
