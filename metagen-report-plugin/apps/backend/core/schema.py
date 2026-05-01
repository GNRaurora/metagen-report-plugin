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
    raw_reads: Optional[int] = None
    clean_reads: Optional[int] = None
    q20_rate: Optional[float] = None
    q30_rate: Optional[float] = None
    gc_content: Optional[float] = None
    duplication_rate: Optional[float] = None
    adapter_trimmed_reads: Optional[int] = None


class AssemblyMetrics(BaseModel):
    contig_count: Optional[int] = None
    total_length: Optional[int] = None
    n50: Optional[int] = None
    max_contig: Optional[int] = None


class BinningMetrics(BaseModel):
    tool: str = "MetaBAT2"
    bin_count: Optional[int] = None
    high_quality_bins: Optional[int] = None
    medium_quality_bins: Optional[int] = None


class TaxonomyMetrics(BaseModel):
    tool: str = "Kraken2"
    classified_rate: Optional[float] = None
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
