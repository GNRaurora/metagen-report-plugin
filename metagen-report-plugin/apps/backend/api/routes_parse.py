from __future__ import annotations

import json
from datetime import datetime
from typing import Any

from fastapi import APIRouter, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field
from starlette.datastructures import UploadFile as StarletteUploadFile

from apps.backend.core.parser_checkm import parse_checkm_tsv
from apps.backend.core.parser_fastp import parse_fastp
from apps.backend.core.parser_kraken2 import parse_kraken2_report
from apps.backend.core.parser_metabat2 import parse_metabat2_tsv
from apps.backend.core.parser_quast import parse_quast_report

router = APIRouter()


class SampleInput(BaseModel):
    sample_id: str
    fastp: dict[str, Any] = Field(default_factory=dict)
    metabat2_tsv: str = ""
    kraken2_report: str = ""
    quast_report: str = ""
    checkm_tsv: str = ""


class ParseRequest(BaseModel):
    project_id: str = "proj_001"
    sample_id: str = "S1"
    fastp: dict[str, Any] = Field(default_factory=dict)
    metabat2_tsv: str = ""
    kraken2_report: str = ""
    quast_report: str = ""
    checkm_tsv: str = ""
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


def _merge_sections(defaults: dict[str, Any], *sections: dict[str, Any] | None) -> dict[str, Any]:
    merged = defaults.copy()
    for section in sections:
        if not section:
            continue
        for key, value in section.items():
            if key not in merged:
                continue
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


def _build_comparison(samples: list[dict[str, Any]]) -> dict[str, Any]:
    rows: list[dict[str, Any]] = []

    for sample in samples:
        qc = sample.get("qc", {})
        assembly = sample.get("assembly", {})
        binning = sample.get("binning", {})
        taxonomy = sample.get("taxonomy", {})
        rows.append(
            {
                "sample_id": sample.get("sample_id"),
                "q30_rate": qc.get("q30_rate"),
                "gc_content": qc.get("gc_content"),
                "classified_rate": taxonomy.get("classified_rate"),
                "high_quality_bins": binning.get("high_quality_bins"),
                "medium_quality_bins": binning.get("medium_quality_bins"),
                "n50": assembly.get("n50"),
                "total_length": assembly.get("total_length"),
            }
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

    return {
        "rows": rows,
        "best_q30_sample_id": _pick_best("q30_rate"),
        "best_classified_sample_id": _pick_best("classified_rate"),
        "highest_hq_bins_sample_id": _pick_best("high_quality_bins"),
        "largest_assembly_sample_id": _pick_best("total_length"),
    }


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
        "qc": _merge_sections(_empty_qc(), qc),
        "assembly": _merge_sections(_empty_assembly(), assembly),
        "binning": _merge_sections(_empty_binning(), metabat, checkm),
        "taxonomy": _merge_sections(_empty_taxonomy(), taxonomy),
        "alerts": [],
    }


def _build_payload(
    project_id: str,
    parsed_samples: list[dict[str, Any]],
    ordination: dict[str, Any] | None = None,
    custom_charts: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    comparison = _build_comparison(parsed_samples)
    return {
        "project_id": project_id,
        "generated_at": datetime.now().isoformat(),
        "samples": parsed_samples,
        "summary": _build_summary(parsed_samples),
        "comparison": comparison,
        "ordination": ordination or {},
        "custom_charts": custom_charts or [],
    }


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
                    fastp=req.fastp,
                    metabat2_tsv=req.metabat2_tsv,
                    kraken2_report=req.kraken2_report,
                    quast_report=req.quast_report,
                    checkm_tsv=req.checkm_tsv,
                )
            )
        ]

    return _build_payload(req.project_id, parsed_samples, req.ordination, req.custom_charts)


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
    return _build_payload(project_id, parsed_samples)
