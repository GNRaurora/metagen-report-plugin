from __future__ import annotations
from datetime import datetime
from typing import Any, Dict, List
from fastapi import APIRouter
from pydantic import BaseModel, Field
from apps.backend.core.parser_fastp import parse_fastp
from apps.backend.core.parser_metabat2 import parse_metabat2_tsv
from apps.backend.core.parser_kraken2 import parse_kraken2_report

router = APIRouter()


class SampleInput(BaseModel):
    sample_id: str
    fastp: Dict[str, Any] = Field(default_factory=dict)
    metabat2_tsv: str = ""
    kraken2_report: str = ""


class ParseRequest(BaseModel):
    project_id: str = "proj_001"
    # backward compatible: single-sample fields
    sample_id: str = "S1"
    fastp: Dict[str, Any] = Field(default_factory=dict)
    metabat2_tsv: str = ""
    kraken2_report: str = ""
    # new: batch samples
    samples: List[SampleInput] = Field(default_factory=list)


def _build_sample(item: SampleInput) -> Dict[str, Any]:
    qc = parse_fastp(item.fastp) if item.fastp else {}
    binning = parse_metabat2_tsv(item.metabat2_tsv) if item.metabat2_tsv else {}
    taxonomy = parse_kraken2_report(item.kraken2_report) if item.kraken2_report else {}

    return {
        "sample_id": item.sample_id,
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


@router.post("/parse")
def parse_payload(req: ParseRequest):
    if req.samples:
        parsed_samples = [_build_sample(sample) for sample in req.samples]
    else:
        parsed_samples = [
            _build_sample(
                SampleInput(
                    sample_id=req.sample_id,
                    fastp=req.fastp,
                    metabat2_tsv=req.metabat2_tsv,
                    kraken2_report=req.kraken2_report,
                )
            )
        ]

    payload = {
        "project_id": req.project_id,
        "generated_at": datetime.now().isoformat(),
        "samples": parsed_samples,
        "summary": {
            "sample_count": len(parsed_samples),
            "alert_count": 0,
            "severe_alert_count": 0,
        },
    }
    return payload
