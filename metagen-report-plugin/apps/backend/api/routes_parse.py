from __future__ import annotations

import json
from datetime import datetime
from typing import Any

from fastapi import APIRouter, HTTPException, Request, UploadFile
from pydantic import BaseModel, ConfigDict, Field
from starlette.datastructures import UploadFile as StarletteUploadFile

from apps.backend.core.schema import (
    AnalysisRun,
    Comparison,
    ComparisonRow,
    CustomChart,
    ExperimentalDesign,
    InputFileCheck,
    Ordination,
    Project,
    ProjectReport,
    RawFile,
    SCHEMA_VERSION,
    SequencingInfo,
    dump_report,
    report_json_schema,
)
from apps.backend.core.parser_checkm import parse_checkm_tsv
from apps.backend.core.parser_fastp import parse_fastp
from apps.backend.core.parser_kraken2 import parse_kraken2_report
from apps.backend.core.parser_metabat2 import parse_metabat2_tsv
from apps.backend.core.parser_quast import parse_quast_report

router = APIRouter()


class SampleInput(BaseModel):
    model_config = ConfigDict(extra="allow")

    sample_id: str
    sample_name: str | None = None
    group: str | None = None
    source: str | None = None
    batch: str | None = None
    treatment: str | None = None
    timepoint: str | None = None
    raw_files: list[dict[str, Any]] = Field(default_factory=list)
    analysis_runs: list[dict[str, Any]] = Field(default_factory=list)
    fastp: dict[str, Any] = Field(default_factory=dict)
    metabat2_tsv: str = ""
    kraken2_report: str = ""
    quast_report: str = ""
    checkm_tsv: str = ""
    function: dict[str, Any] = Field(default_factory=dict)


class ProjectInput(BaseModel):
    model_config = ConfigDict(extra="allow")

    project_id: str = "proj_001"
    project_name: str | None = None
    client: str | None = None
    subject: str | None = None
    created_at: str | None = None
    experimental_design: dict[str, Any] = Field(default_factory=dict)
    sequencing: dict[str, Any] = Field(default_factory=dict)


class ParseRequest(BaseModel):
    model_config = ConfigDict(extra="allow")

    project_id: str = "proj_001"
    project_name: str | None = None
    client: str | None = None
    subject: str | None = None
    project: ProjectInput | None = None
    experimental_design: dict[str, Any] = Field(default_factory=dict)
    sequencing: dict[str, Any] = Field(default_factory=dict)
    sample_id: str = "S1"
    sample_name: str | None = None
    group: str | None = None
    source: str | None = None
    batch: str | None = None
    treatment: str | None = None
    timepoint: str | None = None
    raw_files: list[dict[str, Any]] = Field(default_factory=list)
    analysis_runs: list[dict[str, Any]] = Field(default_factory=list)
    fastp: dict[str, Any] = Field(default_factory=dict)
    metabat2_tsv: str = ""
    kraken2_report: str = ""
    quast_report: str = ""
    checkm_tsv: str = ""
    function: dict[str, Any] = Field(default_factory=dict)
    ordination: dict[str, Any] = Field(default_factory=dict)
    custom_charts: list[dict[str, Any]] = Field(default_factory=list)
    samples: list[SampleInput] = Field(default_factory=list)


def _empty_qc() -> dict[str, Any]:
    return {
        "raw_reads": None,
        "clean_reads": None,
        "q20_rate": None,
        "q30_rate": None,
        "gc_content": None,
        "duplication_rate": None,
        "adapter_trimmed_reads": None,
    }


def _empty_assembly() -> dict[str, Any]:
    return {
        "tool": "QUAST",
        "contig_count": None,
        "total_length": None,
        "n50": None,
        "max_contig": None,
    }


def _empty_binning() -> dict[str, Any]:
    return {
        "tool": "MetaBAT2 / CheckM",
        "bin_count": None,
        "high_quality_bins": None,
        "medium_quality_bins": None,
        "average_completeness": None,
        "average_contamination": None,
    }


def _empty_taxonomy() -> dict[str, Any]:
    return {
        "tool": "Kraken2",
        "classified_rate": None,
        "top_taxa": [],
    }


def _empty_function() -> dict[str, Any]:
    return {
        "tool": None,
        "pathway_count": None,
        "gene_family_count": None,
        "top_pathways": [],
    }


def _merge_sections(defaults: dict[str, Any], *sections: dict[str, Any] | None) -> dict[str, Any]:
    merged = defaults.copy()
    for section in sections:
        if not section:
            continue
        for key, value in section.items():
            if value is None:
                continue
            if isinstance(value, list) and not value:
                continue
            merged[key] = value
    return merged


def _mean(values: list[float | int | None]) -> float | None:
    numeric = [float(value) for value in values if value is not None]
    if not numeric:
        return None
    return sum(numeric) / len(numeric)


def _build_input_checks(item: SampleInput) -> list[InputFileCheck]:
    checks: list[InputFileCheck] = []
    field_map = {
        "fastp": item.fastp,
        "metabat2_tsv": item.metabat2_tsv,
        "kraken2_report": item.kraken2_report,
        "quast_report": item.quast_report,
        "checkm_tsv": item.checkm_tsv,
    }
    for field_name, value in field_map.items():
        supplied = bool(value)
        checks.append(
            InputFileCheck(
                path=field_name,
                exists=supplied,
                checksum_ok=None,
                message="provided" if supplied else "not provided",
            )
        )
    return checks


def _build_analysis_run(item: SampleInput) -> dict[str, Any]:
    supplied_modules: list[str] = []
    if item.fastp:
        supplied_modules.append("qc")
    if item.quast_report:
        supplied_modules.append("assembly")
    if item.kraken2_report:
        supplied_modules.append("taxonomy")
    if item.metabat2_tsv or item.checkm_tsv:
        supplied_modules.append("binning")
    if item.function:
        supplied_modules.append("function")

    module = supplied_modules[0] if len(supplied_modules) == 1 else None
    return AnalysisRun(
        run_id=f"{item.sample_id}-parse",
        module=module,
        software_versions={},
        parameters={"source": "parse"},
        input_file_checks=_build_input_checks(item),
        output_paths=[],
    ).model_dump(mode="json", exclude_none=False)


def _normalise_raw_files(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    raw_files: list[dict[str, Any]] = []
    for index, item in enumerate(items):
        if not isinstance(item, dict):
            continue
        path = str(item.get("path") or item.get("name") or item.get("filename") or f"raw_file_{index + 1}")
        raw_files.append(RawFile(path=path, **{k: v for k, v in item.items() if k != "path"}).model_dump(mode="json", exclude_none=False))
    return raw_files


def _build_comparison(samples: list[dict[str, Any]]) -> dict[str, Any]:
    rows: list[dict[str, Any]] = []

    for sample in samples:
        qc = sample.get("qc", {})
        assembly = sample.get("assembly", {})
        binning = sample.get("binning", {})
        taxonomy = sample.get("taxonomy", {})
        rows.append(
            ComparisonRow(
                sample_id=str(sample.get("sample_id")),
                sample_name=sample.get("sample_name"),
                group=sample.get("group"),
                batch=sample.get("batch"),
                q30_rate=qc.get("q30_rate"),
                gc_content=qc.get("gc_content"),
                classified_rate=taxonomy.get("classified_rate"),
                high_quality_bins=binning.get("high_quality_bins"),
                medium_quality_bins=binning.get("medium_quality_bins"),
                n50=assembly.get("n50"),
                total_length=assembly.get("total_length"),
            ).model_dump(mode="json", exclude_none=False)
        )

    def _pick_best(metric: str, prefer_high: bool = True) -> str | None:
        candidates = [row for row in rows if row.get(metric) is not None]
        if not candidates:
            return None
        ranked = sorted(
            candidates,
            key=lambda row: float(row[metric]),
            reverse=prefer_high,
        )
        return str(ranked[0]["sample_id"])

    return Comparison(
        rows=rows,
        metrics=[
            "q30_rate",
            "gc_content",
            "classified_rate",
            "high_quality_bins",
            "medium_quality_bins",
            "n50",
            "total_length",
        ],
        best_q30_sample_id=_pick_best("q30_rate"),
        best_classified_sample_id=_pick_best("classified_rate"),
        highest_hq_bins_sample_id=_pick_best("high_quality_bins"),
        largest_assembly_sample_id=_pick_best("total_length"),
    ).model_dump(mode="json", exclude_none=False)


def _build_summary(samples: list[dict[str, Any]]) -> dict[str, Any]:
    comparison = _build_comparison(samples)
    rows = comparison["rows"]
    return {
        "sample_count": len(samples),
        "alert_count": 0,
        "severe_alert_count": 0,
        "avg_q30_rate": _mean([row.get("q30_rate") for row in rows]),
        "avg_classified_rate": _mean([row.get("classified_rate") for row in rows]),
        "avg_high_quality_bins": _mean([row.get("high_quality_bins") for row in rows]),
        "best_q30_sample_id": comparison["best_q30_sample_id"],
        "best_classified_sample_id": comparison["best_classified_sample_id"],
        "highest_hq_bins_sample_id": comparison["highest_hq_bins_sample_id"],
        "largest_assembly_sample_id": comparison["largest_assembly_sample_id"],
    }


def _build_sample(item: SampleInput) -> dict[str, Any]:
    qc = parse_fastp(item.fastp) if item.fastp else None
    assembly = parse_quast_report(item.quast_report) if item.quast_report else None
    metabat = parse_metabat2_tsv(item.metabat2_tsv) if item.metabat2_tsv else None
    checkm = parse_checkm_tsv(item.checkm_tsv) if item.checkm_tsv else None
    taxonomy = parse_kraken2_report(item.kraken2_report) if item.kraken2_report else None

    return {
        "sample_id": item.sample_id,
        "sample_name": item.sample_name,
        "group": item.group,
        "source": item.source,
        "batch": item.batch,
        "treatment": item.treatment,
        "timepoint": item.timepoint,
        "raw_files": _normalise_raw_files(item.raw_files),
        "analysis_runs": item.analysis_runs or [_build_analysis_run(item)],
        "qc": _merge_sections(_empty_qc(), qc),
        "assembly": _merge_sections(_empty_assembly(), assembly),
        "binning": _merge_sections(_empty_binning(), metabat, checkm),
        "taxonomy": _merge_sections(_empty_taxonomy(), taxonomy),
        "function": _merge_sections(_empty_function(), item.function),
        "alerts": [],
    }


def _build_experimental_design(
    samples: list[dict[str, Any]],
    explicit: dict[str, Any] | None = None,
) -> dict[str, Any]:
    explicit = explicit or {}
    if explicit:
        return ExperimentalDesign.model_validate(explicit).model_dump(mode="json", exclude_none=False)

    group_map: dict[str, dict[str, Any]] = {}
    treatments: set[str] = set()
    timepoints: set[str] = set()
    batches: set[str] = set()

    for sample in samples:
        group_id = str(sample.get("group") or "ungrouped")
        group = group_map.setdefault(
            group_id,
            {
                "group_id": group_id,
                "group_name": group_id,
                "treatment": sample.get("treatment"),
                "timepoint": sample.get("timepoint"),
                "batch": sample.get("batch"),
                "sample_ids": [],
            },
        )
        group["sample_ids"].append(sample["sample_id"])
        if sample.get("treatment"):
            treatments.add(str(sample["treatment"]))
        if sample.get("timepoint"):
            timepoints.add(str(sample["timepoint"]))
        if sample.get("batch"):
            batches.add(str(sample["batch"]))

    return ExperimentalDesign(
        groups=list(group_map.values()),
        treatments=sorted(treatments),
        timepoints=sorted(timepoints),
        batches=sorted(batches),
    ).model_dump(mode="json", exclude_none=False)


def _build_project(req: ParseRequest, parsed_samples: list[dict[str, Any]]) -> dict[str, Any]:
    project_input = req.project
    project_id = project_input.project_id if project_input else req.project_id
    project_name = project_input.project_name if project_input else req.project_name
    client = project_input.client if project_input else req.client
    subject = project_input.subject if project_input else req.subject
    created_at = project_input.created_at if project_input else None
    experimental_design = (
        project_input.experimental_design if project_input else req.experimental_design
    )
    sequencing = project_input.sequencing if project_input else req.sequencing

    payload: dict[str, Any] = {
        "project_id": project_id,
        "project_name": project_name,
        "client": client,
        "subject": subject,
        "experimental_design": _build_experimental_design(parsed_samples, experimental_design),
        "sequencing": SequencingInfo.model_validate(sequencing or {}).model_dump(mode="json", exclude_none=False),
    }
    if created_at:
        payload["created_at"] = created_at
    return Project.model_validate(payload).model_dump(mode="json", exclude_none=False)


def _normalise_custom_charts(custom_charts: list[dict[str, Any]] | None) -> list[dict[str, Any]]:
    charts: list[dict[str, Any]] = []
    for index, item in enumerate(custom_charts or []):
        if not isinstance(item, dict):
            continue
        chart_id = str(item.get("id") or f"custom-chart-{index + 1}")
        chart_type = str(item.get("type") or item.get("kind") or "asset")
        payload = {**item, "id": chart_id, "type": chart_type}
        charts.append(CustomChart.model_validate(payload).model_dump(mode="json", exclude_none=False))
    return charts


def _build_payload(
    req: ParseRequest,
    parsed_samples: list[dict[str, Any]],
    ordination: dict[str, Any] | None = None,
    custom_charts: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    comparison = _build_comparison(parsed_samples)
    project = _build_project(req, parsed_samples)
    report = ProjectReport(
        schema_version=SCHEMA_VERSION,
        project_id=project["project_id"],
        generated_at=datetime.now(),
        project=project,
        samples=parsed_samples,
        summary=_build_summary(parsed_samples),
        comparison=comparison,
        ordination=Ordination.model_validate(ordination or {}).model_dump(mode="json", exclude_none=False),
        custom_charts=_normalise_custom_charts(custom_charts),
        analysis_runs=[run for sample in parsed_samples for run in sample.get("analysis_runs", [])],
        evidence=[],
    )
    return dump_report(report)


def _decode_upload_text(upload: UploadFile, raw_bytes: bytes) -> str:
    try:
        return raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            return raw_bytes.decode("gb18030")
        except UnicodeDecodeError as exc:
            raise HTTPException(status_code=400, detail=f"无法读取文件编码：{upload.filename}") from exc


def _strip_suffixes(filename: str, suffixes: list[str]) -> str:
    lowered = filename.lower()
    for suffix in suffixes:
        if lowered.endswith(suffix):
            return filename[: -len(suffix)]
    stem = filename.rsplit(".", 1)[0]
    return stem


def _infer_upload_mapping(filename: str) -> tuple[str, str] | None:
    lowered = filename.lower()
    mapping: list[tuple[str, str]] = [
        ("fastp", "_fastp.json"),
        ("fastp", ".fastp.json"),
        ("fastp", "-fastp.json"),
        ("metabat2_tsv", "_metabat2.tsv"),
        ("metabat2_tsv", ".metabat2.tsv"),
        ("metabat2_tsv", "-metabat2.tsv"),
        ("kraken2_report", "_kraken2.report"),
        ("kraken2_report", ".kraken2.report"),
        ("kraken2_report", "-kraken2.report"),
        ("kraken2_report", "_kraken2.txt"),
        ("kraken2_report", ".kraken2.txt"),
        ("quast_report", "_quast.tsv"),
        ("quast_report", ".quast.tsv"),
        ("quast_report", "_quast.txt"),
        ("quast_report", ".quast.txt"),
        ("checkm_tsv", "_checkm.tsv"),
        ("checkm_tsv", ".checkm.tsv"),
        ("checkm_tsv", "-checkm.tsv"),
    ]

    for field, suffix in mapping:
        if lowered.endswith(suffix):
            return _strip_suffixes(filename, [suffix]), field

    if lowered.endswith(".json") and "fastp" in lowered:
        return _strip_suffixes(filename, [".json"]), "fastp"
    if "kraken" in lowered:
        return _strip_suffixes(filename, [".report", ".txt", ".tsv"]), "kraken2_report"
    if "metabat" in lowered:
        return _strip_suffixes(filename, [".tsv", ".txt"]), "metabat2_tsv"
    if "checkm" in lowered:
        return _strip_suffixes(filename, [".tsv", ".txt"]), "checkm_tsv"
    if "quast" in lowered:
        return _strip_suffixes(filename, [".tsv", ".txt"]), "quast_report"
    return None


def _build_upload_samples(grouped: dict[str, dict[str, Any]]) -> list[SampleInput]:
    samples: list[SampleInput] = []
    for sample_id, values in grouped.items():
        payload = {"sample_id": sample_id}
        payload.update(values)
        samples.append(SampleInput(**payload))
    return samples


def _is_upload_file(value: Any) -> bool:
    return isinstance(value, (UploadFile, StarletteUploadFile))


@router.post("/parse")
def parse_payload(req: ParseRequest):
    if req.samples:
        parsed_samples = [_build_sample(sample) for sample in req.samples]
    else:
        parsed_samples = [
            _build_sample(
                SampleInput(
                    sample_id=req.sample_id,
                    sample_name=req.sample_name,
                    group=req.group,
                    source=req.source,
                    batch=req.batch,
                    treatment=req.treatment,
                    timepoint=req.timepoint,
                    raw_files=req.raw_files,
                    analysis_runs=req.analysis_runs,
                    fastp=req.fastp,
                    metabat2_tsv=req.metabat2_tsv,
                    kraken2_report=req.kraken2_report,
                    quast_report=req.quast_report,
                    checkm_tsv=req.checkm_tsv,
                    function=req.function,
                )
            )
        ]

    return _build_payload(req, parsed_samples, req.ordination, req.custom_charts)


@router.get("/schema/report")
def get_report_schema():
    return {
        "schema_version": SCHEMA_VERSION,
        "schema": report_json_schema(),
    }


@router.post("/parse/upload")
async def parse_uploaded_files(request: Request):
    try:
        form = await request.form()
    except Exception as exc:
        detail = "上传表单无法解析，请确认已使用 multipart/form-data。"
        message = str(exc).lower()
        if "python-multipart" in message or "multipart" in message:
            detail = "上传解析依赖缺失：请安装 python-multipart 后重试。"
        raise HTTPException(status_code=400, detail=detail) from exc

    project_id = str(form.get("project_id") or "proj_001")
    files = [value for _, value in form.multi_items() if _is_upload_file(value)]
    grouped: dict[str, dict[str, Any]] = {}

    for upload in files:
        if not upload.filename:
            continue
        mapped = _infer_upload_mapping(upload.filename)
        if mapped is None:
            continue

        sample_id, field_name = mapped
        raw_bytes = await upload.read()
        text = _decode_upload_text(upload, raw_bytes)
        payload = grouped.setdefault(sample_id, {})

        if field_name == "fastp":
            try:
                payload[field_name] = json.loads(text)
            except json.JSONDecodeError as exc:
                raise HTTPException(status_code=400, detail=f"fastp JSON 无法解析：{upload.filename}") from exc
        else:
            payload[field_name] = text

    if not grouped:
        raise HTTPException(status_code=400, detail="未识别到可解析的输入文件。")

    sample_inputs = _build_upload_samples(grouped)
    parsed_samples = [_build_sample(sample) for sample in sample_inputs]
    return _build_payload(ParseRequest(project_id=project_id), parsed_samples)
