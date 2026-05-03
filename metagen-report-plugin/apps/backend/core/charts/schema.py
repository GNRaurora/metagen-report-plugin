from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class ChartCaption(BaseModel):
    model_config = ConfigDict(extra="allow")

    summary: str = ""
    interpretation: str = ""
    evidence: list[Any] = Field(default_factory=list)


class ChartProtocol(BaseModel):
    model_config = ConfigDict(extra="allow", populate_by_name=True)

    id: str
    type: str
    title: str = ""
    section: str = "overview"
    data_source: str = ""
    data: dict[str, Any] = Field(default_factory=dict)
    style: dict[str, Any] = Field(default_factory=dict)
    caption: ChartCaption = Field(default_factory=ChartCaption)
    include_in_report: bool = True


@dataclass
class ChartSpec:
    chart_id: str
    title: str
    description: str
    figure_html: str
    export_extension: str
    explanation: str = ""
    export_text: str | None = None
    export_bytes: bytes | None = None
    source_path: str | None = None
    section_key: str = "overview"
    section_title: str = "Core overview charts"
    section_description: str = "Built-in project-level comparison charts."
    report_stage_key: str = ""
    report_stage_title: str = ""
    chart_type: str = ""
    data_source: str = ""
    style: dict[str, Any] = field(default_factory=dict)
    caption: ChartCaption = field(default_factory=ChartCaption)
    evidence: list[Any] = field(default_factory=list)
    include_in_report: bool = True


def _clean_text(value: Any) -> str:
    return str(value).strip() if value is not None else ""


def normalize_chart_protocol(raw: dict[str, Any]) -> dict[str, Any]:
    """Normalize legacy custom chart payloads to the shared chart protocol."""
    chart_type = _clean_text(raw.get("type") or raw.get("kind") or "asset").lower()
    chart_id = _clean_text(raw.get("id") or raw.get("chart_id") or raw.get("title") or chart_type)
    title = _clean_text(raw.get("title") or chart_id)
    caption_raw = raw.get("caption") if isinstance(raw.get("caption"), dict) else {}
    evidence = caption_raw.get("evidence") if isinstance(caption_raw.get("evidence"), list) else []
    caption = ChartCaption(
        summary=_clean_text(caption_raw.get("summary") or raw.get("description") or ""),
        interpretation=_clean_text(caption_raw.get("interpretation") or raw.get("explanation") or ""),
        evidence=evidence,
    )
    section = _clean_text(raw.get("section") or raw.get("section_key") or raw.get("report_stage") or "overview")
    normalized = dict(raw)
    normalized.update(
        {
            "id": chart_id,
            "chart_id": chart_id,
            "type": chart_type,
            "title": title,
            "section": section,
            "section_key": _clean_text(raw.get("section_key") or section),
            "data_source": _clean_text(raw.get("data_source") or raw.get("source_metric") or ""),
            "data": raw.get("data") if isinstance(raw.get("data"), dict) else {},
            "style": raw.get("style") if isinstance(raw.get("style"), dict) else {},
            "caption": caption.model_dump(mode="json"),
            "include_in_report": bool(raw.get("include_in_report", True)),
        }
    )
    if not normalized.get("description") and caption.summary:
        normalized["description"] = caption.summary
    return normalized
