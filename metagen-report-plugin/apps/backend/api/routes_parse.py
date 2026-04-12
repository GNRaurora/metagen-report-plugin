from __future__ import annotations
from datetime import datetime
from typing import Any, Dict
from fastapi import APIRouter
from pydantic import BaseModel, Field
from apps.backend.core.parser_fastp import parse_fastp
from apps.backend.core.parser_metabat2 import parse_metabat2_tsv
from apps.backend.core.parser_kraken2 import parse_kraken2_report

router = APIRouter()


class ParseRequest(BaseModel):
    project_id: str = "proj_001"
    sample_id: str = "S1"
    fastp: Dict[str, Any] = Field(default_factory=dict)
    metabat2_tsv: str = ""
    kraken2_report: str = ""


@router.post("/parse")
def parse_payload(req: ParseRequest):
    qc = parse_fastp(req.fastp) if req.fastp else {}
    binning = parse_metabat2_tsv(req.metabat2_tsv) if req.metabat2_tsv else {}
    taxonomy = parse_kraken2_report(req.kraken2_report) if req.kraken2_report else {}

    sample = {
        "sample_id": req.sample_id,
        "qc": {
            "raw_reads": qc.get("raw_reads", 0),
            "clean_reads": qc.get("clean_reads", 0),
            "q20_rate": qc.get("q20_rate", 0.0),
            "q30_rate": qc.get("q30_rate", 0.0),
            "gc_content": qc.get("gc_content", 0.0),
            "duplication_rate": qc.get("duplication_rate", 0.0),
            "adapter_trimmed_reads": qc.get("adapter_trimmed_reads", 0),
        },
        "assembly": {
            "contig_count": 0,
            "total_length": 0,
            "n50": 0,
            "max_contig": 0,
        },
        "binning": {
            "tool": "MetaBAT2",
            "bin_count": binning.get("bin_count", 0),
            "high_quality_bins": binning.get("high_quality_bins", 0),
            "medium_quality_bins": binning.get("medium_quality_bins", 0),
        },
        "taxonomy": {
            "tool": "Kraken2",
            "classified_rate": taxonomy.get("classified_rate", 0.0),
            "top_taxa": taxonomy.get("top_taxa", []),
        },
        "alerts": [],
    }

    payload = {
        "project_id": req.project_id,
        "generated_at": datetime.now().isoformat(),
        "samples": [sample],
        "summary": {
            "sample_count": 1,
            "alert_count": 0,
            "severe_alert_count": 0,
        },
    }
    return payload
