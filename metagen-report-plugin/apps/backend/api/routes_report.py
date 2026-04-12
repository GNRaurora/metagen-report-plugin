from __future__ import annotations
from pathlib import Path
from typing import Any, Dict, Literal
from fastapi import APIRouter
from pydantic import BaseModel
from apps.backend.core.report_builder import export_report, detect_pdf_engines

router = APIRouter()


class ExportRequest(BaseModel):
    report: Dict[str, Any]
    fmt: Literal["md", "html", "pdf"] = "md"


@router.get("/report/engines")
def engines():
    detected = detect_pdf_engines()
    preferred = "weasyprint" if detected["weasyprint"]["available"] else ("wkhtmltopdf" if detected["wkhtmltopdf"]["available"] else None)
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

    path = export_report(req.report, str(template), str(output_dir), req.fmt)
    return {"ok": True, "path": path, "format": req.fmt}
