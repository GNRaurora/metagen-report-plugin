from __future__ import annotations

from typing import Any

from .schema import ChartCaption, ChartSpec


def caption_from_payload(payload: dict[str, Any], fallback_summary: str = "") -> ChartCaption:
    raw = payload.get("caption") if isinstance(payload.get("caption"), dict) else {}
    return ChartCaption(
        summary=str(raw.get("summary") or payload.get("description") or fallback_summary or "").strip(),
        interpretation=str(raw.get("interpretation") or payload.get("explanation") or "").strip(),
        evidence=raw.get("evidence") if isinstance(raw.get("evidence"), list) else [],
    )


def merge_caption_explanation(chart: ChartSpec, fallback: str) -> str:
    parts = [chart.caption.summary.strip(), chart.caption.interpretation.strip(), fallback.strip()]
    seen: set[str] = set()
    merged: list[str] = []
    for part in parts:
        if not part or part in seen:
            continue
        seen.add(part)
        merged.append(part)
    return " ".join(merged)
