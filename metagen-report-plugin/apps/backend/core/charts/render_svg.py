from __future__ import annotations

from collections.abc import Callable
from typing import Any

from .schema import ChartSpec

Renderer = Callable[[str, str, str, dict[str, Any]], ChartSpec]


class ChartRendererRegistry:
    def __init__(self) -> None:
        self._renderers: dict[str, Renderer] = {}

    def register(self, chart_type: str, renderer: Renderer) -> None:
        self._renderers[chart_type] = renderer

    def render(self, chart_type: str, chart_id: str, title: str, description: str, data: dict[str, Any]) -> ChartSpec | None:
        renderer = self._renderers.get(chart_type)
        if renderer is None:
            return None
        return renderer(chart_id, title, description, data)


registry = ChartRendererRegistry()
