from __future__ import annotations

from datetime import datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


SCHEMA_VERSION = "2.0"


class FlexibleModel(BaseModel):
    model_config = ConfigDict(extra="allow", populate_by_name=True)


class Taxon(FlexibleModel):
    name: str
    rank: str = "genus"
    abundance: float


class Alert(FlexibleModel):
    code: str
    severity: str
    message: str
    metric: str
    value: float | int | str
    threshold: str
    title: Optional[str] = None
    evidence_id: Optional[str] = None
    problem: Optional[str] = None
    evidence: Optional[str] = None
    impact: Optional[str] = None
    recommendation: Optional[str] = None


class QcMetrics(FlexibleModel):
    raw_reads: Optional[int] = None
    clean_reads: Optional[int] = None
    q20_rate: Optional[float] = None
    q30_rate: Optional[float] = None
    gc_content: Optional[float] = None
    duplication_rate: Optional[float] = None
    adapter_trimmed_reads: Optional[int] = None


class AssemblyMetrics(FlexibleModel):
    tool: str = "QUAST"
    contig_count: Optional[int] = None
    total_length: Optional[int] = None
    n50: Optional[int] = None
    max_contig: Optional[int] = None


class BinningMetrics(FlexibleModel):
    tool: str = "MetaBAT2 / CheckM"
    bin_count: Optional[int] = None
    high_quality_bins: Optional[int] = None
    medium_quality_bins: Optional[int] = None
    average_completeness: Optional[float] = None
    average_contamination: Optional[float] = None


class TaxonomyMetrics(FlexibleModel):
    tool: str = "Kraken2"
    classified_rate: Optional[float] = None
    top_taxa: list[Taxon] = Field(default_factory=list)


class FunctionMetrics(FlexibleModel):
    tool: Optional[str] = None
    pathway_count: Optional[int] = None
    gene_family_count: Optional[int] = None
    top_pathways: list[dict[str, Any]] = Field(default_factory=list)


class RawFile(FlexibleModel):
    path: str
    file_type: Optional[str] = None
    checksum: Optional[str] = None
    size_bytes: Optional[int] = None


class InputFileCheck(FlexibleModel):
    path: str
    exists: Optional[bool] = None
    checksum: Optional[str] = None
    checksum_ok: Optional[bool] = None
    message: Optional[str] = None


class AnalysisRun(FlexibleModel):
    run_id: str
    run_at: datetime = Field(default_factory=datetime.now)
    module: Optional[Literal["qc", "assembly", "taxonomy", "function", "binning", "report"]] = None
    software_versions: dict[str, str] = Field(default_factory=dict)
    parameters: dict[str, Any] = Field(default_factory=dict)
    input_file_checks: list[InputFileCheck] = Field(default_factory=list)
    output_paths: list[str] = Field(default_factory=list)


class SampleResult(FlexibleModel):
    sample_id: str
    sample_name: Optional[str] = None
    group: Optional[str] = None
    source: Optional[str] = None
    batch: Optional[str] = None
    treatment: Optional[str] = None
    timepoint: Optional[str] = None
    raw_files: list[RawFile] = Field(default_factory=list)
    analysis_runs: list[AnalysisRun] = Field(default_factory=list)
    qc: QcMetrics = Field(default_factory=QcMetrics)
    assembly: AssemblyMetrics = Field(default_factory=AssemblyMetrics)
    binning: BinningMetrics = Field(default_factory=BinningMetrics)
    taxonomy: TaxonomyMetrics = Field(default_factory=TaxonomyMetrics)
    function: FunctionMetrics = Field(default_factory=FunctionMetrics)
    alerts: list[Alert] = Field(default_factory=list)


class Summary(FlexibleModel):
    sample_count: int
    alert_count: int
    severe_alert_count: int
    avg_q30_rate: Optional[float] = None
    avg_classified_rate: Optional[float] = None
    avg_high_quality_bins: Optional[float] = None
    best_q30_sample_id: Optional[str] = None
    best_classified_sample_id: Optional[str] = None
    highest_hq_bins_sample_id: Optional[str] = None
    largest_assembly_sample_id: Optional[str] = None


class ExperimentGroup(FlexibleModel):
    group_id: str
    group_name: Optional[str] = None
    treatment: Optional[str] = None
    timepoint: Optional[str] = None
    batch: Optional[str] = None
    sample_ids: list[str] = Field(default_factory=list)


class ExperimentalDesign(FlexibleModel):
    groups: list[ExperimentGroup] = Field(default_factory=list)
    treatments: list[str] = Field(default_factory=list)
    timepoints: list[str] = Field(default_factory=list)
    batches: list[str] = Field(default_factory=list)


class SequencingInfo(FlexibleModel):
    platform: Optional[str] = None
    read_length: Optional[str] = None
    database_versions: dict[str, str] = Field(default_factory=dict)


class Project(FlexibleModel):
    project_id: str
    project_name: Optional[str] = None
    client: Optional[str] = None
    subject: Optional[str] = None
    created_at: datetime = Field(default_factory=datetime.now)
    experimental_design: ExperimentalDesign = Field(default_factory=ExperimentalDesign)
    sequencing: SequencingInfo = Field(default_factory=SequencingInfo)


class ComparisonRow(FlexibleModel):
    sample_id: str
    sample_name: Optional[str] = None
    group: Optional[str] = None
    batch: Optional[str] = None
    q30_rate: Optional[float] = None
    gc_content: Optional[float] = None
    classified_rate: Optional[float] = None
    high_quality_bins: Optional[int] = None
    medium_quality_bins: Optional[int] = None
    n50: Optional[int] = None
    total_length: Optional[int] = None


class Comparison(FlexibleModel):
    rows: list[ComparisonRow] = Field(default_factory=list)
    metrics: list[str] = Field(default_factory=list)
    group_by: Optional[str] = "group"
    best_q30_sample_id: Optional[str] = None
    best_classified_sample_id: Optional[str] = None
    highest_hq_bins_sample_id: Optional[str] = None
    largest_assembly_sample_id: Optional[str] = None


class OrdinationAxis(FlexibleModel):
    label: str
    explained: Optional[float] = None


class OrdinationPoint(FlexibleModel):
    sample_id: Optional[str] = None
    label: Optional[str] = None
    group: Optional[str] = None
    x: float
    y: float


class OrdinationVector(FlexibleModel):
    label: str
    x: float
    y: float


class Ordination(FlexibleModel):
    method: Optional[str] = None
    axes: list[OrdinationAxis] = Field(default_factory=list)
    samples: list[OrdinationPoint] = Field(default_factory=list)
    env_factors: list[OrdinationVector] = Field(default_factory=list)
    feature_points: list[OrdinationPoint] = Field(default_factory=list)
    background_points: list[OrdinationPoint] = Field(default_factory=list)
    permutation_p: Optional[float] = None


class ChartCaption(FlexibleModel):
    summary: str = ""
    interpretation: str = ""
    evidence: list[Any] = Field(default_factory=list)


class CustomChart(FlexibleModel):
    id: str
    type: str
    title: Optional[str] = None
    description: Optional[str] = None
    section: Optional[str] = None
    section_key: Optional[str] = None
    data_source: Optional[str] = None
    data: dict[str, Any] = Field(default_factory=dict)
    style: dict[str, Any] = Field(default_factory=dict)
    caption: ChartCaption = Field(default_factory=ChartCaption)
    include_in_report: bool = True
    image_path: Optional[str] = None
    source_sample_ids: list[str] = Field(default_factory=list)
    source_metric_ids: list[str] = Field(default_factory=list)


class Evidence(FlexibleModel):
    evidence_id: str
    conclusion_id: Optional[str] = None
    sample_id: Optional[str] = None
    metric: Optional[str] = None
    value: Optional[float | int | str] = None
    chart_id: Optional[str] = None
    threshold: Optional[str] = None
    rule_code: Optional[str] = None
    source: Optional[str] = None
    analysis_run_id: Optional[str] = None


class ProjectReport(FlexibleModel):
    schema_version: str = SCHEMA_VERSION
    project_id: str
    generated_at: datetime
    project: Project
    samples: list[SampleResult]
    summary: Summary
    comparison: Comparison = Field(default_factory=Comparison)
    ordination: Ordination = Field(default_factory=Ordination)
    custom_charts: list[CustomChart] = Field(default_factory=list)
    analysis_runs: list[AnalysisRun] = Field(default_factory=list)
    evidence: list[Evidence] = Field(default_factory=list)
    rules_version: Optional[str] = None


def report_json_schema() -> dict[str, Any]:
    return ProjectReport.model_json_schema()


def dump_report(report: ProjectReport) -> dict[str, Any]:
    return report.model_dump(mode="json", exclude_none=False)


def validate_report_payload(payload: dict[str, Any]) -> dict[str, Any]:
    return dump_report(ProjectReport.model_validate(payload))
