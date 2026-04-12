from __future__ import annotations
from typing import List, Optional
from pydantic import BaseModel, Field


class Taxon(BaseModel):
    name: str
    rank: str = "genus"
    abundance: float


class Alert(BaseModel):
    code: str
    severity: str
    message: str
    metric: str
    value: float | int | str
    threshold: str
    title: Optional[str] = None


class QcMetrics(BaseModel):
    raw_reads: int = 0
    clean_reads: int = 0
    q20_rate: float = 0.0
    q30_rate: float = 0.0
    gc_content: float = 0.0
    duplication_rate: float = 0.0
    adapter_trimmed_reads: int = 0


class AssemblyMetrics(BaseModel):
    contig_count: int = 0
    total_length: int = 0
    n50: int = 0
    max_contig: int = 0


class BinningMetrics(BaseModel):
    tool: str = "MetaBAT2"
    bin_count: int = 0
    high_quality_bins: int = 0
    medium_quality_bins: int = 0


class TaxonomyMetrics(BaseModel):
    tool: str = "Kraken2"
    classified_rate: float = 0.0
    top_taxa: List[Taxon] = Field(default_factory=list)


class SampleResult(BaseModel):
    sample_id: str
    qc: QcMetrics = Field(default_factory=QcMetrics)
    assembly: AssemblyMetrics = Field(default_factory=AssemblyMetrics)
    binning: BinningMetrics = Field(default_factory=BinningMetrics)
    taxonomy: TaxonomyMetrics = Field(default_factory=TaxonomyMetrics)
    alerts: List[Alert] = Field(default_factory=list)


class Summary(BaseModel):
    sample_count: int
    alert_count: int
    severe_alert_count: int


class ProjectReport(BaseModel):
    project_id: str
    generated_at: str
    samples: List[SampleResult]
    summary: Summary
