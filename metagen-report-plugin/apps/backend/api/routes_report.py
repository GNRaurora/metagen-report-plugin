from __future__ import annotations
from pathlib import Path
from typing import Any, Dict, Literal
from fastapi import APIRouter
from pydantic import BaseModel
from apps.backend.core.report_builder import export_report

router = APIRouter()


class ExportRequest(BaseModel):
    report: Dict[str, Any]
    fmt: Literal["md", "html", "pdf"] = "md"


@router.post("/report/export")
def export(req: ExportRequest):
    root = Path(__file__).resolve().parents[3]
    template = root / "apps" / "backend" / "templates" / "report_template.md.j2"
    output_dir = root / "output" / "reports"

    path = export_report(req.report, str(template), str(output_dir), req.fmt)
    return {"ok": True, "path": path, "format": req.fmt}
