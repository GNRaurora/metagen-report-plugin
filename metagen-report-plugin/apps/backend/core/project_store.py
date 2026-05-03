from __future__ import annotations

import json
import re
import shutil
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import uuid4


def utc_now_iso() -> str:
    return datetime.now(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def slugify_id(value: str) -> str:
    slug = re.sub(r"[^A-Za-z0-9_.-]+", "-", value.strip()).strip(".-")
    return slug or f"proj-{uuid4().hex[:8]}"


class ProjectStore:
    def __init__(self, root: Path) -> None:
        self.root = root
        self.projects_dir = root / "output" / "projects"
        self.index_path = self.projects_dir / "index.json"
        self.projects_dir.mkdir(parents=True, exist_ok=True)

    def _read_index(self) -> dict[str, Any]:
        if not self.index_path.exists():
            return {"projects": []}
        return json.loads(self.index_path.read_text(encoding="utf-8"))

    def _write_index(self, data: dict[str, Any]) -> None:
        self.projects_dir.mkdir(parents=True, exist_ok=True)
        self.index_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

    def _project_dir(self, project_id: str) -> Path:
        return self.projects_dir / slugify_id(project_id)

    def _project_path(self, project_id: str) -> Path:
        return self._project_dir(project_id) / "project.json"

    def _load_project(self, project_id: str) -> dict[str, Any] | None:
        path = self._project_path(project_id)
        if not path.exists():
            return None
        return json.loads(path.read_text(encoding="utf-8"))

    def _save_project(self, project: dict[str, Any]) -> dict[str, Any]:
        project_id = project["id"]
        project_dir = self._project_dir(project_id)
        project_dir.mkdir(parents=True, exist_ok=True)
        project["updated_at"] = utc_now_iso()
        self._project_path(project_id).write_text(
            json.dumps(project, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

        index = self._read_index()
        summaries = [item for item in index.get("projects", []) if item.get("id") != project_id]
        summaries.append(self._project_summary(project))
        summaries.sort(key=lambda item: item.get("updated_at", ""), reverse=True)
        index["projects"] = summaries
        self._write_index(index)
        return project

    def _project_summary(self, project: dict[str, Any]) -> dict[str, Any]:
        latest_export = project.get("exports", [])[-1] if project.get("exports") else None
        latest_report = project.get("latest_report") or {}
        return {
            "id": project["id"],
            "name": project.get("name") or project["id"],
            "created_at": project.get("created_at"),
            "updated_at": project.get("updated_at"),
            "sample_count": (latest_report.get("summary") or {}).get("sample_count"),
            "export_count": len(project.get("exports", [])),
            "latest_exported_at": latest_export.get("exported_at") if latest_export else None,
            "latest_export_format": latest_export.get("format") if latest_export else None,
        }

    def create_project(self, project_id: str | None = None, name: str | None = None) -> dict[str, Any]:
        base_id = slugify_id(project_id or name or f"proj-{uuid4().hex[:8]}")
        candidate = base_id
        suffix = 2
        while self._project_path(candidate).exists():
            candidate = f"{base_id}-{suffix}"
            suffix += 1

        now = utc_now_iso()
        project = {
            "id": candidate,
            "name": name or candidate,
            "created_at": now,
            "updated_at": now,
            "files": [],
            "exports": [],
            "latest_report": None,
        }
        return self._save_project(project)

    def list_projects(self) -> list[dict[str, Any]]:
        return self._read_index().get("projects", [])

    def get_project(self, project_id: str) -> dict[str, Any] | None:
        return self._load_project(project_id)

    def ensure_project(self, project_id: str, name: str | None = None) -> dict[str, Any]:
        existing = self._load_project(project_id)
        if existing:
            return existing
        return self.create_project(project_id=project_id, name=name)

    def add_files(
        self,
        project_id: str,
        file_records: list[dict[str, Any]],
        latest_report: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        project = self.ensure_project(project_id)
        project["files"] = [*project.get("files", []), *file_records]
        if latest_report is not None:
            project["latest_report"] = latest_report
        return self._save_project(project)

    def record_export(
        self,
        project_id: str,
        report: dict[str, Any],
        export_path: str,
        fmt: str,
        settings: dict[str, Any],
    ) -> dict[str, Any]:
        project = self.ensure_project(project_id)
        version_number = len(project.get("exports", [])) + 1
        record = {
            "id": f"v{version_number:03d}",
            "version": version_number,
            "format": fmt,
            "path": export_path,
            "exported_at": utc_now_iso(),
            "settings": settings,
            "report_summary": report.get("summary", {}),
            "sample_ids": [sample.get("sample_id") for sample in report.get("samples", [])],
            "report_generated_at": report.get("generated_at"),
        }
        project["latest_report"] = report
        project["exports"] = [*project.get("exports", []), record]
        self._save_project(project)
        return record

    def save_upload_file(self, project_id: str, filename: str, content: bytes) -> str:
        uploads_dir = self._project_dir(project_id) / "files"
        uploads_dir.mkdir(parents=True, exist_ok=True)
        safe_name = slugify_id(filename)
        target = uploads_dir / safe_name
        if target.exists():
            target = uploads_dir / f"{target.stem}-{uuid4().hex[:6]}{target.suffix}"
        target.write_bytes(content)
        return str(target)

    def compare_exports(self, project_id: str, base_id: str, target_id: str) -> dict[str, Any] | None:
        project = self._load_project(project_id)
        if not project:
            return None
        exports = {item.get("id"): item for item in project.get("exports", [])}
        base = exports.get(base_id)
        target = exports.get(target_id)
        if not base or not target:
            return None

        base_summary = base.get("report_summary") or {}
        target_summary = target.get("report_summary") or {}
        metric_keys = sorted(set(base_summary) | set(target_summary))
        changes: dict[str, Any] = {}
        for key in metric_keys:
            old = base_summary.get(key)
            new = target_summary.get(key)
            if old == new:
                continue
            delta = None
            if isinstance(old, (int, float)) and isinstance(new, (int, float)):
                delta = new - old
            changes[key] = {"base": old, "target": new, "delta": delta}

        base_sample_ids = {item for item in (base.get("sample_ids") or []) if item}
        target_sample_ids = {item for item in (target.get("sample_ids") or []) if item}

        return {
            "project_id": project_id,
            "base": base,
            "target": target,
            "summary_changes": changes,
            "sample_ids_added": sorted(target_sample_ids - base_sample_ids),
            "sample_ids_removed": sorted(base_sample_ids - target_sample_ids),
        }

    def delete_all_for_tests(self) -> None:
        if self.projects_dir.exists():
            shutil.rmtree(self.projects_dir)
