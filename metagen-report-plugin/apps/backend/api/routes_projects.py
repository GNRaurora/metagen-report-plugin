from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from apps.backend.api.routes_parse import (
    ParseRequest,
    _build_payload,
    _build_sample,
    _build_upload_samples,
    _decode_upload_text,
    _infer_upload_mapping,
    _is_upload_file,
)
from apps.backend.core.project_store import ProjectStore, utc_now_iso
from apps.backend.core.report_builder import export_report

router = APIRouter()


def _root() -> Path:
    return Path(__file__).resolve().parents[3]


def _store() -> ProjectStore:
    return ProjectStore(_root())


class ProjectCreateRequest(BaseModel):
    id: str | None = None
    name: str | None = None


class ProjectReportRequest(BaseModel):
    report: dict[str, Any] | None = None
    fmt: Literal["md", "html", "pdf"] = "md"
    chart_type: Literal["bar", "line", "radar", "cca_rda"] = "bar"
    report_scope: Literal["project", "fastp", "metabat2", "kraken2", "quast", "checkm"] = "project"
    report_style: Literal["standard", "presentation", "audit"] = "standard"
    report_options: dict[str, Any] = Field(default_factory=dict)
    report_content_overrides: dict[str, Any] = Field(default_factory=dict)


@router.post("/projects")
def create_project(req: ProjectCreateRequest):
    project = _store().create_project(project_id=req.id, name=req.name)
    return {"ok": True, "project": project}


@router.get("/projects")
def list_projects():
    return {"ok": True, "projects": _store().list_projects()}


@router.get("/projects/{project_id}")
def get_project(project_id: str):
    project = _store().get_project(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return {"ok": True, "project": project}


@router.post("/projects/{project_id}/files")
async def upload_project_files(project_id: str, request: Request):
    try:
        form = await request.form()
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Upload form could not be parsed.") from exc

    files = [value for _, value in form.multi_items() if _is_upload_file(value)]
    if not files:
        raise HTTPException(status_code=400, detail="No files were uploaded.")

    store = _store()
    grouped: dict[str, dict[str, Any]] = {}
    records: list[dict[str, Any]] = []

    for upload in files:
        filename = upload.filename or "uploaded-file"
        raw_bytes = await upload.read()
        saved_path = store.save_upload_file(project_id, filename, raw_bytes)
        mapped = _infer_upload_mapping(filename)
        record = {
            "filename": filename,
            "path": saved_path,
            "uploaded_at": utc_now_iso(),
            "status": "skipped",
            "sample_id": None,
            "field": None,
            "error": None,
        }

        if mapped is None:
            record["error"] = "File name did not match a supported metagenomics parser."
            records.append(record)
            continue

        sample_id, field_name = mapped
        record["sample_id"] = sample_id
        record["field"] = field_name
        try:
            text = _decode_upload_text(upload, raw_bytes)
            payload = grouped.setdefault(sample_id, {})
            if field_name == "fastp":
                payload[field_name] = json.loads(text)
            else:
                payload[field_name] = text
            record["status"] = "parsed"
        except Exception as exc:
            record["status"] = "error"
            record["error"] = str(exc)
        records.append(record)

    parsed_records = [item for item in records if item["status"] == "parsed"]
    latest_report = None
    if parsed_records:
        sample_inputs = _build_upload_samples(grouped)
        parsed_samples = [_build_sample(sample) for sample in sample_inputs]
        latest_report = _build_payload(ParseRequest(project_id=project_id), parsed_samples)

    project = store.add_files(project_id, records, latest_report=latest_report)
    return {
        "ok": True,
        "project": project,
        "report": latest_report,
        "files": records,
        "parsed_count": len(parsed_records),
        "error_count": len([item for item in records if item["status"] == "error"]),
        "skipped_count": len([item for item in records if item["status"] == "skipped"]),
    }


@router.post("/projects/{project_id}/report")
def export_project_report(project_id: str, req: ProjectReportRequest):
    store = _store()
    project = store.ensure_project(project_id)
    report = req.report or project.get("latest_report")
    if not report:
        raise HTTPException(status_code=400, detail="No report payload is available for this project.")

    report = {**report, "project_id": project_id}
    template = _root() / "apps" / "backend" / "templates" / "report_template.md.j2"
    output_dir = _root() / "output" / "reports"
    path = export_report(
        report,
        str(template),
        str(output_dir),
        req.fmt,
        chart_type=req.chart_type,
        report_scope=req.report_scope,
        report_style=req.report_style,
        report_options=req.report_options,
        report_content_overrides=req.report_content_overrides,
    )
    export_record = store.record_export(
        project_id,
        report,
        path,
        req.fmt,
        {
            "chart_type": req.chart_type,
            "report_scope": req.report_scope,
            "report_style": req.report_style,
            "report_options": req.report_options,
            "report_content_overrides": req.report_content_overrides,
        },
    )
    return {"ok": True, "path": path, "format": req.fmt, "export": export_record}


@router.get("/projects/{project_id}/exports")
def list_project_exports(project_id: str):
    project = _store().get_project(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return {"ok": True, "project_id": project_id, "exports": project.get("exports", [])}


@router.get("/projects/{project_id}/exports/compare")
def compare_project_exports(project_id: str, base: str, target: str):
    comparison = _store().compare_exports(project_id, base, target)
    if not comparison:
        raise HTTPException(status_code=404, detail="Project export version was not found.")
    return {"ok": True, "comparison": comparison}
