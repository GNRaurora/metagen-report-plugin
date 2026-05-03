from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from apps.backend.core.report_builder import build_chart_specs, detect_pdf_engines, export_chart, export_report

router = APIRouter()


class ExportRequest(BaseModel):
    report: Dict[str, Any]
    fmt: Literal["md", "html", "pdf"] = "md"
    chart_type: Literal["bar", "line", "radar", "cca_rda"] = "bar"
    report_scope: Literal["project", "fastp", "metabat2", "kraken2", "quast", "checkm"] = "project"
    report_style: Literal["standard", "presentation", "audit"] = "standard"
    report_options: Dict[str, Any] = Field(default_factory=dict)
    report_content_overrides: Dict[str, Any] = Field(default_factory=dict)


class ExportChartRequest(BaseModel):
    report: Dict[str, Any]
    chart_id: str
    chart_type: Literal["bar", "line", "radar", "cca_rda"] = "bar"
    report_scope: Literal["project", "fastp", "metabat2", "kraken2", "quast", "checkm"] = "project"


class ChartSpecsRequest(BaseModel):
    report: Dict[str, Any]
    chart_type: Literal["bar", "line", "radar", "cca_rda"] = "bar"
    report_scope: Literal["project", "fastp", "metabat2", "kraken2", "quast", "checkm"] = "project"


@router.get("/report/engines")
def engines():
    detected = detect_pdf_engines()
    preferred = (
        "weasyprint"
        if detected["weasyprint"]["available"]
        else ("wkhtmltopdf" if detected["wkhtmltopdf"]["available"] else None)
    )
    return {
        "ok": True,
        "pdf": {
            "preferred": preferred,
            "engines": detected,
        },
    }


@router.post("/report/export")
def export(req: ExportRequest):
    root = Path(__file__).resolve().parents[3]
    template = root / "apps" / "backend" / "templates" / "report_template.md.j2"
    output_dir = root / "output" / "reports"

    path = export_report(
        req.report,
        str(template),
        str(output_dir),
        req.fmt,
        chart_type=req.chart_type,
        report_scope=req.report_scope,
        report_style=req.report_style,
        report_options=req.report_options,
        report_content_overrides=req.report_content_overrides,
    )
    return {
        "ok": True,
        "path": path,
        "format": req.fmt,
        "chart_type": req.chart_type,
        "report_scope": req.report_scope,
        "report_style": req.report_style,
        "report_options": req.report_options,
        "report_content_overrides": req.report_content_overrides,
    }


@router.post("/report/chart/export")
def export_single_chart(req: ExportChartRequest):
    root = Path(__file__).resolve().parents[3]
    output_dir = root / "output" / "charts"

    try:
        path = export_chart(
            req.report,
            str(output_dir),
            chart_id=req.chart_id,
            chart_type=req.chart_type,
            report_scope=req.report_scope,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    return {
        "ok": True,
        "path": path,
        "chart_id": req.chart_id,
        "chart_type": req.chart_type,
        "report_scope": req.report_scope,
    }


@router.post("/report/charts/specs")
def chart_specs(req: ChartSpecsRequest):
    specs = build_chart_specs(req.report, chart_type=req.chart_type, report_scope=req.report_scope)
    return {
        "ok": True,
        "chart_type": req.chart_type,
        "report_scope": req.report_scope,
        "charts": [
            {
                "id": spec.chart_id,
                "title": spec.title,
                "description": spec.description,
                "explanation": spec.explanation,
                "type": spec.chart_type,
                "section": spec.section_key,
                "section_title": spec.section_title,
                "report_stage": spec.report_stage_key,
                "report_stage_title": spec.report_stage_title,
                "data_source": spec.data_source,
                "include_in_report": spec.include_in_report,
                "caption": spec.caption.model_dump(mode="json"),
                "evidence": spec.evidence,
                "export_extension": spec.export_extension,
                "has_export_text": bool(spec.export_text),
                "has_export_bytes": bool(spec.export_bytes),
                "source_path": spec.source_path,
            }
            for spec in specs
        ],
    }
