from __future__ import annotations
from typing import Dict, List


def parse_kraken2_report(report_text: str, top_n: int = 10) -> Dict:
    lines = [x for x in report_text.splitlines() if x.strip()]
    if not lines:
        return {"classified_rate": 0.0, "top_taxa": []}

    taxa: List[Dict] = []
    classified = 0.0

    for ln in lines:
        # Kraken2 常见格式：pct\tclade_reads\ttaxon_reads\trank\ttaxid\tname
        parts = ln.split("\t")
        if len(parts) < 6:
            continue
        pct = float(parts[0]) / 100.0
        rank = parts[3].strip()
        name = parts[5].strip()

        if name.lower() == "unclassified":
            continue
        classified += pct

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

    taxa_sorted = sorted(taxa, key=lambda x: x["abundance"], reverse=True)[:top_n]
    return {
        "classified_rate": min(classified, 1.0),
        "top_taxa": taxa_sorted,
    }
