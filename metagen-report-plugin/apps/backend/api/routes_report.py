from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from apps.backend.core.report_builder import detect_pdf_engines, export_chart, export_report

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
