from __future__ import annotations

import base64
import copy
import html
import math
import mimetypes
import shutil
import subprocess
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any

from jinja2 import Environment
import markdown as markdown_lib
from markdown.extensions.toc import slugify_unicode

from apps.backend.core.charts.explain import caption_from_payload, merge_caption_explanation
from apps.backend.core.charts.presets import BUILT_IN_CHART_TYPES
from apps.backend.core.charts.schema import ChartCaption, ChartSpec, normalize_chart_protocol
from apps.backend.core.interpreter import chart_explanation, interpret_report

MISSING_VALUE = "未提供"

CHART_TYPE_LABELS = {
    "bar": "柱状图",
    "line": "折线图",
    "radar": "雷达图",
    "cca_rda": "CCA/RDA 排序图",
}
REPORT_SCOPE_LABELS = {
    "project": "综合项目报告",
    "fastp": "fastp 质控报告",
    "metabat2": "MetaBAT2 分箱报告",
    "kraken2": "Kraken2 分类报告",
    "quast": "QUAST 组装报告",
    "checkm": "CheckM 评估报告",
}

REPORT_SCOPE_DESCRIPTIONS = {
    "project": "综合展示质控、组装、分箱、分类及规则评估结果，并支持扩展分析图谱展示。",
    "fastp": "聚焦 fastp 质控结果，比较 Q20、Q30、GC、重复率等指标。",
    "metabat2": "聚焦 MetaBAT2 分箱结果，比较 Bin 数量与分箱质量表现。",
    "kraken2": "聚焦 Kraken2 分类结果，比较分类率与优势分类单元。",
    "quast": "聚焦 QUAST 组装评估结果，比较 N50、Contig 数与组装总长度。",
    "checkm": "聚焦 CheckM 质量评估结果，比较完整度、污染度与高质量 Bin。",
}

REPORT_STYLE_LABELS = {
    "standard": "标准报告",
    "presentation": "汇报摘要",
    "audit": "审阅明细",
}

REPORT_STYLE_DESCRIPTIONS = {
    "standard": "平衡展示概览、对比与样本细节，适合作为默认交付版本。",
    "presentation": "更适合汇报场景，突出重点图表与核心结论，样本明细会更精简。",
    "audit": "保留更多核查信息，适合复核、留档和问题追踪。",
}

DEFAULT_REPORT_OPTIONS = {
    "include_charts": True,
    "include_overview": True,
    "include_comparison": True,
    "include_sample_sections": True,
    "include_alerts": True,
    "include_ordination": True,
    "include_custom_charts": True,
    "built_in_chart_types": [],
    "selected_chart_ids": [],
}

REPORT_CONTENT_OVERRIDE_KEYS = {
    "report_title",
    "overview_section",
    "project_flow_section",
    "qc_host_intro",
    "taxonomy_annotation_intro",
    "taxonomy_visual_intro",
    "function_annotation_intro",
    "function_visual_intro",
    "software_versions_section",
}

ADVANCED_CHART_PALETTE = [
    "#0f766e",
    "#14b8a6",
    "#d97706",
    "#ec4899",
    "#4f46e5",
    "#8b5cf6",
    "#16a34a",
    "#ea580c",
    "#0891b2",
    "#64748b",
]

REPORT_STYLE = """
<style>
  :root {
    color-scheme: light;
    --report-ink: #223645;
    --report-muted: #556a79;
    --report-accent: #1597b7;
    --report-accent-dark: #0f7f9f;
    --report-accent-bright: #1c88ff;
    --report-surface: #ffffff;
    --report-border: rgba(145, 167, 184, 0.28);
    --report-shadow: 0 18px 42px rgba(15, 23, 42, 0.08);
  }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body {
    margin: 0;
    color: var(--report-ink);
    background: linear-gradient(180deg, #eceff2 0%, #f6f8fa 100%);
    font-family: "Segoe UI", "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif;
    line-height: 1.85;
  }
  .report-layout {
    display: grid;
    grid-template-columns: 286px minmax(0, 1fr);
    gap: 24px;
    max-width: 1500px;
    margin: 0 auto;
    padding: 20px 14px 72px;
  }
  .report-sidebar {
    position: sticky;
    top: 12px;
    align-self: start;
    z-index: 20;
    max-height: calc(100vh - 24px);
  }
  .report-sidebar-inner {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-height: 0;
    max-height: inherit;
    padding: 16px;
    border: 1px solid rgba(145, 167, 184, 0.26);
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.96);
    box-shadow: 0 14px 34px rgba(15, 23, 42, 0.08);
  }
  .report-sidebar-head {
    display: grid;
    gap: 4px;
    padding: 2px 2px 8px;
    border-bottom: 1px solid rgba(145, 167, 184, 0.18);
  }
  .report-sidebar-title {
    color: #173444;
    font-size: 18px;
    font-weight: 800;
    letter-spacing: 0.02em;
  }
  .report-sidebar-subtitle {
    color: var(--report-muted);
    font-size: 12px;
    line-height: 1.5;
  }
  .report-sidebar-toggle {
    display: grid;
    place-items: center;
    width: fit-content;
    min-height: 32px;
    margin: 0;
    padding: 6px 12px;
    border: 1px solid rgba(21, 151, 183, 0.18);
    border-radius: 6px;
    background: rgba(237, 248, 251, 0.9);
    color: var(--report-accent-dark);
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
    user-select: none;
  }
  .report-sidebar-state {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    opacity: 0;
    pointer-events: none;
  }
  .report-sidebar-toggle-show {
    display: none;
  }
  .report-nav {
    display: grid;
    gap: 8px;
    min-height: 0;
    max-height: calc(100vh - 184px);
    overflow-y: auto;
    overflow-x: hidden;
    padding: 2px 4px 2px 0;
    scrollbar-width: thin;
  }
  .report-nav-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 4px;
  }
  .report-nav-item {
    display: grid;
    gap: 4px;
  }
  .report-nav-link {
    position: relative;
    display: block;
    padding: 9px 10px 9px 30px;
    border: 1px solid transparent;
    border-radius: 8px;
    background: transparent;
    color: #365366;
    text-align: left;
    text-decoration: none;
    font-size: 14px;
    line-height: 1.45;
    transition: color 0.18s ease, background 0.18s ease, border-color 0.18s ease, transform 0.18s ease;
  }
  .report-nav-link::before {
    content: "";
    position: absolute;
    left: 12px;
    top: 50%;
    width: 7px;
    height: 7px;
    border-radius: 999px;
    background: rgba(21, 151, 183, 0.38);
    transform: translateY(-50%);
  }
  .report-nav-link:hover {
    color: #173444;
    background: rgba(237, 248, 251, 0.82);
    transform: translateX(2px);
  }
  .report-nav-link--level-3 {
    margin-left: 14px;
    padding-top: 7px;
    padding-bottom: 7px;
    color: #536c7c;
    font-size: 13px;
  }
  .report-nav-link--level-4 {
    margin-left: 30px;
    padding-top: 6px;
    padding-bottom: 6px;
    color: #6a7c88;
    font-size: 12px;
  }
  .report-nav-link--level-3::before {
    width: 6px;
    height: 6px;
    background: rgba(21, 151, 183, 0.28);
  }
  .report-nav-link--level-4::before {
    width: 5px;
    height: 5px;
    background: rgba(21, 151, 183, 0.2);
  }
  .report-nav-link.is-active {
    border-color: rgba(21, 151, 183, 0.2);
    background: linear-gradient(90deg, rgba(21, 151, 183, 0.16), rgba(237, 248, 251, 0.75));
    color: var(--report-accent-dark);
    font-weight: 800;
  }
  .report-nav-link.is-active::before {
    background: var(--report-accent);
    box-shadow: 0 0 0 4px rgba(21, 151, 183, 0.12);
  }
  .report-sidebar.is-collapsed .report-nav {
    display: none;
  }
  .report-sidebar-state:checked ~ .report-sidebar-inner .report-nav {
    display: none;
  }
  .report-sidebar-state:checked ~ .report-sidebar-inner .report-sidebar-toggle-hide {
    display: none;
  }
  .report-sidebar-state:checked ~ .report-sidebar-inner .report-sidebar-toggle-show {
    display: inline;
  }
  .report-shell {
    min-width: 0;
    padding-right: 8px;
  }
  .report-paper {
    max-width: 1180px;
    margin: 0 auto;
    padding: 34px 48px 72px;
    border: 1px solid var(--report-border);
    border-radius: 2px;
    background: rgba(255, 255, 255, 0.99);
    box-shadow: var(--report-shadow);
  }
  h1, h2, h3, h4 {
    color: #1f3442;
    line-height: 1.28;
    font-weight: 700;
  }
  h1 {
    margin: 0 0 22px;
    font-size: 35px;
    text-align: center;
    letter-spacing: 0.01em;
  }
  h2 {
    margin-top: 34px;
    margin-bottom: 12px;
    font-size: 31px;
  }
  h3 {
    margin-top: 22px;
    margin-bottom: 8px;
    font-size: 24px;
  }
  h4 {
    margin-top: 18px;
    margin-bottom: 6px;
    font-size: 19px;
    color: #2b5365;
  }
  h5, h6 {
    margin-top: 12px;
    margin-bottom: 6px;
    font-size: 15px;
    color: #54707f;
  }
  p, li, td, th {
    font-size: 15px;
  }
  p {
    margin: 0 0 12px;
    text-align: justify;
  }
  hr {
    border: none;
    border-top: 1px dashed rgba(143, 165, 182, 0.8);
    margin: 26px 0;
  }
  img {
    max-width: 100%;
  }
  code, pre {
    font-family: "Cascadia Code", Consolas, monospace;
  }
  pre {
    padding: 14px 16px;
    overflow: auto;
    border-radius: 4px;
    background: #f4f7f9;
    border: 1px solid rgba(148, 163, 184, 0.22);
  }
  ul, ol {
    margin: 10px 0 14px;
    padding-left: 24px;
  }
  li + li { margin-top: 6px; }
  blockquote {
    margin: 18px 0 0;
    padding: 12px 16px;
    border-left: 4px solid var(--report-accent);
    background: rgba(237, 248, 251, 0.92);
    color: #184c5f;
  }
  .report-chart-stack {
    display: grid;
    gap: 20px;
    margin: 22px 0 28px;
  }
  .report-chart-section {
    margin-bottom: 30px;
    padding: 18px 20px;
    border: 1px dashed rgba(21, 151, 183, 0.26);
    border-radius: 18px;
    background: rgba(249, 252, 253, 0.9);
  }
  .report-chart-section-head {
    margin-bottom: 14px;
  }
  .report-chart-section-head h3 {
    margin: 0 0 5px;
    color: var(--report-accent-dark);
    font-size: 20px;
  }
  .report-chart-section-head h4 {
    margin: 0 0 5px;
    color: var(--report-accent-dark);
    font-size: 18px;
  }
  .report-chart-section-desc {
    margin: 0;
    color: var(--report-muted);
    line-height: 1.65;
  }
  .report-chart {
    padding: 16px 18px 14px;
    border: 1px solid rgba(15, 23, 42, 0.07);
    border-radius: 6px;
    background: #ffffff;
  }
  .report-chart-body {
    overflow: auto hidden;
    background: #ffffff;
    padding: 0;
  }
  .report-chart svg,
  .report-chart img {
    display: block;
    width: 100%;
    height: auto;
  }
  .report-chart figcaption {
    display: grid;
    gap: 4px;
    margin-top: 10px;
    color: var(--report-muted);
    font-size: 13px;
    text-align: center;
  }
  .report-chart-stage {
    display: inline-flex;
    justify-content: center;
    align-items: center;
    margin: 2px auto 0;
    padding: 4px 10px;
    border-radius: 999px;
    background: rgba(21, 151, 183, 0.1);
    color: var(--report-accent-dark);
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.01em;
  }
  .report-chart-explanation {
    margin-top: 4px;
    color: #334155;
    line-height: 1.75;
  }
  .report-chart-axis {
    stroke: rgba(15, 23, 42, 0.28);
    stroke-width: 2;
  }
  .report-chart-grid {
    stroke: rgba(15, 23, 42, 0.12);
    stroke-width: 1;
    stroke-dasharray: 4 5;
  }
  .report-chart-axis-label {
    fill: #0f172a;
    font-size: 14px;
    font-weight: 700;
  }
  .report-chart-label {
    fill: #475569;
    font-size: 12px;
    font-weight: 600;
  }
  .report-chart-value {
    fill: #0f172a;
    font-size: 12px;
    font-weight: 700;
  }
  .report-chart-radar-grid {
    fill: rgba(15, 118, 110, 0.03);
    stroke: rgba(15, 23, 42, 0.12);
    stroke-width: 1;
  }
  .report-chart-radar-shape {
    fill-opacity: 0.16;
    stroke-width: 2.5;
  }
  .report-chart-ordination-title {
    fill: #111827;
    font-size: 22px;
    font-weight: 700;
  }
  .report-chart-ordination-cross {
    stroke: rgba(15, 23, 42, 0.55);
    stroke-width: 1.5;
    stroke-dasharray: 2 8;
  }
  .report-chart-ordination-arrow {
    stroke: #ff2e8b;
    stroke-width: 2.4;
    fill: none;
  }
  .report-chart-ordination-env {
    fill: #111827;
    font-size: 12px;
  }
  .report-chart-ordination-point {
    stroke: rgba(255, 255, 255, 0.92);
    stroke-width: 2;
  }
  .report-chart-heatmap-label {
    fill: #111827;
    font-size: 11px;
  }
  .report-chart-html {
    min-height: 240px;
  }
  .report-table-empty {
    margin-top: 18px;
    padding: 16px 18px;
    border-radius: 10px;
    background: rgba(241, 245, 249, 0.9);
    color: #475569;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    margin-top: 18px;
    overflow: hidden;
    border-radius: 8px;
    border: 1px solid rgba(15, 23, 42, 0.1);
    background: rgba(255, 255, 255, 0.96);
  }
  th, td {
    padding: 11px 13px;
    border-bottom: 1px solid rgba(15, 23, 42, 0.08);
    text-align: left;
  }
  th {
    background: rgba(238, 244, 247, 0.96);
    color: #314757;
  }
  @media (max-width: 1180px) {
    .report-layout {
      grid-template-columns: 1fr;
    }
    .report-sidebar {
      position: static;
      max-height: none;
    }
    .report-sidebar-inner,
    .report-nav {
      max-height: none;
    }
    .report-shell {
      padding-right: 0;
    }
  }
  @media (max-width: 760px) {
    .report-layout {
      padding-left: 8px;
      padding-right: 8px;
    }
    .report-paper {
      padding: 22px 18px 40px;
    }
  }
  @media print {
    body { background: #ffffff; }
    .report-layout { display: block; padding: 0; }
    .report-sidebar { display: none; }
    .report-shell { max-width: none; padding: 0; }
    .report-paper {
      max-width: none;
      box-shadow: none;
      border: none;
      border-radius: 0;
      padding: 0;
    }
  }
</style>
""".strip()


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
    section_title: str = "核心概览图表"
    section_description: str = "系统内置的项目级比较图表。"
    report_stage_key: str = ""
    report_stage_title: str = ""
    chart_type: str = ""
    data_source: str = ""
    style: dict[str, Any] = field(default_factory=dict)
    caption: ChartCaption = field(default_factory=ChartCaption)
    evidence: list[Any] = field(default_factory=list)
    include_in_report: bool = True


def _escape(value: Any) -> str:
    return html.escape(str(value))


def _safe_float(value: Any) -> float | None:
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _format_number(value: Any, digits: int = 2) -> str:
    numeric = _safe_float(value)
    if numeric is None:
        return MISSING_VALUE
    if numeric.is_integer():
        return str(int(numeric))
    return f"{numeric:.{digits}f}"


def _format_percent(value: Any, digits: int = 2) -> str:
    numeric = _safe_float(value)
    if numeric is None:
        return MISSING_VALUE
    return f"{numeric * 100:.{digits}f}%"


def _format_time(value: Any) -> str:
    if not value:
        return MISSING_VALUE
    try:
        dt = datetime.fromisoformat(str(value))
    except ValueError:
        return str(value)
    return dt.strftime("%Y年%m月%d日 %H:%M:%S")


def _chart_type_label(chart_type: str) -> str:
    return CHART_TYPE_LABELS.get(chart_type, chart_type)


def _report_scope_label(report_scope: str) -> str:
    return REPORT_SCOPE_LABELS.get(report_scope, report_scope)


def _report_title(report_scope: str) -> str:
    return REPORT_SCOPE_LABELS.get(report_scope, "宏基因组分析智能报告")


def _report_style_label(report_style: str) -> str:
    return REPORT_STYLE_LABELS.get(report_style, report_style)


def _normalize_report_options(report_options: dict[str, Any] | None = None) -> dict[str, Any]:
    normalized = dict(DEFAULT_REPORT_OPTIONS)
    normalized["selected_chart_ids_provided"] = False
    if isinstance(report_options, dict):
        if "selected_chart_ids_provided" in report_options:
            normalized["selected_chart_ids_provided"] = bool(report_options["selected_chart_ids_provided"])
        for key in DEFAULT_REPORT_OPTIONS:
            if key in {"built_in_chart_types", "selected_chart_ids"}:
                continue
            if key in report_options:
                normalized[key] = bool(report_options[key])
        built_in_chart_types = report_options.get("built_in_chart_types", [])
        if isinstance(built_in_chart_types, list):
            seen_chart_types: set[str] = set()
            normalized["built_in_chart_types"] = []
            for item in built_in_chart_types:
                chart_type = str(item).strip()
                if chart_type in BUILT_IN_CHART_TYPES and chart_type not in seen_chart_types:
                    seen_chart_types.add(chart_type)
                    normalized["built_in_chart_types"].append(chart_type)
        if "selected_chart_ids" in report_options and "selected_chart_ids_provided" not in report_options:
            normalized["selected_chart_ids_provided"] = True
        selected_chart_ids = report_options.get("selected_chart_ids", [])
        if isinstance(selected_chart_ids, list):
            normalized["selected_chart_ids"] = [
                str(item).strip() for item in selected_chart_ids if str(item).strip()
            ]
    return normalized


def _normalize_report_content_overrides(overrides: dict[str, Any] | None = None) -> dict[str, str]:
    normalized: dict[str, str] = {}
    if not isinstance(overrides, dict):
        return normalized
    for key in REPORT_CONTENT_OVERRIDE_KEYS:
        value = overrides.get(key)
        if value is None:
            continue
        text = str(value).strip()
        if text:
            normalized[key] = text
    return normalized


def _override_markdown_section(overrides: dict[str, str], key: str, fallback: str) -> str:
    return overrides.get(key, fallback)


def _filter_report_for_export(report: dict[str, Any], report_options: dict[str, Any] | None = None) -> dict[str, Any]:
    options = _normalize_report_options(report_options)
    filtered = copy.deepcopy(report)

    if not options["include_ordination"]:
        filtered["ordination"] = {}

    custom_charts = filtered.get("custom_charts", [])
    if not isinstance(custom_charts, list):
        return filtered

    kept_charts: list[dict[str, Any]] = []
    ordination_types = {"cca_rda", "ordination", "species_ordination"}
    for item in custom_charts:
        if not isinstance(item, dict):
            continue
        if item.get("include_in_report") is False:
            continue
        chart_type = str(item.get("type") or item.get("kind") or "asset").lower()
        if chart_type in ordination_types and not options["include_ordination"]:
            continue
        if chart_type not in ordination_types and not options["include_custom_charts"]:
            continue
        kept_charts.append(item)

    filtered["custom_charts"] = kept_charts
    return filtered


def _slugify(value: str) -> str:
    cleaned = []
    for char in value.lower():
        if char.isalnum():
            cleaned.append(char)
        elif char in {" ", "-", "_"}:
            cleaned.append("-")
    slug = "".join(cleaned).strip("-")
    return slug or "chart"


def _clamp(value: float, minimum: float, maximum: float) -> float:
    return max(minimum, min(maximum, value))


def _polar_point(cx: float, cy: float, radius: float, angle_deg: float) -> tuple[float, float]:
    radians = math.radians(angle_deg - 90)
    return cx + radius * math.cos(radians), cy + radius * math.sin(radians)


def _arc_path(cx: float, cy: float, inner_radius: float, outer_radius: float, start_angle: float, end_angle: float) -> str:
    sweep = max(end_angle - start_angle, 0.001)
    large_arc = 1 if sweep >= 180 else 0
    outer_start = _polar_point(cx, cy, outer_radius, start_angle)
    outer_end = _polar_point(cx, cy, outer_radius, end_angle)
    if inner_radius <= 0:
        return (
            f"M {cx:.2f} {cy:.2f} "
            f"L {outer_start[0]:.2f} {outer_start[1]:.2f} "
            f"A {outer_radius:.2f} {outer_radius:.2f} 0 {large_arc} 1 {outer_end[0]:.2f} {outer_end[1]:.2f} Z"
        )
    inner_end = _polar_point(cx, cy, inner_radius, end_angle)
    inner_start = _polar_point(cx, cy, inner_radius, start_angle)
    return (
        f"M {outer_start[0]:.2f} {outer_start[1]:.2f} "
        f"A {outer_radius:.2f} {outer_radius:.2f} 0 {large_arc} 1 {outer_end[0]:.2f} {outer_end[1]:.2f} "
        f"L {inner_end[0]:.2f} {inner_end[1]:.2f} "
        f"A {inner_radius:.2f} {inner_radius:.2f} 0 {large_arc} 0 {inner_start[0]:.2f} {inner_start[1]:.2f} Z"
    )


def _normalize_hierarchy_node(node: dict[str, Any], depth: int = 0, fallback_color: str | None = None) -> dict[str, Any]:
    label = str(node.get("label") or node.get("name") or node.get("id") or f"node-{depth}")
    node_id = str(node.get("id") or _slugify(label))
    color = str(node.get("color") or fallback_color or ADVANCED_CHART_PALETTE[depth % len(ADVANCED_CHART_PALETTE)])
    children = [
        _normalize_hierarchy_node(child, depth + 1, color)
        for child in node.get("children", [])
        if isinstance(child, dict)
    ]
    value = _safe_float(node.get("value") or node.get("weight") or node.get("size"))
    if value is None:
        value = sum(child["value"] for child in children) if children else 1.0
    return {
        "id": node_id,
        "label": label,
        "value": max(value, 0.001),
        "color": color,
        "group": str(node.get("group") or ""),
        "children": children,
        "depth": depth,
    }


def _looks_like_placeholder_path(value: str) -> bool:
    normalized = value.strip().replace("\\", "/").lower()
    return (
        normalized.startswith("c:/path/to/")
        or normalized.startswith("/path/to/")
        or normalized.startswith("./path/to/")
        or "<replace" in normalized
        or "{path}" in normalized
    )


def _data_uri_from_bytes(data: bytes, mime: str) -> str:
    return f"data:{mime};base64,{base64.b64encode(data).decode('ascii')}"


def _chart_thumb_payload(spec: ChartSpec) -> tuple[str | None, str | None]:
    if spec.export_extension == "svg" and spec.export_text:
        return _data_uri_from_bytes(spec.export_text.encode("utf-8"), "image/svg+xml"), None
    if spec.export_bytes is not None:
        mime = mimetypes.guess_type(f"thumb.{spec.export_extension}")[0] or "image/png"
        return _data_uri_from_bytes(spec.export_bytes, mime), None
    if spec.source_path:
        source_path = Path(spec.source_path)
        if source_path.exists():
            suffix = source_path.suffix.lower()
            if suffix == ".svg":
                return _data_uri_from_bytes(source_path.read_text(encoding="utf-8").encode("utf-8"), "image/svg+xml"), None
            if suffix in {".png", ".jpg", ".jpeg", ".webp", ".gif"}:
                mime = mimetypes.guess_type(source_path.name)[0] or "image/png"
                return _data_uri_from_bytes(source_path.read_bytes(), mime), None
            if suffix in {".html", ".htm"}:
                return None, "HTML 资产预览"
    if spec.export_extension == "html":
        return None, "HTML 资产预览"
    return None, "当前图表暂不支持缩略图"


def _format_label_list(labels: list[str], limit: int = 3) -> str:
    cleaned = [str(item).strip() for item in labels if str(item).strip()]
    if not cleaned:
        return "未命名对象"
    preview = "、".join(cleaned[:limit])
    if len(cleaned) > limit:
        preview += f" 等 {len(cleaned)} 项"
    return preview


def _value_range_explanation(sample_ids: list[str], values: list[float | None], value_formatter: Any) -> str:
    pairs = [(sample_ids[index], value) for index, value in enumerate(values) if index < len(sample_ids) and value is not None]
    if not pairs:
        return "当前图表缺少可解释的有效数值。"
    top_label, top_value = max(pairs, key=lambda item: item[1])
    low_label, low_value = min(pairs, key=lambda item: item[1])
    average = sum(value for _, value in pairs) / len(pairs)
    return (
        f"共纳入 {len(pairs)} 个样本；最高值来自 {top_label}（{value_formatter(top_value)}），"
        f"最低值来自 {low_label}（{value_formatter(low_value)}），平均值约为 {value_formatter(average)}。"
    )


def _tree_stats(node: dict[str, Any]) -> tuple[int, int, int, float]:
    children = node.get("children", [])
    node_count = 1
    leaf_count = 0 if children else 1
    max_depth = int(node.get("depth", 0))
    total_value = _safe_float(node.get("value")) or 0.0
    for child in children:
        child_nodes, child_leaves, child_depth, child_total = _tree_stats(child)
        node_count += child_nodes
        leaf_count += child_leaves
        max_depth = max(max_depth, child_depth)
        total_value += child_total
    return node_count, leaf_count, max_depth, total_value


def _figcaption_markup(title: str, description: str, explanation: str | None = None) -> str:
    explanation_block = (
        f'<span class="report-chart-explanation">图表说明：{_escape(explanation)}</span>' if explanation else ""
    )
    return f"""
  <figcaption>
    <strong>{_escape(title)}</strong>
    <span>{_escape(description)}</span>
    {explanation_block}
  </figcaption>
""".strip()


def _wrap_svg_chart(
    chart_id: str,
    title: str,
    description: str,
    class_name: str,
    svg: str,
    explanation: str | None = None,
) -> ChartSpec:
    figure = f"""
<figure class="report-chart {class_name}" id="{_escape(chart_id)}">
  <div class="report-chart-body">{svg}</div>
  {_figcaption_markup(title, description, explanation)}
</figure>
""".strip()
    return ChartSpec(
        chart_id=chart_id,
        title=title,
        description=description,
        figure_html=figure,
        export_extension="svg",
        explanation=explanation or "",
        export_text=svg,
    )


def _wrap_html_chart(chart_id: str, title: str, description: str, body_html: str, explanation: str | None = None) -> ChartSpec:
    figure = f"""
<figure class="report-chart report-chart--html" id="{_escape(chart_id)}">
  <div class="report-chart-body report-chart-html">{body_html}</div>
  {_figcaption_markup(title, description, explanation)}
</figure>
""".strip()
    return ChartSpec(
        chart_id=chart_id,
        title=title,
        description=description,
        figure_html=figure,
        export_extension="html",
        explanation=explanation or "",
        export_text=body_html,
    )


def _wrap_image_chart(
    chart_id: str,
    title: str,
    description: str,
    data_uri: str,
    extension: str,
    image_bytes: bytes,
    explanation: str | None = None,
) -> ChartSpec:
    figure = f"""
<figure class="report-chart report-chart--image" id="{_escape(chart_id)}">
  <div class="report-chart-body">
    <img src="{data_uri}" alt="{_escape(title)}" />
  </div>
  {_figcaption_markup(title, description, explanation)}
</figure>
""".strip()
    return ChartSpec(
        chart_id=chart_id,
        title=title,
        description=description,
        figure_html=figure,
        export_extension=extension,
        explanation=explanation or "",
        export_bytes=image_bytes,
    )


def _apply_chart_section(
    chart: ChartSpec,
    section_key: str | None = None,
    section_title: str | None = None,
    section_description: str | None = None,
) -> ChartSpec:
    if section_key:
        chart.section_key = str(section_key)
    if section_title:
        chart.section_title = str(section_title)
    if section_description:
        chart.section_description = str(section_description)
    return chart


def _apply_chart_metadata(chart: ChartSpec, spec: dict[str, Any], default_section_title: str = "扩展分析图表") -> ChartSpec:
    section_key = spec.get("section_key") or spec.get("section") or spec.get("category_key")
    section_title = spec.get("section_title") or spec.get("section_name") or spec.get("category") or default_section_title
    section_description = spec.get("section_description") or spec.get("group_description") or ""
    chart.chart_type = str(spec.get("type") or spec.get("kind") or chart.chart_type or "")
    chart.data_source = str(spec.get("data_source") or "")
    chart.style = spec.get("style") if isinstance(spec.get("style"), dict) else {}
    chart.caption = caption_from_payload(spec, chart.description)
    chart.evidence = chart.caption.evidence
    chart.include_in_report = bool(spec.get("include_in_report", True))
    if chart.caption.summary:
        chart.description = chart.caption.summary
    if chart.caption.interpretation:
        chart.explanation = chart.caption.interpretation
    return _apply_chart_section(chart, section_key=section_key, section_title=section_title, section_description=section_description)


def _palette_from_style(style: dict[str, Any]) -> list[str]:
    palette = style.get("color_palette") or style.get("colors") or style.get("group_colors")
    if isinstance(palette, str):
        palette = [item.strip() for item in palette.split(",")]
    if not isinstance(palette, list):
        return []
    return [str(item).strip() for item in palette if str(item).strip()]


def _apply_style_to_payload(chart_type: str, payload: dict[str, Any], style: dict[str, Any]) -> dict[str, Any]:
    if not style:
        return payload
    data = copy.deepcopy(payload)
    palette = _palette_from_style(style)
    color_targets = ("series", "groups", "nodes", "segments", "items")
    for key in color_targets:
        items = data.get(key)
        if palette and isinstance(items, list):
            for index, item in enumerate(items):
                if isinstance(item, dict):
                    item["color"] = palette[index % len(palette)]

    sort_by = str(style.get("sort_by") or style.get("sort") or "").lower()
    if chart_type in {"stacked_bar", "taxonomy_rank_stack", "top_taxa_stack"} and sort_by in {"sample_id", "total_desc", "total_asc"}:
        samples = data.get("samples")
        series = data.get("series")
        if isinstance(samples, list) and isinstance(series, list):
            sample_order = list(range(len(samples)))
            if sort_by == "sample_id":
                sample_order.sort(key=lambda index: str(samples[index]))
            else:
                def total_at(index: int) -> float:
                    return sum(_safe_float(item.get("values", [None] * len(samples))[index]) or 0.0 for item in series if isinstance(item, dict))

                sample_order.sort(key=total_at, reverse=sort_by == "total_desc")
            data["samples"] = [samples[index] for index in sample_order]
            for item in series:
                if isinstance(item, dict) and isinstance(item.get("values"), list):
                    values = item["values"]
                    item["values"] = [values[index] if index < len(values) else None for index in sample_order]

    if chart_type in {"heatmap", "cluster_heatmap", "correlation_heatmap"} and sort_by in {"row_label", "row_total_desc"}:
        labels = data.get("row_labels") or data.get("rows")
        values = data.get("values")
        if isinstance(labels, list) and isinstance(values, list):
            row_order = list(range(len(labels)))
            if sort_by == "row_label":
                row_order.sort(key=lambda index: str(labels[index]))
            else:
                row_order.sort(
                    key=lambda index: sum(_safe_float(value) or 0.0 for value in (values[index] if index < len(values) and isinstance(values[index], list) else [])),
                    reverse=True,
                )
            data["row_labels"] = [labels[index] for index in row_order]
            data["values"] = [values[index] for index in row_order if index < len(values)]
            if isinstance(data.get("marks"), list):
                marks = data["marks"]
                data["marks"] = [marks[index] for index in row_order if index < len(marks)]
    return data


def _find_custom_chart_payload(report: dict[str, Any], chart_id: str) -> dict[str, Any] | None:
    custom_charts = report.get("custom_charts", [])
    if not isinstance(custom_charts, list):
        return None
    for item in custom_charts:
        if not isinstance(item, dict):
            continue
        normalized = normalize_chart_protocol(item)
        item_id = str(normalized.get("id") or _slugify(normalized.get("title") or normalized.get("type") or "chart"))
        if item_id == chart_id:
            return normalized
    return None


def _inject_chart_explanation(chart: ChartSpec, explanation: str) -> ChartSpec:
    if not explanation:
        return chart
    chart.explanation = explanation
    if "report-chart-explanation" not in chart.figure_html:
        if "</figcaption>" in chart.figure_html:
            chart.figure_html = chart.figure_html.replace(
                "</figcaption>",
                f'<span class="report-chart-explanation">图表说明：{_escape(explanation)}</span></figcaption>',
                1,
            )
        elif "</figure>" in chart.figure_html:
            chart.figure_html = chart.figure_html.replace(
                "</figure>",
                f'<figcaption><span class="report-chart-explanation">图表说明：{_escape(explanation)}</span></figcaption></figure>',
                1,
            )
    return chart


def _auto_chart_explanation(chart: ChartSpec, report: dict[str, Any], report_scope: str) -> str:
    sample_count = int(report.get("summary", {}).get("sample_count") or len(report.get("samples", [])) or 0)
    custom_payload = _find_custom_chart_payload(report, chart.chart_id)
    chart_type = str(custom_payload.get("type") or custom_payload.get("kind") or "").lower() if custom_payload else ""
    if not chart_type:
        if "report-chart--poster-grid" in chart.figure_html:
            chart_type = "poster_grid"
        elif "report-chart--radar" in chart.figure_html:
            chart_type = "radar"
        elif "report-chart--cca-rda" in chart.figure_html:
            chart_type = "cca_rda"
        elif "report-chart--stacked-bar" in chart.figure_html:
            chart_type = "stacked_bar"
        elif "report-chart--heatmap" in chart.figure_html:
            chart_type = "heatmap"
        elif "report-chart--venn3" in chart.figure_html:
            chart_type = "venn3"
        elif "report-chart--krona" in chart.figure_html:
            chart_type = "krona"
        elif "report-chart--sunburst" in chart.figure_html:
            chart_type = "sunburst"
        elif "report-chart--sankey" in chart.figure_html:
            chart_type = "sankey"
        elif "report-chart--lefse-lda" in chart.figure_html:
            chart_type = "lefse_lda"
        elif "report-chart--network" in chart.figure_html:
            chart_type = "network"
        elif "report-chart--circos" in chart.figure_html:
            chart_type = "circos"
        elif "report-chart--cladogram" in chart.figure_html:
            chart_type = "lefse_cladogram"
        elif "report-chart--bar" in chart.figure_html:
            chart_type = "bar"
        elif "report-chart--line" in chart.figure_html:
            chart_type = "line"
        elif "report-chart--image" in chart.figure_html or "report-chart--asset" in chart.figure_html or "report-chart--html" in chart.figure_html:
            chart_type = "asset"
        elif "report-chart--empty" in chart.figure_html:
            chart_type = "empty"

    payload = custom_payload.get("data", custom_payload) if isinstance(custom_payload, dict) else {}
    if chart_type in {"bar", "line"}:
        return f"该图以 {sample_count} 个样本为比较对象，展示单一核心指标在不同样本之间的变化，用于快速识别高值、低值与整体波动。"
    if chart_type == "radar":
        return f"该雷达图同时比较 {sample_count} 个样本在多个核心指标上的相对位置，越靠外通常代表对应指标更高，适合查看样本画像差异。"
    if chart_type in {"cca_rda", "ordination", "species_ordination"}:
        source = payload if payload else (report.get("ordination") or {})
        sample_total = len(source.get("samples", []) or [])
        env_total = len(source.get("env_factors", []) or [])
        feature_total = len(source.get("feature_points", []) or [])
        p_value = _safe_float(source.get("permutation_p"))
        p_text = f"Permutation P 值约为 {p_value:.3g}；" if p_value is not None else ""
        return f"该排序图展示 {sample_total} 个样本的群落分布，包含 {env_total} 个环境因子和 {feature_total} 个特征点；{p_text}点之间越接近通常表示组成越相似。"
    if chart_type in {"stacked_bar", "taxonomy_rank_stack", "top_taxa_stack"}:
        return f"该堆叠图展示 {len(payload.get('samples', []) or [])} 个样本在 {len(payload.get('series', []) or [])} 个类别上的组成结构；单柱总高度代表整体规模，色块占比代表各类别贡献。"
    if chart_type in {"heatmap", "cluster_heatmap", "correlation_heatmap"}:
        mark_count = sum(1 for row in payload.get("marks", []) for mark in row if mark)
        extra = f" 图中还标注了 {mark_count} 个显著性标记。" if mark_count else ""
        return f"该热图展示 {len(payload.get('row_labels', payload.get('rows', [])) or [])} 行对象与 {len(payload.get('col_labels', payload.get('columns', [])) or [])} 列指标之间的数值关系，颜色深浅反映强弱差异。{extra}"
    if chart_type in {"venn", "venn3"}:
        groups = payload.get("groups", []) or []
        abc = (payload.get("intersections") or {}).get("abc")
        abc_text = f" 三组共有 {abc} 项重叠。" if abc is not None else ""
        return f"该 Venn 图比较 {_format_label_list([str(group.get('label', '')) for group in groups], limit=3)} 三组对象的共享与特有部分。{abc_text}"
    if chart_type in {"krona", "sunburst", "krona_sunburst"}:
        tree_payload = payload.get("tree") if isinstance(payload.get("tree"), dict) else payload
        if isinstance(tree_payload, dict):
            root = _normalize_hierarchy_node(tree_payload)
            node_count, leaf_count, max_depth, total_value = _tree_stats(root)
            return f"该层级圈图共展示 {node_count} 个节点、{leaf_count} 个末级分类，层级深度为 {max_depth + 1} 层，总量约为 {_format_number(total_value)}；越外层表示分类拆分越细。"
        return "该层级圈图用于展示分类层级与相对丰度的嵌套关系，越外层表示层级越细。"
    if chart_type in {"sankey", "taxonomy_sankey"}:
        return f"该桑基图包含 {len(payload.get('nodes', []) or [])} 个节点和 {len(payload.get('links', []) or [])} 条流向，连线越宽通常代表流量、丰度或归属规模越大。"
    if chart_type in {"lefse_lda", "lefse_lda_bar", "lda_bar"}:
        items = payload.get("items", payload.get("features", [])) or []
        top = items[0] if items else {}
        top_label = str(top.get("label") or top.get("name") or "未命名特征")
        top_score = _safe_float(top.get("score"))
        top_text = f" 得分最高的是 {top_label}（{top_score:.2f}）。" if top_score is not None else ""
        return f"该 LEfSe LDA 柱图展示 {len(items)} 个差异特征的判别强度，柱子越长代表区分不同分组的能力越强。{top_text}"
    if chart_type in {"network", "sparcc_network"}:
        return f"该网络图包含 {len(payload.get('nodes', []) or [])} 个节点和 {len(payload.get('edges', payload.get('links', [])) or [])} 条关联，连线越粗通常代表关联强度越高。"
    if chart_type in {"circos", "circos_chord", "chord"}:
        return f"该 Circos 图包含 {len(payload.get('segments', []) or [])} 个分段和 {len(payload.get('links', []) or [])} 条连接，用于展示不同对象之间的成对关系与连接强度。"
    if chart_type in {"cladogram", "lefse_cladogram"}:
        tree_payload = payload.get("tree") if isinstance(payload.get("tree"), dict) else payload
        if isinstance(tree_payload, dict):
            root = _normalize_hierarchy_node(tree_payload)
            node_count, leaf_count, max_depth, _ = _tree_stats(root)
            return f"该 cladogram 展示 {node_count} 个层级节点和 {leaf_count} 个末端分支，层级深度为 {max_depth + 1} 层，用于观察差异分类单元的谱系分布。"
        return "该 cladogram 用于展示差异分类单元在系统发育树上的层级位置。"
    if chart_type == "poster_grid":
        source_ids = custom_payload.get("source_chart_ids", []) if custom_payload else []
        columns = custom_payload.get("columns", 3) if custom_payload else 3
        return f"该拼版图汇总了 {len(source_ids)} 张已选图表，并按 {columns} 列排版成总览海报，适合在汇报首页快速浏览全局结果。"
    if chart_type == "asset":
        if chart.source_path:
            return f"该图表来自外部资源文件 `{chart.source_path}`，当前已作为报告中的独立图件展示。"
        return "该图表由外部资源嵌入生成，适合补充系统暂未原生绘制的特殊图形。"
    if chart_type == "empty":
        return chart.explanation or "该图表当前未生成成功，请检查输入数据是否完整。"
    return f"该图表用于补充“{chart.section_title}”章节的结果解读，建议结合标题“{chart.title}”与上下文一起阅读。"


def _empty_chart(chart_id: str, title: str, description: str, message: str) -> ChartSpec:
    figure = f"""
<figure class="report-chart report-chart--empty" id="{_escape(chart_id)}">
  <div class="report-chart-body">
    <div class="report-table-empty">{_escape(message)}</div>
  </div>
  {_figcaption_markup(title, description, f'当前图表未成功生成，原因是：{message}')}
</figure>
""".strip()
    return ChartSpec(
        chart_id=chart_id,
        title=title,
        description=description,
        figure_html=figure,
        export_extension="html",
        explanation=f"当前图表未成功生成，原因是：{message}",
        export_text=f"<div>{_escape(message)}</div>",
    )


def _value_from_sample(sample: dict[str, Any], metric: str) -> float | None:
    qc = sample.get("qc", {})
    assembly = sample.get("assembly", {})
    binning = sample.get("binning", {})
    taxonomy = sample.get("taxonomy", {})
    mapping = {
        "q20_rate": qc.get("q20_rate"),
        "q30_rate": qc.get("q30_rate"),
        "gc_content": qc.get("gc_content"),
        "duplication_rate": qc.get("duplication_rate"),
        "adapter_trimmed_reads": qc.get("adapter_trimmed_reads"),
        "clean_reads": qc.get("clean_reads"),
        "classified_rate": taxonomy.get("classified_rate"),
        "high_quality_bins": binning.get("high_quality_bins"),
        "average_completeness": binning.get("average_completeness"),
        "average_contamination": binning.get("average_contamination"),
        "bin_count": binning.get("bin_count"),
        "n50": assembly.get("n50"),
        "total_length": assembly.get("total_length"),
        "contig_count": assembly.get("contig_count"),
        "max_contig": assembly.get("max_contig"),
    }
    return _safe_float(mapping.get(metric))


def _mean_metric(report: dict[str, Any], metric: str) -> float | None:
    values = [_value_from_sample(sample, metric) for sample in report.get("samples", [])]
    present = [value for value in values if value is not None]
    if not present:
        return None
    return sum(present) / len(present)


def _top_taxa_label(sample: dict[str, Any]) -> str:
    taxa = sample.get("taxonomy", {}).get("top_taxa", [])
    if not taxa:
        return MISSING_VALUE
    return "，".join(str(item.get("name")) for item in taxa[:3] if item.get("name")) or MISSING_VALUE


def _build_markdown_table(headers: list[str], rows: list[list[str]]) -> str:
    if not rows:
        return "暂无可展示的数据。"
    head = "| " + " | ".join(headers) + " |"
    sep = "| " + " | ".join(["---"] * len(headers)) + " |"
    body = ["| " + " | ".join(row) + " |" for row in rows]
    return "\n".join([head, sep, *body])


def _comparison_table(report: dict[str, Any], report_scope: str) -> str:
    rows: list[list[str]] = []
    for sample in report.get("samples", []):
        qc = sample.get("qc", {})
        assembly = sample.get("assembly", {})
        binning = sample.get("binning", {})
        taxonomy = sample.get("taxonomy", {})
        if report_scope == "fastp":
            rows.append(
                [
                    str(sample.get("sample_id", "")),
                    _format_percent(qc.get("q20_rate")),
                    _format_percent(qc.get("q30_rate")),
                    _format_percent(qc.get("gc_content")),
                    _format_percent(qc.get("duplication_rate")),
                    _format_number(qc.get("adapter_trimmed_reads")),
                ]
            )
            continue
        if report_scope == "kraken2":
            rows.append(
                [
                    str(sample.get("sample_id", "")),
                    _format_percent(taxonomy.get("classified_rate")),
                    _top_taxa_label(sample),
                ]
            )
            continue
        if report_scope == "quast":
            rows.append(
                [
                    str(sample.get("sample_id", "")),
                    _format_number(assembly.get("contig_count")),
                    _format_number(assembly.get("total_length")),
                    _format_number(assembly.get("n50")),
                    _format_number(assembly.get("max_contig")),
                ]
            )
            continue
        if report_scope in {"checkm", "metabat2"}:
            rows.append(
                [
                    str(sample.get("sample_id", "")),
                    _format_number(binning.get("bin_count")),
                    _format_number(binning.get("high_quality_bins")),
                    _format_number(binning.get("average_completeness")),
                    _format_number(binning.get("average_contamination")),
                ]
            )
            continue
        rows.append(
            [
                str(sample.get("sample_id", "")),
                _format_percent(qc.get("q30_rate")),
                _format_percent(qc.get("gc_content")),
                _format_percent(taxonomy.get("classified_rate")),
                _format_number(binning.get("high_quality_bins")),
                _format_number(assembly.get("n50")),
                _format_number(assembly.get("total_length")),
            ]
        )

    if report_scope == "fastp":
        return _build_markdown_table(["样本", "Q20", "Q30", "GC", "重复率", "接头修剪 Reads"], rows)
    if report_scope == "kraken2":
        return _build_markdown_table(["样本", "分类率", "优势分类单元"], rows)
    if report_scope == "quast":
        return _build_markdown_table(["样本", "Contigs", "总长度", "N50", "最大 Contig"], rows)
    if report_scope in {"checkm", "metabat2"}:
        return _build_markdown_table(["样本", "Bin 数", "高质量 Bin", "平均完整度", "平均污染度"], rows)
    return _build_markdown_table(["样本", "Q30", "GC", "分类率", "高质量 Bin", "N50", "总长度"], rows)


def _sample_alert_lines(sample: dict[str, Any]) -> list[str]:
    alerts = sample.get("alerts", [])
    if not alerts:
        return ["- 无明显规则告警。"]
    lines = []
    for alert in alerts:
        severity = alert.get("severity", "提示")
        title = alert.get("title") or alert.get("rule_id") or "提示"
        message = alert.get("message") or ""
        lines.append(f"- [{severity}] {title}：{message}".rstrip("："))
    return lines


def _sample_sections(report: dict[str, Any], report_scope: str) -> str:
    blocks: list[str] = []
    for sample in report.get("samples", []):
        sample_id = sample.get("sample_id", "样本")
        qc = sample.get("qc", {})
        assembly = sample.get("assembly", {})
        binning = sample.get("binning", {})
        taxonomy = sample.get("taxonomy", {})
        part = [f"---\n\n## 样本 {sample_id}\n"]
        if report_scope in {"project", "fastp"}:
            part.extend(
                [
                    "### fastp 质控结果",
                    f"- 原始 Reads：{_format_number(qc.get('raw_reads'))}",
                    f"- 过滤后 Reads：{_format_number(qc.get('clean_reads'))}",
                    f"- Q20：{_format_percent(qc.get('q20_rate'))}",
                    f"- Q30：{_format_percent(qc.get('q30_rate'))}",
                    f"- GC：{_format_percent(qc.get('gc_content'))}",
                    f"- 重复率：{_format_percent(qc.get('duplication_rate'))}",
                    "",
                ]
            )
        if report_scope == "project":
            part.extend(
                [
                    "### 组装与分箱",
                    f"- N50：{_format_number(assembly.get('n50'))}",
                    f"- 组装总长度：{_format_number(assembly.get('total_length'))}",
                    f"- 高质量 Bin 数：{_format_number(binning.get('high_quality_bins'))}",
                    f"- 平均完整度：{_format_number(binning.get('average_completeness'))}",
                    "",
                    "### 物种分类",
                    f"- 分类率：{_format_percent(taxonomy.get('classified_rate'))}",
                    "- 优势分类单元：",
                ]
            )
            taxa = taxonomy.get("top_taxa", [])
            if taxa:
                for item in taxa[:5]:
                    part.append(f"- {item.get('name') or '未命名'}（丰度 {_format_percent(item.get('abundance'))}）")
            else:
                part.append(f"- {MISSING_VALUE}")
        if report_scope == "kraken2":
            part.extend(["### Kraken2 分类结果", f"- 分类率：{_format_percent(taxonomy.get('classified_rate'))}", "- 优势分类单元："])
            taxa = taxonomy.get("top_taxa", [])
            if taxa:
                for item in taxa[:5]:
                    part.append(f"- {item.get('name') or '未命名'}（丰度 {_format_percent(item.get('abundance'))}）")
            else:
                part.append(f"- {MISSING_VALUE}")
        if report_scope == "quast":
            part.extend(
                [
                    "### QUAST 组装结果",
                    f"- Contig 数量：{_format_number(assembly.get('contig_count'))}",
                    f"- 总长度：{_format_number(assembly.get('total_length'))}",
                    f"- N50：{_format_number(assembly.get('n50'))}",
                    f"- 最大 Contig：{_format_number(assembly.get('max_contig'))}",
                ]
            )
        if report_scope in {"checkm", "metabat2"}:
            part.extend(
                [
                    f"### {'CheckM' if report_scope == 'checkm' else 'MetaBAT2'} 结果",
                    f"- Bin 数：{_format_number(binning.get('bin_count'))}",
                    f"- 高质量 Bin：{_format_number(binning.get('high_quality_bins'))}",
                    f"- 平均完整度：{_format_number(binning.get('average_completeness'))}",
                    f"- 平均污染度：{_format_number(binning.get('average_contamination'))}",
                ]
            )
        part.extend(["", "### 风险提示", *_sample_alert_lines(sample), ""])
        blocks.append("\n".join(part))
    return "\n".join(blocks) if blocks else "暂无样本明细。"


def _overview_lines(report: dict[str, Any], report_scope: str) -> list[str]:
    summary = report.get("summary", {})
    if report_scope == "fastp":
        return [
            f"- 平均 Q20：{_format_percent(_mean_metric(report, 'q20_rate'))}",
            f"- 平均 Q30：{_format_percent(summary.get('avg_q30_rate'))}",
            f"- 平均 GC：{_format_percent(_mean_metric(report, 'gc_content'))}",
            f"- Q30 表现最佳样本：{summary.get('best_q30_sample_id') or MISSING_VALUE}",
        ]
    if report_scope == "kraken2":
        return [
            f"- 平均分类率：{_format_percent(summary.get('avg_classified_rate'))}",
            f"- 分类率表现最佳样本：{summary.get('best_classified_sample_id') or MISSING_VALUE}",
        ]
    if report_scope == "quast":
        return [
            f"- 平均 N50：{_format_number(_mean_metric(report, 'n50'))}",
            f"- 最大总长度样本：{summary.get('largest_assembly_sample_id') or MISSING_VALUE}",
        ]
    if report_scope in {"checkm", "metabat2"}:
        return [
            f"- 平均高质量 Bin 数：{_format_number(summary.get('avg_high_quality_bins'))}",
            f"- 高质量 Bin 最佳样本：{summary.get('highest_hq_bins_sample_id') or MISSING_VALUE}",
        ]
    return [
        f"- 风险提示总数：{_format_number(summary.get('alert_count'), 0)}",
        f"- 高风险提示数：{_format_number(summary.get('severe_alert_count'), 0)}",
        f"- Q30 表现最佳样本：{summary.get('best_q30_sample_id') or MISSING_VALUE}",
        f"- 分类率表现最佳样本：{summary.get('best_classified_sample_id') or MISSING_VALUE}",
        f"- 高质量 Bin 产出最佳样本：{summary.get('highest_hq_bins_sample_id') or MISSING_VALUE}",
    ]


def _builtin_series(report_scope: str) -> list[dict[str, Any]]:
    if report_scope == "fastp":
        return [
            {"metric": "q20_rate", "title": "Q20 对比", "description": "比较各样本 Q20 质量水平。", "scale_max": 1.0, "color": "#0f766e"},
            {"metric": "q30_rate", "title": "Q30 对比", "description": "比较各样本 Q30 质量水平。", "scale_max": 1.0, "color": "#0ea5a4"},
            {"metric": "gc_content", "title": "GC 对比", "description": "比较各样本 GC 含量。", "scale_max": 1.0, "color": "#c69214"},
        ]
    if report_scope == "kraken2":
        return [
            {"metric": "classified_rate", "title": "分类率对比", "description": "观察样本分类命中情况。", "scale_max": 1.0, "color": "#c65d3b"},
        ]
    if report_scope == "quast":
        return [
            {"metric": "n50", "title": "N50 对比", "description": "比较组装连续性。", "scale_max": None, "color": "#0f766e"},
            {"metric": "total_length", "title": "总长度对比", "description": "比较组装总长度。", "scale_max": None, "color": "#0ea5a4"},
            {"metric": "contig_count", "title": "Contig 数对比", "description": "比较组装碎片化水平。", "scale_max": None, "color": "#c69214"},
        ]
    if report_scope in {"checkm", "metabat2"}:
        return [
            {"metric": "high_quality_bins", "title": "高质量 Bin 对比", "description": "比较各样本高质量 Bin 产出。", "scale_max": None, "color": "#c69214"},
            {"metric": "average_completeness", "title": "平均完整度对比", "description": "比较分箱完整度表现。", "scale_max": 100.0, "color": "#0f766e"},
            {"metric": "average_contamination", "title": "平均污染度对比", "description": "比较分箱污染度表现。", "scale_max": 100.0, "color": "#c65d3b"},
        ]
    return [
        {"metric": "q30_rate", "title": "Q30 质量对比", "description": "观察项目内各样本的测序质量稳定性。", "scale_max": 1.0, "color": "#0f766e"},
        {"metric": "classified_rate", "title": "分类率对比", "description": "观察样本分类命中情况。", "scale_max": 1.0, "color": "#c65d3b"},
        {"metric": "high_quality_bins", "title": "高质量 Bin 对比", "description": "比较各样本高质量 Bin 产出。", "scale_max": None, "color": "#c69214"},
    ]


def _radar_metrics(report_scope: str) -> list[dict[str, Any]]:
    if report_scope == "fastp":
        return [
            {"metric": "q20_rate", "label": "Q20"},
            {"metric": "q30_rate", "label": "Q30"},
            {"metric": "gc_content", "label": "GC"},
            {"metric": "clean_reads", "label": "Clean Reads"},
        ]
    if report_scope == "kraken2":
        return [{"metric": "classified_rate", "label": "分类率"}]
    if report_scope == "quast":
        return [
            {"metric": "n50", "label": "N50"},
            {"metric": "total_length", "label": "总长度"},
            {"metric": "contig_count", "label": "Contigs"},
            {"metric": "max_contig", "label": "最大 Contig"},
        ]
    if report_scope in {"checkm", "metabat2"}:
        return [
            {"metric": "high_quality_bins", "label": "高质量Bin"},
            {"metric": "average_completeness", "label": "完整度"},
            {"metric": "average_contamination", "label": "污染度"},
            {"metric": "bin_count", "label": "Bin数"},
        ]
    return [
        {"metric": "q30_rate", "label": "Q30"},
        {"metric": "classified_rate", "label": "分类率"},
        {"metric": "high_quality_bins", "label": "高质量Bin"},
        {"metric": "n50", "label": "N50"},
    ]


def _native_bar_or_line_chart(report: dict[str, Any], report_scope: str, chart_type: str) -> list[ChartSpec]:
    specs: list[ChartSpec] = []
    samples = report.get("samples", [])
    width = 640
    height = 280
    left = 50
    right = 28
    top = 38
    bottom = 70
    baseline = height - bottom
    chart_width = width - left - right
    chart_height = baseline - top

    for series in _builtin_series(report_scope):
        values = [_value_from_sample(sample, series["metric"]) for sample in samples]
        valid = [value for value in values if value is not None]
        if not valid:
            specs.append(_empty_chart(f"{report_scope}-{series['metric']}-{chart_type}", series["title"], series["description"], "当前图表缺少可绘制的数值。"))
            continue

        divisor = series["scale_max"] if series["scale_max"] else max(valid)
        divisor = max(divisor or 1.0, 1.0)
        slot = chart_width / max(len(samples), 1)
        bar_width = min(58.0, slot * 0.62)
        grid = "".join(
            f'<line x1="{left}" y1="{baseline - chart_height * index / 4:.2f}" x2="{width - right}" y2="{baseline - chart_height * index / 4:.2f}" class="report-chart-grid"></line>'
            for index in range(5)
        )

        if chart_type == "bar":
            nodes: list[str] = []
            for index, sample in enumerate(samples):
                center_x = left + slot * index + slot / 2
                value = values[index]
                label = _escape(sample.get("sample_id", f"S{index + 1}"))
                if value is not None:
                    normalized = value / divisor
                    bar_height = chart_height * normalized
                    y = baseline - bar_height
                    nodes.append(
                        f'<rect x="{center_x - bar_width / 2:.2f}" y="{y:.2f}" width="{bar_width:.2f}" height="{bar_height:.2f}" rx="14" fill="{series["color"]}"></rect>'
                    )
                    display = _format_percent(value) if series["scale_max"] in {1.0, 100.0} else _format_number(value)
                    nodes.append(f'<text x="{center_x:.2f}" y="{max(y - 10, 20):.2f}" text-anchor="middle" class="report-chart-value">{_escape(display)}</text>')
                else:
                    nodes.append(f'<text x="{center_x:.2f}" y="{baseline - 6}" text-anchor="middle" class="report-chart-value">{MISSING_VALUE}</text>')
                nodes.append(f'<text x="{center_x:.2f}" y="{height - 24}" text-anchor="middle" class="report-chart-label">{label}</text>')
            svg = f"""
<svg viewBox="0 0 {width} {height}" role="img" aria-label="{_escape(series['title'])}">
  {grid}
  <line x1="{left}" y1="{baseline}" x2="{width - right}" y2="{baseline}" class="report-chart-axis"></line>
  {''.join(nodes)}
</svg>
""".strip()
        else:
            slot = chart_width / max(len(samples) - 1, 1)
            points: list[str] = []
            nodes = []
            for index, sample in enumerate(samples):
                x = left + slot * index if len(samples) > 1 else left + chart_width / 2
                value = values[index]
                label = _escape(sample.get("sample_id", f"S{index + 1}"))
                if value is not None:
                    normalized = value / divisor
                    y = baseline - chart_height * normalized
                    points.append(f"{x:.2f},{y:.2f}")
                    nodes.append(f'<circle cx="{x:.2f}" cy="{y:.2f}" r="6" fill="{series["color"]}" stroke="#ffffff" stroke-width="3"></circle>')
                    display = _format_percent(value) if series["scale_max"] in {1.0, 100.0} else _format_number(value)
                    nodes.append(f'<text x="{x:.2f}" y="{max(y - 14, 20):.2f}" text-anchor="middle" class="report-chart-value">{_escape(display)}</text>')
                else:
                    nodes.append(f'<text x="{x:.2f}" y="{baseline - 6}" text-anchor="middle" class="report-chart-value">{MISSING_VALUE}</text>')
                nodes.append(f'<text x="{x:.2f}" y="{height - 24}" text-anchor="middle" class="report-chart-label">{label}</text>')
            polyline = ""
            if len(points) >= 2:
                polyline = f'<polyline points="{" ".join(points)}" fill="none" stroke="{series["color"]}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"></polyline>'
            svg = f"""
<svg viewBox="0 0 {width} {height}" role="img" aria-label="{_escape(series['title'])}">
  {grid}
  <line x1="{left}" y1="{baseline}" x2="{width - right}" y2="{baseline}" class="report-chart-axis"></line>
  {polyline}
  {''.join(nodes)}
</svg>
""".strip()

        sample_ids = [str(sample.get("sample_id", f"S{index + 1}")) for index, sample in enumerate(samples)]
        formatter = _format_percent if series["scale_max"] in {1.0, 100.0} else _format_number
        explanation = (
            f"这是一张{_chart_type_label(chart_type)}，用于展示“{series['title']}”在不同样本之间的差异。"
            f"{_value_range_explanation(sample_ids, values, formatter)}"
        )
        specs.append(
            _wrap_svg_chart(
                chart_id=f"{report_scope}-{series['metric']}-{chart_type}",
                title=series["title"],
                description=series["description"],
                class_name=f"report-chart--{chart_type}",
                svg=svg,
                explanation=explanation,
            )
        )
    return specs


def _native_radar_chart(report: dict[str, Any], report_scope: str) -> ChartSpec:
    metrics = _radar_metrics(report_scope)
    samples = report.get("samples", [])
    if not metrics or not samples:
        return _empty_chart(f"{report_scope}-radar", "多指标雷达图", "比较样本在多维指标上的差异。", "当前图表缺少可绘制的数值。")

    width = 640
    height = 360
    cx = width / 2
    cy = height / 2 + 6
    radius = 118
    palette = ["#0f766e", "#c65d3b", "#2563eb", "#8b5cf6", "#c69214"]
    max_by_metric: dict[str, float] = {}
    for metric in metrics:
        present = [_value_from_sample(sample, metric["metric"]) for sample in samples]
        values = [value for value in present if value is not None]
        max_by_metric[metric["metric"]] = max(values) if values else 1.0
        max_by_metric[metric["metric"]] = max(max_by_metric[metric["metric"]], 1.0)

    def point(axis_index: int, ratio: float) -> tuple[float, float]:
        angle = -math.pi / 2 + 2 * math.pi * axis_index / len(metrics)
        return cx + math.cos(angle) * radius * ratio, cy + math.sin(angle) * radius * ratio

    grid = []
    for step in range(1, 6):
        coords = []
        for axis_index in range(len(metrics)):
            x, y = point(axis_index, step / 5)
            coords.append(f"{x:.2f},{y:.2f}")
        grid.append(f'<polygon points="{" ".join(coords)}" class="report-chart-radar-grid"></polygon>')

    axes = []
    labels = []
    for axis_index, metric in enumerate(metrics):
        outer_x, outer_y = point(axis_index, 1.0)
        label_x, label_y = point(axis_index, 1.16)
        axes.append(f'<line x1="{cx:.2f}" y1="{cy:.2f}" x2="{outer_x:.2f}" y2="{outer_y:.2f}" class="report-chart-axis"></line>')
        labels.append(f'<text x="{label_x:.2f}" y="{label_y:.2f}" text-anchor="middle" class="report-chart-label">{_escape(metric["label"])}</text>')

    polygons = []
    legend = []
    for sample_index, sample in enumerate(samples):
        coords = []
        for axis_index, metric in enumerate(metrics):
            value = _value_from_sample(sample, metric["metric"])
            ratio = 0.0 if value is None else min(max(value / max_by_metric[metric["metric"]], 0.0), 1.0)
            x, y = point(axis_index, ratio)
            coords.append(f"{x:.2f},{y:.2f}")
        color = palette[sample_index % len(palette)]
        polygons.append(f'<polygon points="{" ".join(coords)}" class="report-chart-radar-shape" style="fill:{color};stroke:{color};"></polygon>')
        legend_y = 40 + sample_index * 24
        legend.append(f'<rect x="{width - 148}" y="{legend_y - 10}" width="16" height="16" rx="5" fill="{color}"></rect>')
        legend.append(f'<text x="{width - 124}" y="{legend_y + 2}" class="report-chart-label">{_escape(sample.get("sample_id", f"S{sample_index + 1}"))}</text>')

    svg = f"""
<svg viewBox="0 0 {width} {height}" role="img" aria-label="多指标雷达图">
  {''.join(grid)}
  {''.join(axes)}
  {''.join(polygons)}
  {''.join(labels)}
  {''.join(legend)}
</svg>
""".strip()
    return _wrap_svg_chart(f"{report_scope}-radar", "多指标雷达图", "将各样本在核心指标上的相对位置叠加展示。", "report-chart--radar", svg)


def _normalize_ordination_payload(source: dict[str, Any]) -> dict[str, Any]:
    method = str(source.get("method") or "RDA").upper()
    if method not in {"RDA", "CCA"}:
        method = "RDA"
    axes = source.get("axes") or []
    first_axis = axes[0] if len(axes) >= 1 else {}
    second_axis = axes[1] if len(axes) >= 2 else {}

    def axis_label(axis: dict[str, Any], fallback: str) -> str:
        label = axis.get("label") or axis.get("name") or fallback
        explained = _safe_float(axis.get("explained"))
        if explained is None:
            return str(label)
        if explained <= 1:
            explained *= 100
        return f"{label}: {explained:.2f}%"

    def normalize_points(items: list[dict[str, Any]], label_field: str = "label") -> list[dict[str, Any]]:
        normalized = []
        for item in items:
            x = _safe_float(item.get("x", item.get("axis1", item.get("rda1", item.get("cca1")))))
            y = _safe_float(item.get("y", item.get("axis2", item.get("rda2", item.get("cca2")))))
            if x is None or y is None:
                continue
            normalized.append(
                {
                    "label": item.get(label_field) or item.get("sample_id") or item.get("name") or "Point",
                    "group": item.get("group") or item.get("cluster") or "Group",
                    "color": item.get("color"),
                    "x": x,
                    "y": y,
                }
            )
        return normalized

    return {
        "method": method,
        "permutation_p": _safe_float(source.get("permutation_p")),
        "x_label": axis_label(first_axis, f"{method}1"),
        "y_label": axis_label(second_axis, f"{method}2"),
        "samples": normalize_points(source.get("samples", []) or source.get("points", []), "sample_id"),
        "background_points": normalize_points(source.get("background_points", []), "label"),
        "feature_points": normalize_points(source.get("feature_points", []), "label"),
        "env_factors": normalize_points(source.get("env_factors", []) or source.get("vectors", []), "label"),
    }


def _ordination_chart(chart_id: str, title: str, description: str, payload: dict[str, Any]) -> ChartSpec:
    ordination = _normalize_ordination_payload(payload)
    samples = ordination["samples"]
    background = ordination["background_points"]
    features = ordination["feature_points"]
    env_factors = ordination["env_factors"]
    if not samples and not background and not env_factors and not features:
        return _empty_chart(chart_id, title, description, "未提供可绘制的排序图数据。")

    width = 820
    height = 520
    plot_left = 92
    plot_top = 58
    plot_right = 190
    plot_bottom = 76
    plot_width = width - plot_left - plot_right
    plot_height = height - plot_top - plot_bottom

    xs = [0.0]
    ys = [0.0]
    for collection in (samples, background, features, env_factors):
        xs.extend(point["x"] for point in collection)
        ys.extend(point["y"] for point in collection)

    min_x = min(xs)
    max_x = max(xs)
    min_y = min(ys)
    max_y = max(ys)
    range_x = max(max_x - min_x, 1.0)
    range_y = max(max_y - min_y, 1.0)
    min_x -= range_x * 0.14
    max_x += range_x * 0.14
    min_y -= range_y * 0.14
    max_y += range_y * 0.14

    def px(value: float) -> float:
        return plot_left + (value - min_x) / (max_x - min_x) * plot_width

    def py(value: float) -> float:
        return plot_top + (max_y - value) / (max_y - min_y) * plot_height

    zero_x = px(0.0)
    zero_y = py(0.0)
    palette = ["#2dd4d7", "#23c52b", "#f414a6", "#2563eb", "#c65d3b", "#7c3aed"]
    groups = sorted({sample["group"] for sample in samples})
    group_colors = {group: palette[index % len(palette)] for index, group in enumerate(groups)}

    background_nodes = []
    for point in background:
        background_nodes.append(f'<circle cx="{px(point["x"]):.2f}" cy="{py(point["y"]):.2f}" r="3" fill="#c4c4c4"></circle>')

    env_nodes = []
    for factor in env_factors:
        x = px(factor["x"])
        y = py(factor["y"])
        env_nodes.append(
            f'<line x1="{zero_x:.2f}" y1="{zero_y:.2f}" x2="{x:.2f}" y2="{y:.2f}" class="report-chart-ordination-arrow" marker-end="url(#arrow-{_escape(chart_id)})"></line>'
        )
        label_x = x + (8 if x >= zero_x else -8)
        anchor = "start" if x >= zero_x else "end"
        env_nodes.append(f'<text x="{label_x:.2f}" y="{y - 6:.2f}" text-anchor="{anchor}" class="report-chart-ordination-env">{_escape(factor["label"])}</text>')

    feature_nodes = []
    for point in features:
        color = point.get("color") or "#dc2626"
        x = px(point["x"])
        y = py(point["y"])
        feature_nodes.append(f'<circle cx="{x:.2f}" cy="{y:.2f}" r="5.6" fill="{color}" class="report-chart-ordination-point"></circle>')
        feature_nodes.append(f'<text x="{x + 8:.2f}" y="{y - 6:.2f}" class="report-chart-label">{_escape(point["label"])}</text>')

    sample_nodes = []
    for sample in samples:
        color = sample.get("color") or group_colors[sample["group"]]
        x = px(sample["x"])
        y = py(sample["y"])
        sample_nodes.append(f'<circle cx="{x:.2f}" cy="{y:.2f}" r="7" fill="{color}" class="report-chart-ordination-point"></circle>')
        sample_nodes.append(f'<text x="{x:.2f}" y="{y - 12:.2f}" text-anchor="middle" class="report-chart-label">{_escape(sample["label"])}</text>')

    legend_nodes = ['<text x="0" y="0" class="report-chart-axis-label">Group</text>']
    for index, group in enumerate(groups):
        y = 26 + index * 26
        legend_nodes.append(f'<circle cx="10" cy="{y:.2f}" r="7" fill="{group_colors[group]}" class="report-chart-ordination-point"></circle>')
        legend_nodes.append(f'<text x="28" y="{y + 4:.2f}">{_escape(group)}</text>')

    title_text = "Permutation test"
    if ordination["permutation_p"] is not None:
        title_text += f": P={ordination['permutation_p']:.3g}"

    svg = f"""
<svg viewBox="0 0 {width} {height}" role="img" aria-label="{_escape(title)}">
  <defs>
    <marker id="arrow-{_escape(chart_id)}" markerWidth="10" markerHeight="10" refX="9" refY="3" orient="auto" markerUnits="strokeWidth">
      <path d="M0,0 L10,3 L0,6" fill="#ff2e8b"></path>
    </marker>
  </defs>
  <text x="{plot_left}" y="34" class="report-chart-ordination-title">{_escape(title_text)}</text>
  <rect x="{plot_left}" y="{plot_top}" width="{plot_width}" height="{plot_height}" fill="none" stroke="rgba(15, 23, 42, 0.28)" stroke-width="1.5"></rect>
  <line x1="{plot_left}" y1="{zero_y:.2f}" x2="{plot_left + plot_width}" y2="{zero_y:.2f}" class="report-chart-ordination-cross"></line>
  <line x1="{zero_x:.2f}" y1="{plot_top}" x2="{zero_x:.2f}" y2="{plot_top + plot_height}" class="report-chart-ordination-cross"></line>
  {''.join(background_nodes)}
  {''.join(env_nodes)}
  {''.join(feature_nodes)}
  {''.join(sample_nodes)}
  <text x="{plot_left + plot_width / 2:.2f}" y="{height - 18}" text-anchor="middle" class="report-chart-axis-label">{_escape(ordination['x_label'])}</text>
  <text x="28" y="{plot_top + plot_height / 2:.2f}" text-anchor="middle" transform="rotate(-90 28 {plot_top + plot_height / 2:.2f})" class="report-chart-axis-label">{_escape(ordination['y_label'])}</text>
  <g transform="translate({plot_left + plot_width + 28},{plot_top + 40})">{''.join(legend_nodes)}</g>
</svg>
""".strip()
    return _wrap_svg_chart(chart_id, title, description, "report-chart--cca-rda", svg)


def _stacked_bar_chart(chart_id: str, title: str, description: str, payload: dict[str, Any]) -> ChartSpec:
    samples = [str(item) for item in payload.get("samples", [])]
    series = payload.get("series", [])
    if not samples or not series:
        return _empty_chart(chart_id, title, description, "未提供堆叠柱图数据。")

    width = 840
    height = 420
    left = 84
    right = 230
    top = 36
    bottom = 78
    plot_width = width - left - right
    plot_height = height - top - bottom
    y_max = _safe_float(payload.get("y_max")) or max(
        max(sum(_safe_float(item["values"][index]) or 0.0 for item in series) for index in range(len(samples))),
        1.0,
    )
    slot = plot_width / len(samples)
    bar_width = max(min(slot * 0.88, 54.0), 26.0)
    y_label = payload.get("y_label") or "Value"
    legend_title = payload.get("legend_title") or ""
    stacked_nodes: list[str] = []
    for index, sample in enumerate(samples):
        x = left + slot * index + (slot - bar_width) / 2
        current = 0.0
        for item in series:
            value = _safe_float(item.get("values", [None] * len(samples))[index]) or 0.0
            height_value = plot_height * (value / y_max)
            y = height - bottom - current - height_value
            stacked_nodes.append(
                f'<rect x="{x:.2f}" y="{y:.2f}" width="{bar_width:.2f}" height="{height_value:.2f}" fill="{item.get("color", "#94a3b8")}"></rect>'
            )
            current += height_value
        stacked_nodes.append(
            f'<text x="{x + bar_width / 2:.2f}" y="{height - 28}" text-anchor="end" transform="rotate(-45 {x + bar_width / 2:.2f} {height - 28})" class="report-chart-label">{_escape(sample)}</text>'
        )

    grid = "".join(
        f'<line x1="{left}" y1="{height - bottom - plot_height * index / 5:.2f}" x2="{width - right}" y2="{height - bottom - plot_height * index / 5:.2f}" class="report-chart-grid"></line>'
        for index in range(6)
    )
    legend_nodes = []
    if legend_title:
        legend_nodes.append(f'<text x="{width - right + 14}" y="{top + 10}" class="report-chart-axis-label">{_escape(legend_title)}</text>')
    for index, item in enumerate(series):
        y = top + 24 + index * 26
        legend_nodes.append(f'<rect x="{width - right + 14}" y="{y - 10}" width="18" height="18" fill="{item.get("color", "#94a3b8")}"></rect>')
        legend_nodes.append(f'<text x="{width - right + 40}" y="{y + 4}" class="report-chart-label">{_escape(item.get("label", f"S{index + 1}"))}</text>')

    group_bands = []
    for band in payload.get("group_bands", []) or []:
        start = int(band.get("start", 0))
        end = int(band.get("end", start))
        x1 = left + slot * start + 2
        x2 = left + slot * (end + 1) - 2
        group_bands.append(
            f'<rect x="{x1:.2f}" y="{top - 18}" width="{max(x2 - x1, 12):.2f}" height="10" fill="{band.get("color", "#e2e8f0")}"></rect>'
            f'<text x="{(x1 + x2) / 2:.2f}" y="{top - 24}" text-anchor="middle" class="report-chart-label">{_escape(band.get("label", ""))}</text>'
        )

    svg = f"""
<svg viewBox="0 0 {width} {height}" role="img" aria-label="{_escape(title)}">
  {grid}
  <line x1="{left}" y1="{height - bottom}" x2="{width - right}" y2="{height - bottom}" class="report-chart-axis"></line>
  <line x1="{left}" y1="{top}" x2="{left}" y2="{height - bottom}" class="report-chart-axis"></line>
  {''.join(group_bands)}
  {''.join(stacked_nodes)}
  {''.join(legend_nodes)}
  <text x="24" y="{top + plot_height / 2:.2f}" text-anchor="middle" transform="rotate(-90 24 {top + plot_height / 2:.2f})" class="report-chart-axis-label">{_escape(y_label)}</text>
</svg>
""".strip()
    return _wrap_svg_chart(chart_id, title, description, "report-chart--stacked-bar", svg)


def _heatmap_color(value: float, min_value: float, max_value: float) -> str:
    if max_value <= min_value:
        ratio = 0.5
    else:
        ratio = (value - min_value) / (max_value - min_value)
    ratio = min(max(ratio, 0.0), 1.0)
    if ratio <= 0.5:
        local = ratio / 0.5
        r = int(59 + (255 - 59) * local)
        g = int(130 + (255 - 130) * local)
        b = int(246 + (255 - 246) * local)
    else:
        local = (ratio - 0.5) / 0.5
        r = int(255 + (239 - 255) * local)
        g = int(255 + (68 - 255) * local)
        b = int(255 + (68 - 255) * local)
    return f"rgb({r},{g},{b})"


def _heatmap_chart(chart_id: str, title: str, description: str, payload: dict[str, Any]) -> ChartSpec:
    row_labels = [str(item) for item in payload.get("row_labels", payload.get("rows", []))]
    col_labels = [str(item) for item in payload.get("col_labels", payload.get("columns", []))]
    values = payload.get("values", [])
    if not row_labels or not col_labels or not values:
        return _empty_chart(chart_id, title, description, "未提供热图矩阵数据。")

    cell = max(min(460 / max(len(col_labels), 1), 28), 18)
    width = 940
    height = max(420, 140 + len(row_labels) * cell)
    left = 180
    top = 80
    right = 240
    bottom = 160
    min_value = _safe_float(payload.get("min")) or min(min((_safe_float(v) or 0.0) for v in row) for row in values)
    max_value = _safe_float(payload.get("max")) or max(max((_safe_float(v) or 0.0) for v in row) for row in values)

    nodes = []
    for row_index, row in enumerate(values):
        for col_index, value in enumerate(row):
            numeric = _safe_float(value) or 0.0
            x = left + col_index * cell
            y = top + row_index * cell
            color = _heatmap_color(numeric, min_value, max_value)
            nodes.append(f'<rect x="{x:.2f}" y="{y:.2f}" width="{cell:.2f}" height="{cell:.2f}" fill="{color}" stroke="rgba(15,23,42,0.18)" stroke-width="1"></rect>')
            if payload.get("marks") and row_index < len(payload["marks"]) and col_index < len(payload["marks"][row_index]):
                mark = payload["marks"][row_index][col_index]
                if mark:
                    nodes.append(f'<text x="{x + cell / 2:.2f}" y="{y + cell / 2 + 4:.2f}" text-anchor="middle" class="report-chart-value">{_escape(mark)}</text>')

    row_text = [
        f'<text x="{left - 10}" y="{top + index * cell + cell * 0.66:.2f}" text-anchor="end" class="report-chart-heatmap-label">{_escape(label)}</text>'
        for index, label in enumerate(row_labels)
    ]
    col_text = [
        f'<text x="{left + index * cell + cell * 0.5:.2f}" y="{top + len(row_labels) * cell + 14:.2f}" text-anchor="start" transform="rotate(90 {left + index * cell + cell * 0.5:.2f} {top + len(row_labels) * cell + 14:.2f})" class="report-chart-heatmap-label">{_escape(label)}</text>'
        for index, label in enumerate(col_labels)
    ]

    strip_nodes = []
    for index, group in enumerate(payload.get("row_groups", []) or []):
        if index >= len(row_labels):
            break
        y = top + index * cell
        strip_nodes.append(f'<rect x="{left - 22}" y="{y:.2f}" width="12" height="{cell:.2f}" fill="{group.get("color", "#cbd5e1")}"></rect>')

    legend_x = left + len(col_labels) * cell + 50
    gradient_id = f"heatmap-{_slugify(chart_id)}"
    svg = f"""
<svg viewBox="0 0 {width} {height}" role="img" aria-label="{_escape(title)}">
  <defs>
    <linearGradient id="{gradient_id}" x1="0" x2="0" y1="1" y2="0">
      <stop offset="0%" stop-color="{_heatmap_color(min_value, min_value, max_value)}"></stop>
      <stop offset="50%" stop-color="{_heatmap_color((min_value + max_value) / 2, min_value, max_value)}"></stop>
      <stop offset="100%" stop-color="{_heatmap_color(max_value, min_value, max_value)}"></stop>
    </linearGradient>
  </defs>
  {''.join(strip_nodes)}
  {''.join(nodes)}
  {''.join(row_text)}
  {''.join(col_text)}
  <rect x="{legend_x}" y="{top}" width="18" height="{max(len(row_labels) * cell * 0.8, 120):.2f}" fill="url(#{gradient_id})"></rect>
  <text x="{legend_x + 28}" y="{top + 6}" class="report-chart-label">{_format_number(max_value)}</text>
  <text x="{legend_x + 28}" y="{top + max(len(row_labels) * cell * 0.8, 120) / 2:.2f}" class="report-chart-label">{_format_number((min_value + max_value) / 2)}</text>
  <text x="{legend_x + 28}" y="{top + max(len(row_labels) * cell * 0.8, 120):.2f}" class="report-chart-label">{_format_number(min_value)}</text>
</svg>
""".strip()
    return _wrap_svg_chart(chart_id, title, description, "report-chart--heatmap", svg)


def _venn3_chart(chart_id: str, title: str, description: str, payload: dict[str, Any]) -> ChartSpec:
    groups = payload.get("groups", [])
    intersections = payload.get("intersections", {})
    if len(groups) != 3:
        return _empty_chart(chart_id, title, description, "Venn 图需要 3 个分组。")
    width = 760
    height = 560
    circles = [
        {"cx": 260, "cy": 230, "r": 160, "color": groups[0].get("color", "#4fd1c5")},
        {"cx": 460, "cy": 230, "r": 160, "color": groups[1].get("color", "#64d85c")},
        {"cx": 360, "cy": 360, "r": 160, "color": groups[2].get("color", "#ec4899")},
    ]
    labels = [
        f'<text x="{circles[0]["cx"] - 110}" y="84" class="report-chart-axis-label">{_escape(groups[0].get("label", "A"))}</text>',
        f'<text x="{circles[1]["cx"] + 78}" y="84" class="report-chart-axis-label">{_escape(groups[1].get("label", "B"))}</text>',
        f'<text x="{circles[2]["cx"] - 10}" y="508" class="report-chart-axis-label">{_escape(groups[2].get("label", "C"))}</text>',
    ]
    circle_nodes = [
        f'<circle cx="{item["cx"]}" cy="{item["cy"]}" r="{item["r"]}" fill="{item["color"]}" fill-opacity="0.55" stroke="#111827" stroke-width="1.5"></circle>'
        for item in circles
    ]
    counts = [
        f'<text x="206" y="232" text-anchor="middle" class="report-chart-axis-label">{_escape(groups[0].get("count", ""))}</text>',
        f'<text x="514" y="232" text-anchor="middle" class="report-chart-axis-label">{_escape(groups[1].get("count", ""))}</text>',
        f'<text x="360" y="420" text-anchor="middle" class="report-chart-axis-label">{_escape(groups[2].get("count", ""))}</text>',
        f'<text x="360" y="188" text-anchor="middle" class="report-chart-axis-label">{_escape(intersections.get("ab", ""))}</text>',
        f'<text x="265" y="330" text-anchor="middle" class="report-chart-axis-label">{_escape(intersections.get("ac", ""))}</text>',
        f'<text x="455" y="330" text-anchor="middle" class="report-chart-axis-label">{_escape(intersections.get("bc", ""))}</text>',
        f'<text x="360" y="280" text-anchor="middle" class="report-chart-axis-label">{_escape(intersections.get("abc", ""))}</text>',
    ]
    svg = f"""
<svg viewBox="0 0 {width} {height}" role="img" aria-label="{_escape(title)}">
  {''.join(circle_nodes)}
  {''.join(labels)}
  {''.join(counts)}
</svg>
""".strip()
    return _wrap_svg_chart(chart_id, title, description, "report-chart--venn3", svg)


def _sunburst_like_chart(chart_id: str, title: str, description: str, payload: dict[str, Any], variant: str = "sunburst") -> ChartSpec:
    tree_payload = payload.get("tree") if isinstance(payload.get("tree"), dict) else payload
    if not isinstance(tree_payload, dict):
        return _empty_chart(chart_id, title, description, "未提供可绘制的层级圈图数据。")
    root = _normalize_hierarchy_node(tree_payload)
    if not root["children"]:
        return _empty_chart(chart_id, title, description, "层级圈图至少需要 1 个子节点。")

    max_depth = max((child["depth"] for child in [root] + root["children"]), default=1)
    width = 860
    height = 620
    cx = 320
    cy = 300
    inner_radius = 56 if variant == "krona" else 40
    ring_width = 58 if variant == "krona" else 64
    max_node_depth = max(node["depth"] for node in [root] + root["children"])

    all_nodes: list[dict[str, Any]] = []

    def walk(node: dict[str, Any]) -> None:
        all_nodes.append(node)
        for child in node["children"]:
            walk(child)

    walk(root)
    max_node_depth = max(node["depth"] for node in all_nodes)

    segments: list[str] = []
    text_nodes: list[str] = []

    def render_children(parent: dict[str, Any], start_angle: float, end_angle: float) -> None:
        total = sum(child["value"] for child in parent["children"]) or 1.0
        cursor = start_angle
        for child in parent["children"]:
            sweep = (end_angle - start_angle) * child["value"] / total
            child_start = cursor
            child_end = cursor + sweep
            radius_inner = inner_radius + (child["depth"] - 1) * ring_width
            radius_outer = radius_inner + ring_width - 8
            path = _arc_path(cx, cy, radius_inner, radius_outer, child_start, child_end)
            segments.append(
                f'<path d="{path}" fill="{child["color"]}" fill-opacity="0.86" stroke="rgba(255,255,255,0.92)" stroke-width="2"></path>'
            )
            if sweep > 14:
                mid = (child_start + child_end) / 2
                label_radius = (radius_inner + radius_outer) / 2
                tx, ty = _polar_point(cx, cy, label_radius, mid)
                text_nodes.append(
                    f'<text x="{tx:.2f}" y="{ty:.2f}" text-anchor="middle" class="report-chart-label">{_escape(child["label"])}</text>'
                )
            if child["children"]:
                render_children(child, child_start, child_end)
            cursor = child_end

    render_children(root, 0, 360)
    legend_items = []
    for index, child in enumerate(root["children"][:8]):
        y = 108 + index * 32
        legend_items.append(f'<rect x="0" y="{y - 12}" width="16" height="16" rx="4" fill="{child["color"]}"></rect>')
        legend_items.append(
            f'<text x="24" y="{y}" class="report-chart-label">{_escape(child["label"])} · {_format_number(child["value"])}</text>'
        )
    center_label = payload.get("center_label") or ("root" if variant == "krona" else title)
    center_subtitle = payload.get("center_subtitle") or ("Total" if variant == "krona" else "Hierarchy")
    svg = f"""
<svg viewBox="0 0 {width} {height}" role="img" aria-label="{_escape(title)}">
  <circle cx="{cx}" cy="{cy}" r="{inner_radius - 8}" fill="white" stroke="rgba(15,23,42,0.08)" stroke-width="2"></circle>
  {''.join(segments)}
  {''.join(text_nodes)}
  <text x="{cx}" y="{cy - 4}" text-anchor="middle" class="report-chart-axis-label">{_escape(center_label)}</text>
  <text x="{cx}" y="{cy + 18}" text-anchor="middle" class="report-chart-label">{_escape(center_subtitle)}</text>
  <g transform="translate(620,0)">{''.join(legend_items)}</g>
</svg>
""".strip()
    class_name = "report-chart--krona" if variant == "krona" else "report-chart--sunburst"
    return _wrap_svg_chart(chart_id, title, description, class_name, svg)


def _sankey_chart(chart_id: str, title: str, description: str, payload: dict[str, Any]) -> ChartSpec:
    node_items = [item for item in payload.get("nodes", []) if isinstance(item, dict)]
    link_items = [item for item in payload.get("links", []) if isinstance(item, dict)]
    if not node_items or not link_items:
        return _empty_chart(chart_id, title, description, "未提供可绘制的桑基图数据。")

    nodes: dict[str, dict[str, Any]] = {}
    for index, node in enumerate(node_items):
        node_id = str(node.get("id") or node.get("label") or f"node-{index}")
        nodes[node_id] = {
            "id": node_id,
            "label": str(node.get("label") or node_id),
            "layer": int(node.get("layer", 0)),
            "color": str(node.get("color") or ADVANCED_CHART_PALETTE[index % len(ADVANCED_CHART_PALETTE)]),
            "value": 0.0,
        }

    valid_links = []
    for link in link_items:
        source = str(link.get("source") or "")
        target = str(link.get("target") or "")
        value = _safe_float(link.get("value")) or 0.0
        if source not in nodes or target not in nodes or value <= 0:
            continue
        valid_links.append((source, target, value, str(link.get("color") or nodes[source]["color"])))
        nodes[source]["value"] = max(nodes[source]["value"], sum(v for s, _, v, _ in valid_links if s == source))
        nodes[target]["value"] = max(nodes[target]["value"], sum(v for _, t, v, _ in valid_links if t == target))
    if not valid_links:
        return _empty_chart(chart_id, title, description, "桑基图缺少有效的 links。")

    layers = sorted({node["layer"] for node in nodes.values()})
    width = 980
    height = 560
    left = 56
    top = 56
    plot_width = 700
    plot_height = 420
    node_width = 22
    gap = 20

    layer_nodes = {layer: [node for node in nodes.values() if node["layer"] == layer] for layer in layers}
    max_total = max(sum(max(node["value"], 1.0) for node in items) for items in layer_nodes.values())
    max_count = max(len(items) for items in layer_nodes.values())
    scale = (plot_height - gap * max(max_count - 1, 0)) / max(max_total, 1.0)
    layout: dict[str, dict[str, float]] = {}
    for layer_index, layer in enumerate(layers):
        x = left if len(layers) == 1 else left + layer_index * plot_width / (len(layers) - 1)
        cursor_y = top
        for node in layer_nodes[layer]:
            node_height = max((node["value"] or 1.0) * scale, 22)
            layout[node["id"]] = {"x": x, "y": cursor_y, "h": node_height}
            cursor_y += node_height + gap

    link_paths = []
    for source, target, value, color in valid_links:
        source_box = layout[source]
        target_box = layout[target]
        sy = source_box["y"] + source_box["h"] / 2
        ty = target_box["y"] + target_box["h"] / 2
        sx = source_box["x"] + node_width
        tx = target_box["x"]
        mx = (sx + tx) / 2
        stroke_width = max(value * scale, 6)
        opacity = _clamp(0.18 + value / (max(node["value"] for node in nodes.values()) or 1.0) * 0.32, 0.18, 0.62)
        link_paths.append(
            f'<path d="M {sx:.2f} {sy:.2f} C {mx:.2f} {sy:.2f}, {mx:.2f} {ty:.2f}, {tx:.2f} {ty:.2f}" '
            f'fill="none" stroke="{color}" stroke-opacity="{opacity:.3f}" stroke-width="{stroke_width:.2f}" stroke-linecap="round"></path>'
        )

    node_rects = []
    for node in nodes.values():
        box = layout[node["id"]]
        node_rects.append(
            f'<rect x="{box["x"]:.2f}" y="{box["y"]:.2f}" width="{node_width}" height="{box["h"]:.2f}" rx="6" fill="{node["color"]}"></rect>'
        )
        anchor = "end" if box["x"] > left + plot_width / 2 else "start"
        label_x = box["x"] - 8 if anchor == "end" else box["x"] + node_width + 8
        node_rects.append(
            f'<text x="{label_x:.2f}" y="{box["y"] + box["h"] / 2 + 4:.2f}" text-anchor="{anchor}" class="report-chart-label">{_escape(node["label"])}</text>'
        )

    svg = f"""
<svg viewBox="0 0 {width} {height}" role="img" aria-label="{_escape(title)}">
  {''.join(link_paths)}
  {''.join(node_rects)}
</svg>
""".strip()
    return _wrap_svg_chart(chart_id, title, description, "report-chart--sankey", svg)


def _lefse_lda_chart(chart_id: str, title: str, description: str, payload: dict[str, Any]) -> ChartSpec:
    items = [item for item in payload.get("items", payload.get("features", [])) if isinstance(item, dict)]
    if not items:
        return _empty_chart(chart_id, title, description, "未提供 LEfSe LDA 柱图数据。")
    items = sorted(items, key=lambda item: _safe_float(item.get("score")) or 0.0, reverse=True)[:18]
    max_score = max((_safe_float(item.get("score")) or 0.0) for item in items) or 1.0
    width = 940
    height = max(420, 140 + len(items) * 28)
    left = 300
    top = 56
    plot_width = 380
    bars = []
    legends: dict[str, str] = {}
    for index, item in enumerate(items):
        score = _safe_float(item.get("score")) or 0.0
        color = str(item.get("color") or ADVANCED_CHART_PALETTE[index % len(ADVANCED_CHART_PALETTE)])
        group = str(item.get("group") or "Group")
        legends[group] = color
        y = top + index * 28
        width_value = plot_width * score / max_score
        bars.append(f'<text x="{left - 12}" y="{y + 16:.2f}" text-anchor="end" class="report-chart-label">{_escape(str(item.get("label") or item.get("name") or f"Feature {index + 1}"))}</text>')
        bars.append(f'<rect x="{left}" y="{y:.2f}" width="{width_value:.2f}" height="18" rx="8" fill="{color}"></rect>')
        bars.append(f'<text x="{left + width_value + 8:.2f}" y="{y + 15:.2f}" class="report-chart-value">{score:.2f}</text>')
    legend_nodes = []
    for index, (group, color) in enumerate(legends.items()):
        x = 720 + (index % 2) * 100
        y = 90 + (index // 2) * 28
        legend_nodes.append(f'<rect x="{x}" y="{y - 12}" width="16" height="16" rx="4" fill="{color}"></rect>')
        legend_nodes.append(f'<text x="{x + 24}" y="{y}" class="report-chart-label">{_escape(group)}</text>')
    svg = f"""
<svg viewBox="0 0 {width} {height}" role="img" aria-label="{_escape(title)}">
  <line x1="{left}" y1="{top - 12}" x2="{left}" y2="{height - 40}" class="report-chart-axis"></line>
  {''.join(bars)}
  {''.join(legend_nodes)}
</svg>
""".strip()
    return _wrap_svg_chart(chart_id, title, description, "report-chart--lefse-lda", svg)


def _network_chart(chart_id: str, title: str, description: str, payload: dict[str, Any]) -> ChartSpec:
    node_items = [item for item in payload.get("nodes", []) if isinstance(item, dict)]
    edge_items = [item for item in payload.get("edges", payload.get("links", [])) if isinstance(item, dict)]
    if not node_items:
        return _empty_chart(chart_id, title, description, "未提供网络图节点数据。")
    width = 900
    height = 620
    cx = 330
    cy = 300
    radius = 210
    nodes: dict[str, dict[str, Any]] = {}
    for index, item in enumerate(node_items):
        node_id = str(item.get("id") or item.get("label") or f"node-{index}")
        angle = 360 * index / max(len(node_items), 1)
        px, py = _polar_point(cx, cy, radius, angle)
        nodes[node_id] = {
            "id": node_id,
            "label": str(item.get("label") or node_id),
            "group": str(item.get("group") or "Group"),
            "color": str(item.get("color") or ADVANCED_CHART_PALETTE[index % len(ADVANCED_CHART_PALETTE)]),
            "size": _safe_float(item.get("size")) or 10.0,
            "x": _safe_float(item.get("x")),
            "y": _safe_float(item.get("y")),
            "default_x": px,
            "default_y": py,
        }
    x_values = [node["x"] for node in nodes.values() if node["x"] is not None]
    y_values = [node["y"] for node in nodes.values() if node["y"] is not None]
    x_min = min(x_values) if x_values else -1
    x_max = max(x_values) if x_values else 1
    y_min = min(y_values) if y_values else -1
    y_max = max(y_values) if y_values else 1
    legend: dict[str, str] = {}
    for node in nodes.values():
        legend[node["group"]] = node["color"]
        if node["x"] is not None and node["y"] is not None:
            xr = 0.0 if x_max == x_min else (node["x"] - x_min) / (x_max - x_min)
            yr = 0.0 if y_max == y_min else (node["y"] - y_min) / (y_max - y_min)
            node["px"] = 90 + xr * 480
            node["py"] = 90 + (1 - yr) * 420
        else:
            node["px"] = node["default_x"]
            node["py"] = node["default_y"]
    edges = []
    for edge in edge_items:
        source = str(edge.get("source") or "")
        target = str(edge.get("target") or "")
        if source not in nodes or target not in nodes:
            continue
        weight = _safe_float(edge.get("weight") or edge.get("value")) or 1.0
        color = str(edge.get("color") or nodes[source]["color"])
        opacity = _clamp(0.18 + weight * 0.08, 0.18, 0.62)
        edges.append(
            f'<line x1="{nodes[source]["px"]:.2f}" y1="{nodes[source]["py"]:.2f}" x2="{nodes[target]["px"]:.2f}" y2="{nodes[target]["py"]:.2f}" '
            f'stroke="{color}" stroke-opacity="{opacity:.3f}" stroke-width="{max(1.6, weight * 1.4):.2f}"></line>'
        )
    node_marks = []
    for node in nodes.values():
        size = max(7.0, node["size"])
        node_marks.append(
            f'<circle cx="{node["px"]:.2f}" cy="{node["py"]:.2f}" r="{size:.2f}" fill="{node["color"]}" fill-opacity="0.92" stroke="white" stroke-width="2"></circle>'
        )
        node_marks.append(
            f'<text x="{node["px"]:.2f}" y="{node["py"] - size - 6:.2f}" text-anchor="middle" class="report-chart-label">{_escape(node["label"])}</text>'
        )
    legend_nodes = []
    for index, (group, color) in enumerate(legend.items()):
        y = 108 + index * 28
        legend_nodes.append(f'<rect x="0" y="{y - 12}" width="16" height="16" rx="4" fill="{color}"></rect>')
        legend_nodes.append(f'<text x="24" y="{y}" class="report-chart-label">{_escape(group)}</text>')
    svg = f"""
<svg viewBox="0 0 {width} {height}" role="img" aria-label="{_escape(title)}">
  {''.join(edges)}
  {''.join(node_marks)}
  <g transform="translate(650,0)">{''.join(legend_nodes)}</g>
</svg>
""".strip()
    return _wrap_svg_chart(chart_id, title, description, "report-chart--network", svg)


def _circos_chart(chart_id: str, title: str, description: str, payload: dict[str, Any]) -> ChartSpec:
    segments = [item for item in payload.get("segments", []) if isinstance(item, dict)]
    links = [item for item in payload.get("links", []) if isinstance(item, dict)]
    if not segments:
        return _empty_chart(chart_id, title, description, "未提供可绘制的 Circos 分段数据。")
    width = 920
    height = 720
    cx = width / 2
    cy = 340
    outer_radius = 250
    inner_radius = 210
    total = sum((_safe_float(item.get("value")) or 1.0) for item in segments) or 1.0
    gap = 2.5
    usable = 360 - gap * len(segments)
    cursor = 0.0
    segment_positions: dict[str, dict[str, Any]] = {}
    arcs = []
    labels = []
    for index, segment in enumerate(segments):
        seg_id = str(segment.get("id") or segment.get("label") or f"segment-{index}")
        value = _safe_float(segment.get("value")) or 1.0
        sweep = usable * value / total
        start_angle = cursor
        end_angle = cursor + sweep
        color = str(segment.get("color") or ADVANCED_CHART_PALETTE[index % len(ADVANCED_CHART_PALETTE)])
        arcs.append(f'<path d="{_arc_path(cx, cy, inner_radius, outer_radius, start_angle, end_angle)}" fill="{color}" fill-opacity="0.9" stroke="white" stroke-width="2"></path>')
        mid = (start_angle + end_angle) / 2
        label_x, label_y = _polar_point(cx, cy, outer_radius + 34, mid)
        labels.append(f'<text x="{label_x:.2f}" y="{label_y:.2f}" text-anchor="middle" class="report-chart-label">{_escape(str(segment.get("label") or seg_id))}</text>')
        segment_positions[seg_id] = {"mid": mid, "color": color}
        cursor = end_angle + gap
    ribbons = []
    for link in links:
        source = str(link.get("source") or "")
        target = str(link.get("target") or "")
        if source not in segment_positions or target not in segment_positions:
            continue
        value = _safe_float(link.get("value")) or 1.0
        color = str(link.get("color") or segment_positions[source]["color"])
        sx, sy = _polar_point(cx, cy, inner_radius - 10, segment_positions[source]["mid"])
        tx, ty = _polar_point(cx, cy, inner_radius - 10, segment_positions[target]["mid"])
        ribbons.append(
            f'<path d="M {sx:.2f} {sy:.2f} Q {cx:.2f} {cy:.2f} {tx:.2f} {ty:.2f}" fill="none" stroke="{color}" '
            f'stroke-opacity="0.55" stroke-width="{max(2.0, value * 0.9):.2f}" stroke-linecap="round"></path>'
        )
    svg = f"""
<svg viewBox="0 0 {width} {height}" role="img" aria-label="{_escape(title)}">
  {''.join(ribbons)}
  {''.join(arcs)}
  <circle cx="{cx}" cy="{cy}" r="{inner_radius - 36}" fill="white"></circle>
  {''.join(labels)}
</svg>
""".strip()
    return _wrap_svg_chart(chart_id, title, description, "report-chart--circos", svg)


def _cladogram_chart(chart_id: str, title: str, description: str, payload: dict[str, Any]) -> ChartSpec:
    tree_payload = payload.get("tree") if isinstance(payload.get("tree"), dict) else payload
    if not isinstance(tree_payload, dict):
        return _empty_chart(chart_id, title, description, "未提供 LEfSe cladogram 树数据。")
    root = _normalize_hierarchy_node(tree_payload)
    if not root["children"]:
        return _empty_chart(chart_id, title, description, "cladogram 至少需要 1 个分支。")

    leaves: list[dict[str, Any]] = []

    def collect_leaves(node: dict[str, Any]) -> None:
        if not node["children"]:
            leaves.append(node)
            return
        for child in node["children"]:
            collect_leaves(child)

    collect_leaves(root)
    if not leaves:
        return _empty_chart(chart_id, title, description, "cladogram 缺少叶子节点。")

    step = 300 / max(len(leaves), 1)
    angle_cursor = -150.0
    for leaf in leaves:
        leaf["angle"] = angle_cursor
        angle_cursor += step

    def assign_angles(node: dict[str, Any], depth: int = 0) -> None:
        node["depth"] = depth
        for child in node["children"]:
            assign_angles(child, depth + 1)
        if node["children"]:
            node["angle"] = sum(child["angle"] for child in node["children"]) / len(node["children"])

    assign_angles(root)
    max_depth = max(node["depth"] for node in leaves)
    width = 880
    height = 620
    cx = 330
    cy = 320
    ring_gap = 54
    base_radius = 36
    edge_nodes: list[str] = []
    point_nodes: list[str] = []
    legend: dict[str, str] = {}

    def render_tree(node: dict[str, Any], parent: dict[str, Any] | None = None) -> None:
        radius = base_radius + node["depth"] * ring_gap
        node["px"], node["py"] = _polar_point(cx, cy, radius, node["angle"])
        color = node.get("color") or ADVANCED_CHART_PALETTE[node["depth"] % len(ADVANCED_CHART_PALETTE)]
        group = node.get("group") or ("Core" if node["depth"] == 0 else "")
        if group:
            legend[str(group)] = str(color)
        if parent is not None:
            edge_nodes.append(
                f'<line x1="{parent["px"]:.2f}" y1="{parent["py"]:.2f}" x2="{node["px"]:.2f}" y2="{node["py"]:.2f}" stroke="rgba(15,23,42,0.35)" stroke-width="1.8"></line>'
            )
        point_nodes.append(
            f'<circle cx="{node["px"]:.2f}" cy="{node["py"]:.2f}" r="{max(4.0, 8.0 - node["depth"] * 0.6):.2f}" fill="{color}" stroke="white" stroke-width="1.6"></circle>'
        )
        if not node["children"] or node["depth"] <= 1:
            point_nodes.append(
                f'<text x="{node["px"] + 8:.2f}" y="{node["py"] - 6:.2f}" class="report-chart-label">{_escape(node["label"])}</text>'
            )
        for child in node["children"]:
            render_tree(child, node)

    render_tree(root)
    rings = [
        f'<circle cx="{cx}" cy="{cy}" r="{base_radius + depth * ring_gap}" fill="none" stroke="rgba(15,23,42,0.08)" stroke-width="1"></circle>'
        for depth in range(1, max_depth + 2)
    ]
    legend_nodes = []
    for index, (group, color) in enumerate(legend.items()):
        y = 100 + index * 28
        legend_nodes.append(f'<rect x="0" y="{y - 12}" width="16" height="16" rx="4" fill="{color}"></rect>')
        legend_nodes.append(f'<text x="24" y="{y}" class="report-chart-label">{_escape(group)}</text>')
    svg = f"""
<svg viewBox="0 0 {width} {height}" role="img" aria-label="{_escape(title)}">
  {''.join(rings)}
  {''.join(edge_nodes)}
  {''.join(point_nodes)}
  <g transform="translate(650,0)">{''.join(legend_nodes)}</g>
</svg>
""".strip()
    return _wrap_svg_chart(chart_id, title, description, "report-chart--cladogram", svg)


def _asset_chart(spec: dict[str, Any]) -> ChartSpec:
    chart_id = str(spec.get("id") or _slugify(spec.get("title") or spec.get("type") or "asset-chart"))
    title = str(spec.get("title") or chart_id)
    description = str(spec.get("description") or spec.get("caption") or "外部分析图表资产。")

    if spec.get("svg"):
        return _wrap_svg_chart(chart_id, title, description, "report-chart--asset-svg", str(spec["svg"]))
    if spec.get("html"):
        return _wrap_html_chart(chart_id, title, description, str(spec["html"]))
    if spec.get("image_data_uri"):
        data_uri = str(spec["image_data_uri"])
        header, encoded = data_uri.split(",", 1)
        mime = header.split(";")[0].split(":")[1]
        extension = mimetypes.guess_extension(mime) or ".png"
        return _wrap_image_chart(chart_id, title, description, data_uri, extension.lstrip("."), base64.b64decode(encoded))

    for key in ("image_path", "svg_path", "html_path", "path"):
        if not spec.get(key):
            continue
        raw_path = str(spec[key])
        if _looks_like_placeholder_path(raw_path):
            return _empty_chart(chart_id, title, description, f"模板占位图：请将 {raw_path} 替换为真实文件路径。")
        source_path = Path(raw_path)
        if not source_path.exists():
            return _empty_chart(chart_id, title, description, f"图表资源不存在：{source_path}")
        suffix = source_path.suffix.lower()
        if suffix == ".svg":
            text = source_path.read_text(encoding="utf-8")
            chart = _wrap_svg_chart(chart_id, title, description, "report-chart--asset-svg", text)
            chart.source_path = str(source_path)
            return chart
        if suffix in {".html", ".htm"}:
            text = source_path.read_text(encoding="utf-8")
            chart = _wrap_html_chart(chart_id, title, description, text)
            chart.source_path = str(source_path)
            return chart
        image_bytes = source_path.read_bytes()
        mime = mimetypes.guess_type(source_path.name)[0] or "image/png"
        data_uri = f"data:{mime};base64,{base64.b64encode(image_bytes).decode('ascii')}"
        chart = _wrap_image_chart(chart_id, title, description, data_uri, source_path.suffix.lstrip(".") or "png", image_bytes)
        chart.source_path = str(source_path)
        return chart

    return _empty_chart(chart_id, title, description, "未提供可识别的图表资产内容。")


def _asset_chart_resolved(spec: dict[str, Any]) -> ChartSpec:
    chart_id = str(spec.get("id") or _slugify(spec.get("title") or spec.get("type") or "asset-chart"))
    title = str(spec.get("title") or chart_id)
    description = str(spec.get("description") or spec.get("caption") or "外部分析图表资产。")

    if spec.get("svg"):
        return _wrap_svg_chart(chart_id, title, description, "report-chart--asset-svg", str(spec["svg"]))
    if spec.get("html"):
        return _wrap_html_chart(chart_id, title, description, str(spec["html"]))
    if spec.get("image_data_uri"):
        data_uri = str(spec["image_data_uri"])
        header, encoded = data_uri.split(",", 1)
        mime = header.split(";")[0].split(":")[1]
        extension = mimetypes.guess_extension(mime) or ".png"
        return _wrap_image_chart(
            chart_id,
            title,
            description,
            data_uri,
            extension.lstrip("."),
            base64.b64decode(encoded),
        )

    for key in ("image_path", "svg_path", "html_path", "path"):
        if not spec.get(key):
            continue
        raw_path = str(spec[key])
        if _looks_like_placeholder_path(raw_path):
            return _empty_chart(chart_id, title, description, f"模板占位图：请将 {raw_path} 替换为真实文件路径。")
        source_path = Path(raw_path)
        if not source_path.exists():
            return _empty_chart(chart_id, title, description, f"图表资源不存在：{source_path}")
        suffix = source_path.suffix.lower()
        if suffix == ".svg":
            text = source_path.read_text(encoding="utf-8")
            chart = _wrap_svg_chart(chart_id, title, description, "report-chart--asset-svg", text)
            chart.source_path = str(source_path)
            return chart
        if suffix in {".html", ".htm"}:
            text = source_path.read_text(encoding="utf-8")
            chart = _wrap_html_chart(chart_id, title, description, text)
            chart.source_path = str(source_path)
            return chart
        image_bytes = source_path.read_bytes()
        mime = mimetypes.guess_type(source_path.name)[0] or "image/png"
        data_uri = f"data:{mime};base64,{base64.b64encode(image_bytes).decode('ascii')}"
        chart = _wrap_image_chart(
            chart_id,
            title,
            description,
            data_uri,
            source_path.suffix.lstrip(".") or "png",
            image_bytes,
        )
        chart.source_path = str(source_path)
        return chart

    return _empty_chart(chart_id, title, description, "未提供可识别的图表资产内容。")


def _poster_grid_chart(spec: dict[str, Any], available_specs: list[ChartSpec]) -> ChartSpec:
    chart_id = str(spec.get("id") or _slugify(spec.get("title") or "poster-grid"))
    title = str(spec.get("title") or "图表总览图")
    description = str(spec.get("description") or "自动汇总多个图表生成拼版总览图。")
    source_chart_ids = [str(item).strip() for item in spec.get("source_chart_ids", []) if str(item).strip()]
    columns = max(1, min(int(spec.get("columns", 3) or 3), 4))

    resolved_specs = [item for item in available_specs if item.chart_id in source_chart_ids and item.chart_id != chart_id]
    if not resolved_specs:
        return _empty_chart(chart_id, title, description, "未找到可用于拼版的图表。")

    card_width = 330
    media_height = 190
    caption_height = 74
    gutter = 22
    padding = 36
    rows = math.ceil(len(resolved_specs) / columns)
    width = padding * 2 + columns * card_width + (columns - 1) * gutter
    height = 92 + padding * 2 + rows * (media_height + caption_height) + (rows - 1) * gutter

    cards: list[str] = []
    for index, child in enumerate(resolved_specs):
        row = index // columns
        col = index % columns
        x = padding + col * (card_width + gutter)
        y = 92 + padding + row * (media_height + caption_height + gutter)
        data_uri, placeholder = _chart_thumb_payload(child)
        media_x = x + 14
        media_y = y + 14
        media_w = card_width - 28
        media_h = media_height - 28

        if data_uri:
            media = (
                f'<image href="{data_uri}" x="{media_x}" y="{media_y}" width="{media_w}" height="{media_h}" '
                f'preserveAspectRatio="xMidYMid meet"></image>'
            )
        else:
            placeholder_text = _escape(placeholder or "待补充")
            media = (
                f'<rect x="{media_x}" y="{media_y}" width="{media_w}" height="{media_h}" rx="14" fill="#f8fafc" stroke="#cbd5e1" stroke-dasharray="6 6"></rect>'
                f'<text x="{media_x + media_w / 2:.2f}" y="{media_y + media_h / 2:.2f}" text-anchor="middle" class="report-chart-label">{placeholder_text}</text>'
            )

        cards.append(
            f"""
<g transform="translate({x},{y})">
  <rect x="0" y="0" width="{card_width}" height="{media_height + caption_height}" rx="24" fill="rgba(255,255,255,0.96)" stroke="rgba(15,118,110,0.16)"></rect>
  <rect x="14" y="14" width="{card_width - 28}" height="{media_height - 28}" rx="18" fill="#ffffff" stroke="rgba(148,163,184,0.18)"></rect>
  {media}
  <text x="{card_width / 2:.2f}" y="{media_height + 34}" text-anchor="middle" class="report-chart-axis-label">{_escape(child.title)}</text>
  <text x="{card_width / 2:.2f}" y="{media_height + 56}" text-anchor="middle" class="report-chart-label">{_escape(child.section_title)}</text>
</g>
""".strip()
        )

    subtitle = str(spec.get("subtitle") or "自动生成的报告图表总览拼版")
    svg = f"""
<svg viewBox="0 0 {width} {height}" role="img" aria-label="{_escape(title)}">
  <rect x="10" y="10" width="{width - 20}" height="{height - 20}" rx="32" fill="rgba(248,252,251,0.92)" stroke="rgba(15,118,110,0.24)" stroke-dasharray="6 6"></rect>
  <text x="{width / 2:.2f}" y="44" text-anchor="middle" class="report-chart-ordination-title">{_escape(title)}</text>
  <text x="{width / 2:.2f}" y="68" text-anchor="middle" class="report-chart-label">{_escape(subtitle)}</text>
  {''.join(cards)}
</svg>
""".strip()
    return _wrap_svg_chart(chart_id, title, description, "report-chart--poster-grid", svg)


def _normalize_custom_chart_specs(custom_charts: list[dict[str, Any]]) -> list[ChartSpec]:
    specs: list[ChartSpec] = []
    for raw_item in custom_charts:
        item = normalize_chart_protocol(raw_item)
        if item.get("include_in_report") is False:
            continue
        chart_type = str(item.get("type") or item.get("kind") or "asset").lower()
        if chart_type in {"poster_grid", "chart_poster", "overview_poster"}:
            continue
        chart_id = str(item.get("id") or _slugify(item.get("title") or chart_type))
        title = str(item.get("title") or chart_type)
        description = str(item.get("description") or item.get("caption") or "扩展分析图谱。")
        if isinstance(item.get("caption"), dict):
            caption = caption_from_payload(item)
            if caption.summary:
                description = str(item.get("description") or caption.summary)
        data = _apply_style_to_payload(
            chart_type,
            item.get("data", item),
            item.get("style") if isinstance(item.get("style"), dict) else {},
        )

        if chart_type in {"stacked_bar", "taxonomy_rank_stack", "top_taxa_stack"}:
            specs.append(_apply_chart_metadata(_stacked_bar_chart(chart_id, title, description, data), item))
            continue
        if chart_type in {"heatmap", "cluster_heatmap", "correlation_heatmap"}:
            specs.append(_apply_chart_metadata(_heatmap_chart(chart_id, title, description, data), item))
            continue
        if chart_type in {"venn", "venn3"}:
            specs.append(_apply_chart_metadata(_venn3_chart(chart_id, title, description, data), item))
            continue
        if chart_type in {"cca_rda", "ordination", "species_ordination"}:
            specs.append(_apply_chart_metadata(_ordination_chart(chart_id, title, description, data), item))
            continue
        if chart_type in {"sunburst", "krona", "krona_sunburst"}:
            variant = "krona" if chart_type.startswith("krona") else "sunburst"
            specs.append(_apply_chart_metadata(_sunburst_like_chart(chart_id, title, description, data, variant=variant), item))
            continue
        if chart_type in {"sankey", "taxonomy_sankey"}:
            specs.append(_apply_chart_metadata(_sankey_chart(chart_id, title, description, data), item))
            continue
        if chart_type in {"lefse_lda", "lefse_lda_bar", "lda_bar"}:
            specs.append(_apply_chart_metadata(_lefse_lda_chart(chart_id, title, description, data), item))
            continue
        if chart_type in {"network", "sparcc_network"}:
            specs.append(_apply_chart_metadata(_network_chart(chart_id, title, description, data), item))
            continue
        if chart_type in {"circos", "circos_chord", "chord"}:
            specs.append(_apply_chart_metadata(_circos_chart(chart_id, title, description, data), item))
            continue
        if chart_type in {"cladogram", "lefse_cladogram"}:
            specs.append(_apply_chart_metadata(_cladogram_chart(chart_id, title, description, data), item))
            continue
        specs.append(_apply_chart_metadata(_asset_chart_resolved(item), item))
    return specs


def build_chart_specs(report: dict[str, Any], chart_type: str = "bar", report_scope: str = "project") -> list[ChartSpec]:
    specs: list[ChartSpec] = []
    if chart_type == "radar":
        specs.append(
            _apply_chart_section(
                _native_radar_chart(report, report_scope),
                section_key="project-overview",
                section_title="核心概览图表",
                section_description="系统内置的项目级比较图表。",
            )
        )
    elif chart_type == "cca_rda":
        payload = report.get("ordination") or {}
        specs.append(
            _apply_chart_section(
                _ordination_chart(
                    f"{report_scope}-cca-rda",
                    "CCA/RDA 排序图",
                    "样本点表示群落位置，颜色表示分组，箭头表示环境因子方向与贡献。",
                    payload,
                ),
                section_key="ordination",
                section_title="群落排序与分群分析",
                section_description="展示样本间群落结构差异与环境因子方向。",
            )
        )
    else:
        specs.extend(
            [
                _apply_chart_section(
                    chart,
                    section_key="project-overview",
                    section_title="核心概览图表",
                    section_description="系统内置的项目级比较图表。",
                )
                for chart in _native_bar_or_line_chart(report, report_scope, chart_type)
            ]
        )

    custom_charts = report.get("custom_charts", [])
    if isinstance(custom_charts, list):
        valid_custom_charts = [normalize_chart_protocol(chart) for chart in custom_charts if isinstance(chart, dict)]
        specs.extend(_normalize_custom_chart_specs(valid_custom_charts))
        poster_specs = []
        for item in valid_custom_charts:
            if item.get("include_in_report") is False:
                continue
            custom_type = str(item.get("type") or item.get("kind") or "asset").lower()
            if custom_type not in {"poster_grid", "chart_poster", "overview_poster"}:
                continue
            poster_specs.append(_apply_chart_metadata(_poster_grid_chart(item, specs), item, "报告总览拼图"))
        specs.extend(poster_specs)
    specs = [
        _inject_chart_explanation(
            chart,
            chart_explanation(
                chart.title,
                chart.chart_id,
                merge_caption_explanation(chart, _auto_chart_explanation(chart, report, report_scope)),
                report,
            ),
        )
        for chart in specs
    ]
    return specs


def _chart_types_for_export(chart_type: str, options: dict[str, Any]) -> list[str]:
    selected = options.get("built_in_chart_types", [])
    if not selected:
        selected = [chart_type]
    chart_types: list[str] = []
    for item in selected:
        normalized = str(item).strip()
        if normalized in BUILT_IN_CHART_TYPES and normalized not in chart_types:
            chart_types.append(normalized)
    if not chart_types:
        fallback = chart_type if chart_type in BUILT_IN_CHART_TYPES else "bar"
        chart_types.append(fallback)
    return chart_types


def _build_chart_specs_for_chart_types(
    report: dict[str, Any],
    chart_types: list[str] | tuple[str, ...],
    report_scope: str = "project",
) -> list[ChartSpec]:
    specs: list[ChartSpec] = []
    seen_ids: set[str] = set()
    for item_type in chart_types:
        if item_type not in BUILT_IN_CHART_TYPES:
            continue
        for spec in build_chart_specs(report, chart_type=item_type, report_scope=report_scope):
            if spec.chart_id in seen_ids:
                continue
            seen_ids.add(spec.chart_id)
            specs.append(spec)
    return specs


def _sample_alert_lines_export(sample: dict[str, Any], summary_only: bool = False) -> list[str]:
    alerts = sample.get("alerts", [])
    if not alerts:
        return ["- 无明显规则告警。"]
    if summary_only:
        return [f"- 告警数量：{len(alerts)}"]
    lines = []
    for alert in alerts:
        severity = _severity_label(alert.get("severity", "info"))
        title = alert.get("title") or alert.get("rule_id") or alert.get("code") or "Alert"
        message = alert.get("message") or ""
        if alert.get("problem") or alert.get("recommendation"):
            lines.extend(
                [
                    f"- [{severity}] {title}",
                    f"  - 问题：{alert.get('problem') or message}",
                    f"  - 证据：{alert.get('evidence') or message}",
                    f"  - 影响：{alert.get('impact') or '可能影响后续结果解释。'}",
                    f"  - 建议：{alert.get('recommendation') or '建议复核源结果，必要时重新运行相关步骤。'}",
                ]
            )
        else:
            lines.append(f"- [{severity}] {title}：{message}".rstrip("："))
    return lines


def _severity_label(severity: Any) -> str:
    labels = {
        "critical": "严重",
        "error": "错误",
        "warning": "警告",
        "warn": "警告",
        "info": "提示",
        "notice": "提示",
    }
    return labels.get(str(severity).lower(), str(severity))


def _append_taxa_lines_export(part: list[str], taxonomy: dict[str, Any], limit: int) -> None:
    taxa = taxonomy.get("top_taxa", [])
    if taxa:
        for item in taxa[:limit]:
            part.append(f"- {item.get('name') or '未命名'}（丰度 {_format_percent(item.get('abundance'))}）")
    else:
        part.append(f"- {MISSING_VALUE}")


def _overview_lines_export(report: dict[str, Any], report_scope: str, report_style: str = "standard") -> list[str]:
    lines = _overview_lines(report, report_scope)
    interpretation = report.get("interpretation", {})
    quality_summary = interpretation.get("quality_summary", {}) if isinstance(interpretation, dict) else {}
    comparison = interpretation.get("comparison", {}) if isinstance(interpretation, dict) else {}
    if report_scope == "project" and quality_summary:
        lines.extend(
            [
                f"- 结果解释：测序质量表现最佳样本为 {quality_summary.get('best_quality_sample_id') or MISSING_VALUE}（{quality_summary.get('best_quality_value') or MISSING_VALUE}）。",
                f"- 结果解释：分类率最高样本为 {quality_summary.get('best_classified_sample_id') or MISSING_VALUE}（{quality_summary.get('best_classified_value') or MISSING_VALUE}）。",
                f"- 异常样本数量：{len(quality_summary.get('abnormal_samples') or [])}。",
            ]
        )
        trends = comparison.get("trends") or []
        for trend in trends[:3]:
            lines.append(f"- 主要趋势：{trend}")
        if comparison.get("group_trend"):
            lines.append(f"- 组间趋势：{comparison.get('group_trend')}")
    recommendations = interpretation.get("recommendations", []) if isinstance(interpretation, dict) else []
    for recommendation in recommendations[:4]:
        lines.append(f"- 处理建议：{recommendation}")
    if report_style == "presentation":
        return lines[: min(3, len(lines))]
    if report_style == "audit":
        alert_count = report.get("summary", {}).get("alert_count")
        if alert_count is not None:
            lines = [*lines, f"- 风险提示数量：{_format_number(alert_count)}"]
    return lines


def _sample_sections_export(
    report: dict[str, Any],
    report_scope: str,
    report_style: str = "standard",
    include_alerts: bool = True,
) -> str:
    blocks: list[str] = []
    concise = report_style == "presentation"
    for sample in report.get("samples", []):
        sample_id = sample.get("sample_id", "样本")
        qc = sample.get("qc", {})
        assembly = sample.get("assembly", {})
        binning = sample.get("binning", {})
        taxonomy = sample.get("taxonomy", {})
        part = [f"---\n\n## 样本 {sample_id}\n"]

        if report_scope in {"project", "fastp"}:
            part.extend(
                [
                    "### fastp 质控结果",
                    f"- {'清洁' if concise else '原始'} Reads：{_format_number(qc.get('clean_reads') if concise else qc.get('raw_reads'))}",
                    f"- Q30：{_format_percent(qc.get('q30_rate'))}",
                    f"- GC：{_format_percent(qc.get('gc_content'))}",
                    "",
                ]
            )
            if not concise:
                part.extend(
                    [
                        f"- 过滤后 Reads：{_format_number(qc.get('clean_reads'))}",
                        f"- Q20：{_format_percent(qc.get('q20_rate'))}",
                        f"- 重复率：{_format_percent(qc.get('duplication_rate'))}",
                        "",
                    ]
                )

        if report_scope == "project":
            part.extend(
                [
                    "### 组装与分箱",
                    f"- N50：{_format_number(assembly.get('n50'))}",
                    f"- 高质量 Bin 数：{_format_number(binning.get('high_quality_bins'))}",
                    "",
                    "### 物种分类",
                    f"- 分类率：{_format_percent(taxonomy.get('classified_rate'))}",
                    "- 优势分类单元：",
                ]
            )
            if not concise:
                part.insert(-4, f"- 组装总长度：{_format_number(assembly.get('total_length'))}")
                part.insert(-4, f"- 平均完整度：{_format_number(binning.get('average_completeness'))}")
            _append_taxa_lines_export(part, taxonomy, 3 if concise else 5)

        if report_scope == "kraken2":
            part.extend(["### Kraken2 分类结果", f"- 分类率：{_format_percent(taxonomy.get('classified_rate'))}", "- 优势分类单元："])
            _append_taxa_lines_export(part, taxonomy, 3 if concise else 5)

        if report_scope == "quast":
            part.extend(
                [
                    "### QUAST 组装结果",
                    f"- Contig 数量：{_format_number(assembly.get('contig_count'))}",
                    f"- 总长度：{_format_number(assembly.get('total_length'))}",
                    f"- N50：{_format_number(assembly.get('n50'))}",
                    f"- 最大 Contig：{_format_number(assembly.get('max_contig'))}",
                ]
            )

        if report_scope in {"checkm", "metabat2"}:
            part.extend(
                [
                    f"### {'CheckM' if report_scope == 'checkm' else 'MetaBAT2'} 结果",
                    f"- Bin 数：{_format_number(binning.get('bin_count'))}",
                    f"- 高质量 Bin：{_format_number(binning.get('high_quality_bins'))}",
                    f"- 平均完整度：{_format_number(binning.get('average_completeness'))}",
                    f"- 平均污染度：{_format_number(binning.get('average_contamination'))}",
                ]
            )

        if include_alerts:
            part.extend(["", "### 风险提示", *_sample_alert_lines_export(sample, summary_only=concise), ""])
        blocks.append("\n".join(part))

    return "\n".join(blocks) if blocks else "暂无样本明细。"


def _scope_charts_html(
    report: dict[str, Any],
    chart_type: str,
    report_scope: str,
    report_options: dict[str, Any] | None = None,
) -> str:
    options = _normalize_report_options(report_options)
    if not options["include_charts"]:
        return '<section class="report-chart-stack"><div class="report-table-empty">当前配置未选择图表模块。</div></section>'
    specs = _build_chart_specs_for_chart_types(report, _chart_types_for_export(chart_type, options), report_scope=report_scope)
    selected_chart_ids = set(options.get("selected_chart_ids", []))
    if options.get("selected_chart_ids_provided"):
        specs = [item for item in specs if item.chart_id in selected_chart_ids]
    if not specs:
        return '<section class="report-chart-stack"><div class="report-table-empty">暂无可展示图表。</div></section>'

    grouped: dict[str, dict[str, Any]] = {}
    order: list[str] = []
    for spec in specs:
        if spec.section_key not in grouped:
            grouped[spec.section_key] = {
                "title": spec.section_title,
                "description": spec.section_description,
                "items": [],
            }
            order.append(spec.section_key)
        grouped[spec.section_key]["items"].append(spec.figure_html)

    sections = []
    for key in order:
        group = grouped[key]
        description = f'<p class="report-chart-section-desc">{_escape(group["description"])}</p>' if group["description"] else ""
        sections.append(
            f"""
<section class="report-chart-section" data-section="{_escape(key)}">
  <header class="report-chart-section-head">
    <h3>{_escape(group["title"])}</h3>
    {description}
  </header>
  <div class="report-chart-stack">{"".join(group["items"])}</div>
</section>
""".strip()
        )
    return "".join(sections)


REFERENCE_REPORT_BUCKETS: dict[str, dict[str, str]] = {
    "qc_host": {
        "title": "序列质控和去宿主",
        "description": "用于集中展示 reads 质控、过滤与去宿主相关结果。",
    },
    "taxonomy_annotation": {
        "title": "物种注释",
        "description": "用于汇总分类注释结果、分类率和主要优势分类单元。",
    },
    "taxonomy_visual": {
        "title": "物种可视化",
        "description": "用于展示分类组成、群落排序和差异物种的图形化结果。",
    },
    "function_annotation": {
        "title": "功能注释",
        "description": "用于汇总 KEGG、eggNOG、CAZy、GO 等功能注释结果。",
    },
    "function_visual": {
        "title": "功能可视化",
        "description": "用于展示功能组成、差异功能及功能关联网络等图表。",
    },
}
REFERENCE_REPORT_STAGE_ORDER = ["qc_host", "taxonomy_annotation", "taxonomy_visual", "function_annotation", "function_visual"]

REFERENCE_STAGE_ALIASES = {
    "qc_host": "qc_host",
    "quality_control": "qc_host",
    "taxonomy_annotation": "taxonomy_annotation",
    "taxonomy": "taxonomy_annotation",
    "classification": "taxonomy_annotation",
    "taxonomy_visual": "taxonomy_visual",
    "taxonomy_visualization": "taxonomy_visual",
    "ordination": "taxonomy_visual",
    "clustering": "taxonomy_visual",
    "function_annotation": "function_annotation",
    "function": "function_annotation",
    "functional_annotation": "function_annotation",
    "function_visual": "function_visual",
    "functional_visualization": "function_visual",
    "correlation": "function_visual",
    "network": "function_visual",
}

REFERENCE_CHART_TYPE_STAGE_MAP = {
    "bar": "qc_host",
    "line": "qc_host",
    "radar": "qc_host",
    "stacked_bar": "taxonomy_visual",
    "taxonomy_rank_stack": "taxonomy_visual",
    "top_taxa_stack": "taxonomy_visual",
    "heatmap": "taxonomy_visual",
    "cluster_heatmap": "taxonomy_visual",
    "venn3": "taxonomy_visual",
    "ordination": "taxonomy_visual",
    "species_ordination": "taxonomy_visual",
    "cca_rda": "taxonomy_visual",
    "krona": "taxonomy_visual",
    "sunburst": "taxonomy_visual",
    "krona_sunburst": "taxonomy_visual",
    "sankey": "taxonomy_visual",
    "taxonomy_sankey": "taxonomy_visual",
    "lefse_cladogram": "taxonomy_visual",
    "cladogram": "taxonomy_visual",
    "lefse_lda": "taxonomy_visual",
    "lefse_lda_bar": "taxonomy_visual",
    "lda_bar": "taxonomy_visual",
    "correlation_heatmap": "function_visual",
    "network": "function_visual",
    "sparcc_network": "function_visual",
    "circos": "function_visual",
    "circos_chord": "function_visual",
    "chord": "function_visual",
    "poster_grid": "taxonomy_visual",
    "chart_poster": "taxonomy_visual",
    "overview_poster": "taxonomy_visual",
}


def _markdown_block(lines: list[str], empty_text: str = "- 暂无内容。") -> str:
    cleaned = [str(line).rstrip() for line in lines if str(line).strip()]
    return "\n".join(cleaned) if cleaned else empty_text


def _demote_markdown_headings(text: str, increase_by: int = 1) -> str:
    if not text.strip():
        return text
    updated: list[str] = []
    for line in text.splitlines():
        stripped = line.lstrip()
        if stripped.startswith("#"):
            hashes = len(stripped) - len(stripped.lstrip("#"))
            if hashes > 0:
                updated.append(f'{"#" * min(6, hashes + increase_by)} {stripped[hashes:].lstrip()}')
                continue
        updated.append(line)
    return "\n".join(updated)


def _software_versions_section(report: dict[str, Any]) -> str:
    versions = report.get("software_versions", {})
    if not isinstance(versions, dict):
        versions = {}
    defaults = [
        ("fastp", versions.get("fastp")),
        ("Kraken2", versions.get("kraken2")),
        ("QUAST", versions.get("quast")),
        ("MetaBAT2", versions.get("metabat2")),
        ("CheckM", versions.get("checkm")),
        ("JupyterLab Report Plugin", versions.get("report_plugin", "内置生成")),
    ]
    lines = [f"- {name}：{value or MISSING_VALUE}" for name, value in defaults]
    lines.append("- 若上游流程提供版本清单，可在后续版本中自动写入该章节。")
    return _markdown_block(lines)


def _references_section() -> str:
    return _markdown_block(
        [
            "- Kraken 2: Wood DE, Lu J, Langmead B. Improved metagenomic analysis with Kraken 2. Genome Biology, 2019.",
            "- fastp: Chen S, Zhou Y, Chen Y, Gu J. fastp: an ultra-fast all-in-one FASTQ preprocessor. Bioinformatics, 2018.",
            "- QUAST: Gurevich A, et al. QUAST: quality assessment tool for genome assemblies. Bioinformatics, 2013.",
            "- MetaBAT 2: Kang DD, et al. MetaBAT 2: an adaptive binning algorithm for robust and efficient genome reconstruction. PeerJ, 2019.",
            "- CheckM: Parks DH, et al. CheckM: assessing the quality of microbial genomes recovered from isolates, single cells, and metagenomes. Genome Research, 2015.",
        ]
    )


def _project_flow_section(report_scope: str) -> str:
    lines = [
        f"- 当前报告范围：{_report_scope_label(report_scope)}。",
        "- 基础数据通常先经过序列质控与去宿主处理，再进入分类注释、组装或分箱等分析流程。",
        "- 物种分析部分重点关注分类率、优势分类单元、群落结构差异和可视化展示。",
        "- 若提供功能注释结果，可继续进入 KEGG、eggNOG、CAZy、GO 等功能层面的统计与可视化分析。",
        "- 报告中的图表说明会自动随图生成，便于在导出后直接阅读与汇报。",
    ]
    return _markdown_block(lines)


def _overview_section(report: dict[str, Any], report_scope: str, chart_type: str, report_style: str) -> str:
    summary = report.get("summary", {})
    lines = [
        f"- 项目编号：{report.get('project_id', MISSING_VALUE)}",
        f"- 生成时间：{_format_time(report.get('generated_at'))}",
        f"- 样本数量：{_format_number(summary.get('sample_count'))}",
        f"- 报告范围：{_report_scope_label(report_scope)}",
        f"- 图表类型：{_chart_type_label(chart_type)}",
        f"- 生成样式：{_report_style_label(report_style)}",
        "",
        f"> {REPORT_SCOPE_DESCRIPTIONS.get(report_scope, '')}",
        f"> {REPORT_STYLE_DESCRIPTIONS.get(report_style, '')}",
    ]
    return _markdown_block(lines)


def _taxonomy_annotation_section(report: dict[str, Any]) -> str:
    summary = report.get("summary", {})
    lines = [
        f"- 平均分类率：{_format_percent(summary.get('avg_classified_rate'))}",
        f"- 分类率表现最佳样本：{summary.get('best_classified_sample_id') or MISSING_VALUE}",
    ]
    samples = report.get("samples", [])
    if isinstance(samples, list) and samples:
        lines.append("- 各样本优势分类单元：")
        for sample in samples[:8]:
            taxonomy = sample.get("taxonomy", {}) if isinstance(sample, dict) else {}
            taxa = taxonomy.get("top_taxa", []) if isinstance(taxonomy, dict) else []
            if taxa:
                top_names = "、".join(str(item.get("name") or "未命名分类") for item in taxa[:3] if isinstance(item, dict))
                lines.append(f"  - {sample.get('sample_id', '样本')}：{top_names}")
            else:
                lines.append(f"  - {sample.get('sample_id', '样本')}：{MISSING_VALUE}")
    return _markdown_block(lines)


def _function_annotation_section(report: dict[str, Any]) -> str:
    function_charts = [
        item
        for item in report.get("custom_charts", [])
        if isinstance(item, dict)
        and str(item.get("section_key") or item.get("report_stage") or "").strip().lower() == "function_annotation"
    ]
    lines = [
        "- 本章节用于承接 KEGG、eggNOG、CAZy、GO、MetaCyc、VFDB、TCDB、PHI 等功能注释结果。",
        "- 这里通常用于汇总功能分类概览、主要功能通路、优势功能模块以及组间差异功能的总体说明。",
    ]
    if function_charts:
        lines.append(f"- 当前已识别到 {len(function_charts)} 个与功能注释相关的图表或模块。")
    else:
        lines.append("- 当前报告未单独载入功能注释统计图，但本节已保留为后续功能注释结果的集中展示位置。")
    return _markdown_block(lines)


def _infer_chart_kind(chart: ChartSpec, payload: dict[str, Any] | None = None) -> str:
    if isinstance(payload, dict):
        payload_type = str(payload.get("type") or payload.get("kind") or "").strip().lower()
        if payload_type:
            return payload_type
    haystack = " ".join([chart.chart_id, chart.title, chart.description]).lower()
    if "cca-rda" in haystack or "cca/rda" in haystack or "ordination" in haystack:
        return "cca_rda"
    if "venn" in haystack:
        return "venn3"
    if "radar" in haystack:
        return "radar"
    if "krona" in haystack:
        return "krona"
    if "sunburst" in haystack:
        return "sunburst"
    if "sankey" in haystack:
        return "sankey"
    if "circos" in haystack or "chord" in haystack:
        return "circos"
    if "network" in haystack or "sparcc" in haystack:
        return "network"
    if "heatmap" in haystack:
        return "heatmap"
    if "cladogram" in haystack:
        return "lefse_cladogram"
    if "lda" in haystack:
        return "lefse_lda"
    return ""


def _normalize_stage_key(value: str) -> str:
    return REFERENCE_STAGE_ALIASES.get(value.lower().strip(), "")


def _chart_stage_from_keywords(chart: ChartSpec, chart_kind: str) -> str:
    haystack = " ".join(
        [
            chart_kind,
            chart.chart_id,
            chart.title,
            chart.description,
            chart.section_key,
            chart.section_title,
            chart.section_description,
        ]
    ).lower()
    if any(keyword in haystack for keyword in ["fastp", "q20", "q30", "gc", "duplication", "quality", "质控", "去宿主", "host"]):
        return "qc_host"
    if any(
        keyword in haystack
        for keyword in ["kegg", "eggnog", "cazy", "go", "metacyc", "vfdb", "tcdb", "phi", "ko", "module", "annotation", "功能注释", "功能富集"]
    ):
        return "function_annotation"
    if any(
        keyword in haystack
        for keyword in ["function", "功能", "network", "sparcc", "correlation", "相关", "module abundance", "pathway", "circos"]
    ):
        return "function_visual"
    if any(keyword in haystack for keyword in ["kraken", "taxonomy", "classified", "annotation", "注释", "分类率"]):
        return "taxonomy_annotation"
    return ""


def _inject_chart_stage(chart: ChartSpec, stage_key: str, stage_title: str) -> ChartSpec:
    chart.report_stage_key = stage_key
    chart.report_stage_title = stage_title
    stage_block = f'<span class="report-chart-stage">对应环节：{_escape(stage_title)}</span>'
    if "report-chart-stage" not in chart.figure_html and "</figcaption>" in chart.figure_html:
        chart.figure_html = chart.figure_html.replace("</figcaption>", f"{stage_block}</figcaption>")
    return chart


def _reference_stage_title(stage_key: str) -> str:
    index = REFERENCE_REPORT_STAGE_ORDER.index(stage_key) + 1
    return f"3.{index} {REFERENCE_REPORT_BUCKETS[stage_key]['title']}"


def _reference_stage_for_chart(chart: ChartSpec, report: dict[str, Any], report_scope: str) -> str:
    payload = _find_custom_chart_payload(report, chart.chart_id)
    explicit_candidates = []
    if isinstance(payload, dict):
        explicit_candidates.extend(
            [
                str(payload.get("report_stage") or ""),
                str(payload.get("stage_key") or ""),
                str(payload.get("section_key") or payload.get("section") or payload.get("category_key") or ""),
            ]
        )
    explicit_candidates.append(chart.section_key)
    for candidate in explicit_candidates:
        stage = _normalize_stage_key(candidate)
        if stage:
            return stage

    chart_kind = _infer_chart_kind(chart, payload)
    keyword_stage = _chart_stage_from_keywords(chart, chart_kind)
    if keyword_stage:
        return keyword_stage

    if chart_kind in REFERENCE_CHART_TYPE_STAGE_MAP:
        return REFERENCE_CHART_TYPE_STAGE_MAP[chart_kind]

    if report_scope == "fastp":
        return "qc_host"
    if report_scope == "kraken2":
        return "taxonomy_annotation"
    return "taxonomy_visual"


def _selected_chart_specs(
    report: dict[str, Any],
    chart_type: str,
    report_scope: str,
    report_options: dict[str, Any] | None = None,
) -> list[ChartSpec]:
    options = _normalize_report_options(report_options)
    if not options["include_charts"]:
        return []
    specs = _build_chart_specs_for_chart_types(report, _chart_types_for_export(chart_type, options), report_scope=report_scope)
    selected_chart_ids = set(options.get("selected_chart_ids", []))
    if options.get("selected_chart_ids_provided"):
        specs = [item for item in specs if item.chart_id in selected_chart_ids]
    return specs


def _render_reference_chart_bucket(specs: list[ChartSpec], empty_text: str) -> str:
    if not specs:
        return ""

    grouped: dict[str, dict[str, Any]] = {}
    order: list[str] = []
    for spec in specs:
        group_key = spec.section_key or spec.chart_id
        if group_key not in grouped:
            grouped[group_key] = {
                "title": spec.section_title or spec.title,
                "description": spec.section_description,
                "items": [],
            }
            order.append(group_key)
        grouped[group_key]["items"].append(spec.figure_html)

    sections: list[str] = []
    for key in order:
        group = grouped[key]
        description = (
            f'<p class="report-chart-section-desc">{_escape(group["description"])}</p>' if group["description"] else ""
        )
        sections.append(
            f"""
<section class="report-chart-section" data-section="{_escape(key)}">
  <header class="report-chart-section-head">
    <h4>{_escape(group["title"])}</h4>
    {description}
  </header>
  <div class="report-chart-stack">{"".join(group["items"])}</div>
</section>
""".strip()
        )
    return "".join(sections)


def _reference_result_sections(
    report: dict[str, Any],
    chart_type: str,
    report_scope: str,
    report_style: str,
    report_options: dict[str, Any] | None = None,
    report_content_overrides: dict[str, str] | None = None,
) -> dict[str, str]:
    specs = _selected_chart_specs(report, chart_type, report_scope, report_options)
    buckets: dict[str, list[ChartSpec]] = {key: [] for key in REFERENCE_REPORT_BUCKETS}
    overrides = _normalize_report_content_overrides(report_content_overrides)
    for spec in specs:
        stage_key = _reference_stage_for_chart(spec, report, report_scope)
        stage_title = _reference_stage_title(stage_key)
        buckets[stage_key].append(_inject_chart_stage(spec, stage_key, stage_title))

    comparison_html = _comparison_table(report, report_scope)
    sample_sections = _sample_sections_export(
        report,
        report_scope,
        report_style=report_style,
        include_alerts=_normalize_report_options(report_options)["include_alerts"],
    )
    sample_sections = _demote_markdown_headings(sample_sections, increase_by=2)

    qc_intro = _override_markdown_section(
        overrides,
        "qc_host_intro",
        _markdown_block(_overview_lines_export(report, "fastp" if report_scope == "project" else report_scope, report_style=report_style)),
    )
    qc_parts = [qc_intro]
    if comparison_html:
        qc_parts.append(comparison_html)
    if sample_sections:
        qc_parts.append(sample_sections)
    qc_parts.append(_render_reference_chart_bucket(buckets["qc_host"], "当前没有识别到质控和去宿主相关图表。"))

    taxonomy_annotation_parts = [
        _override_markdown_section(overrides, "taxonomy_annotation_intro", _taxonomy_annotation_section(report)),
        _render_reference_chart_bucket(buckets["taxonomy_annotation"], "当前没有识别到物种注释类图表。"),
    ]
    taxonomy_visual_parts = [
        _override_markdown_section(
            overrides,
            "taxonomy_visual_intro",
            _markdown_block(["- 本章节用于展示群落组成、排序分析、Venn、Krona、桑基图等物种层可视化结果。"]),
        ),
        _render_reference_chart_bucket(buckets["taxonomy_visual"], "当前没有识别到物种可视化图表。"),
    ]
    function_annotation_parts = [
        _override_markdown_section(overrides, "function_annotation_intro", _function_annotation_section(report)),
        _render_reference_chart_bucket(buckets["function_annotation"], "当前没有识别到功能注释类图表。"),
    ]
    function_visual_parts = [
        _override_markdown_section(
            overrides,
            "function_visual_intro",
            _markdown_block(["- 本章节用于展示功能层热图、相关性、网络图和 Circos 等功能可视化结果。"]),
        ),
        _render_reference_chart_bucket(buckets["function_visual"], "当前没有识别到功能可视化图表。"),
    ]

    return {
        "qc_host_section": "\n\n".join(part for part in qc_parts if str(part).strip()),
        "taxonomy_annotation_section": "\n\n".join(part for part in taxonomy_annotation_parts if str(part).strip()),
        "taxonomy_visual_section": "\n\n".join(part for part in taxonomy_visual_parts if str(part).strip()),
        "function_annotation_section": "\n\n".join(part for part in function_annotation_parts if str(part).strip()),
        "function_visual_section": "\n\n".join(part for part in function_visual_parts if str(part).strip()),
    }


def build_markdown(
    report: dict[str, Any],
    template_path: str,
    chart_type: str = "bar",
    report_scope: str = "project",
    report_style: str = "standard",
    report_options: dict[str, Any] | None = None,
    report_content_overrides: dict[str, Any] | None = None,
) -> str:
    template = Path(template_path).read_text(encoding="utf-8")
    env = Environment(autoescape=False, trim_blocks=True, lstrip_blocks=True)
    env.filters["format_time"] = _format_time
    env.filters["chart_type_label"] = _chart_type_label
    env.filters["report_scope_label"] = _report_scope_label
    options = _normalize_report_options(report_options)
    content_overrides = _normalize_report_content_overrides(report_content_overrides)
    filtered_report = interpret_report(_filter_report_for_export(report, options))
    reference_sections = _reference_result_sections(
        filtered_report,
        chart_type,
        report_scope,
        report_style,
        report_options=options,
        report_content_overrides=content_overrides,
    )
    context = {
        "report_title": content_overrides.get("report_title", _report_title(report_scope)),
        "project_id": filtered_report.get("project_id", MISSING_VALUE),
        "generated_at": filtered_report.get("generated_at"),
        "summary": filtered_report.get("summary", {}),
        "chart_type": chart_type,
        "report_scope": report_scope,
        "report_style": report_style,
        "report_style_label": _report_style_label(report_style),
        "report_style_description": REPORT_STYLE_DESCRIPTIONS.get(report_style, ""),
        "report_scope_description": REPORT_SCOPE_DESCRIPTIONS.get(report_scope, ""),
        "report_options": options,
        "overview_section": _override_markdown_section(
            content_overrides,
            "overview_section",
            _overview_section(filtered_report, report_scope, chart_type, report_style),
        ),
        "project_flow_section": _override_markdown_section(
            content_overrides,
            "project_flow_section",
            _project_flow_section(report_scope),
        ),
        "software_versions_section": _override_markdown_section(
            content_overrides,
            "software_versions_section",
            _software_versions_section(filtered_report),
        ),
        "references_section": _references_section(),
        **reference_sections,
    }
    return env.from_string(template).render(**context)


def _render_toc_items(items: list[dict[str, Any]], min_level: int = 2, max_level: int = 4) -> str:
    if not items:
        return ""
    blocks: list[str] = []
    for item in items:
        level = int(item.get("level") or 0)
        children = item.get("children", []) or []
        child_html = _render_toc_items(children, min_level=min_level, max_level=max_level)
        if level < min_level or level > max_level:
            if child_html:
                blocks.append(child_html)
            continue
        item_id = str(item.get("id") or "")
        label = str(item.get("name") or item.get("title") or item_id)
        link_class = f"report-nav-link report-nav-link--level-{level}"
        nested = f"\n{child_html}" if child_html else ""
        blocks.append(
            f'<li class="report-nav-item"><a class="{link_class}" href="#{_escape(item_id)}" data-target-id="{_escape(item_id)}">{_escape(label)}</a>{nested}</li>'
        )
    if not blocks:
        return ""
    return f'<ul class="report-nav-list">{"".join(blocks)}</ul>'


def build_html(
    report: dict[str, Any],
    template_path: str,
    chart_type: str = "bar",
    report_scope: str = "project",
    report_style: str = "standard",
    report_options: dict[str, Any] | None = None,
    report_content_overrides: dict[str, Any] | None = None,
) -> str:
    content_overrides = _normalize_report_content_overrides(report_content_overrides)
    markdown_text = build_markdown(
        report,
        template_path,
        chart_type=chart_type,
        report_scope=report_scope,
        report_style=report_style,
        report_options=report_options,
        report_content_overrides=content_overrides,
    )
    markdown_engine = markdown_lib.Markdown(
        extensions=["extra", "tables", "toc"],
        extension_configs={
            "toc": {
                "toc_depth": "2-4",
                "slugify": slugify_unicode,
                "separator": "-",
            }
        },
    )
    body = markdown_engine.convert(markdown_text)
    toc_html = _render_toc_items(getattr(markdown_engine, "toc_tokens", []) or [])
    return f"""<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>{_escape(content_overrides.get("report_title", _report_title(report_scope)))}</title>
  {REPORT_STYLE}
</head>
<body>
  <main class="report-layout">
    <aside class="report-sidebar" id="report-sidebar">
      <input class="report-sidebar-state" type="checkbox" id="report-sidebar-state" aria-label="切换目录显示" />
      <div class="report-sidebar-inner">
        <div class="report-sidebar-head">
          <div class="report-sidebar-title">报告目录</div>
          <div class="report-sidebar-subtitle">快速定位章节与图表内容</div>
        </div>
        <label class="report-sidebar-toggle" for="report-sidebar-state" id="report-sidebar-toggle" role="button" tabindex="0">
          <span class="report-sidebar-toggle-hide">隐藏目录</span>
          <span class="report-sidebar-toggle-show">显示目录</span>
        </label>
        <nav class="report-nav" aria-label="报告目录">
          {toc_html}
        </nav>
      </div>
    </aside>
    <section class="report-shell">
      <article class="report-paper">
        {body}
      </article>
    </section>
  </main>
  <script>
    (function () {{
      const toggle = document.getElementById('report-sidebar-toggle');
      const sidebar = document.getElementById('report-sidebar');
      const sidebarState = document.getElementById('report-sidebar-state');
      const navLinks = Array.from(document.querySelectorAll('.report-nav-link'));
      const nav = document.querySelector('.report-nav');
      const headings = navLinks
        .map(function (link) {{
          const targetId = link.getAttribute('data-target-id');
          return targetId ? document.getElementById(targetId) : null;
        }})
        .filter(Boolean);
      if (nav) nav.setAttribute('aria-label', '报告目录');
      if (toggle && sidebarState) {{
        toggle.addEventListener('keydown', function (event) {{
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          sidebarState.checked = !sidebarState.checked;
        }});
      }}
      if (navLinks.length && headings.length) {{
        const activateLink = function (activeId) {{
          navLinks.forEach(function (link) {{
            const isActive = link.getAttribute('data-target-id') === activeId;
            link.classList.toggle('is-active', isActive);
          }});
        }};
        const firstId = navLinks[0].getAttribute('data-target-id');
        if (firstId) activateLink(firstId);
        if ('IntersectionObserver' in window) {{
          const observer = new IntersectionObserver(function (entries) {{
            const visible = entries
              .filter(function (entry) {{ return entry.isIntersecting; }})
              .sort(function (a, b) {{ return a.boundingClientRect.top - b.boundingClientRect.top; }});
            if (!visible.length) return;
            const current = visible[0].target;
            if (current && current.id) activateLink(current.id);
          }}, {{ rootMargin: '-20% 0px -65% 0px', threshold: [0, 0.1, 0.25] }});
          headings.forEach(function (heading) {{ observer.observe(heading); }});
        }} else {{
          const syncActive = function () {{
            let currentId = firstId;
            headings.forEach(function (heading) {{
              if (heading.getBoundingClientRect().top <= 180) {{
                currentId = heading.id;
              }}
            }});
            if (currentId) activateLink(currentId);
          }};
          window.addEventListener('scroll', syncActive, {{ passive: true }});
          syncActive();
        }}
      }}
    }})();
  </script>
</body>
</html>
"""


def detect_pdf_engines() -> dict[str, dict[str, Any]]:
    detected: dict[str, dict[str, Any]] = {
        "weasyprint": {"available": False, "detail": "未检测"},
        "wkhtmltopdf": {"available": False, "detail": "未检测"},
    }
    try:
        import weasyprint  # type: ignore

        detected["weasyprint"] = {"available": True, "detail": getattr(weasyprint, "__version__", "installed")}
    except Exception as exc:  # pragma: no cover - environment dependent
        detected["weasyprint"] = {"available": False, "detail": str(exc)}

    wkhtmltopdf = shutil.which("wkhtmltopdf")
    if wkhtmltopdf:
        detected["wkhtmltopdf"] = {"available": True, "detail": wkhtmltopdf}
    else:
        detected["wkhtmltopdf"] = {"available": False, "detail": "命令未找到"}
    return detected


def export_chart(
    report: dict[str, Any],
    output_dir: str,
    chart_id: str,
    chart_type: str = "bar",
    report_scope: str = "project",
) -> str:
    search_types = [chart_type, *BUILT_IN_CHART_TYPES]
    chart_specs = _build_chart_specs_for_chart_types(report, search_types, report_scope=report_scope)
    target = next((item for item in chart_specs if item.chart_id == chart_id), None)
    if target is None:
        raise KeyError(f"Chart not found: {chart_id}")

    output_root = Path(output_dir)
    output_root.mkdir(parents=True, exist_ok=True)
    stem = f"{_slugify(chart_id)}_{datetime.now().strftime('%Y%m%d_%H%M%S')}"

    if target.source_path and target.export_text is None and target.export_bytes is None:
        source = Path(target.source_path)
        destination = output_root / f"{stem}{source.suffix}"
        shutil.copy2(source, destination)
        return str(destination)

    path = output_root / f"{stem}.{target.export_extension}"
    if target.export_bytes is not None:
        path.write_bytes(target.export_bytes)
    else:
        path.write_text(target.export_text or "", encoding="utf-8")
    return str(path)


def export_report(
    report: dict[str, Any],
    template_path: str,
    output_dir: str,
    fmt: str = "md",
    chart_type: str = "bar",
    report_scope: str = "project",
    report_style: str = "standard",
    report_options: dict[str, Any] | None = None,
    report_content_overrides: dict[str, Any] | None = None,
) -> str:
    output_root = Path(output_dir)
    output_root.mkdir(parents=True, exist_ok=True)
    stem = f"metagen_report_{report_scope}_{datetime.now().strftime('%Y%m%d_%H%M%S')}"
    markdown_text = build_markdown(
        report,
        template_path,
        chart_type=chart_type,
        report_scope=report_scope,
        report_style=report_style,
        report_options=report_options,
        report_content_overrides=report_content_overrides,
    )

    if fmt == "md":
        path = output_root / f"{stem}.md"
        path.write_text(markdown_text, encoding="utf-8")
        return str(path)

    html_text = build_html(
        report,
        template_path,
        chart_type=chart_type,
        report_scope=report_scope,
        report_style=report_style,
        report_options=report_options,
        report_content_overrides=report_content_overrides,
    )
    if fmt == "html":
        path = output_root / f"{stem}.html"
        path.write_text(html_text, encoding="utf-8")
        return str(path)

    if fmt != "pdf":
        raise ValueError(f"Unsupported export format: {fmt}")

    path = output_root / f"{stem}.pdf"
    detected = detect_pdf_engines()
    if detected["weasyprint"]["available"]:
        from weasyprint import HTML  # type: ignore

        HTML(string=html_text).write_pdf(str(path))
        return str(path)

    wkhtmltopdf = shutil.which("wkhtmltopdf")
    if wkhtmltopdf:
        html_path = output_root / f"{stem}.html"
        html_path.write_text(html_text, encoding="utf-8")
        subprocess.run([wkhtmltopdf, str(html_path), str(path)], check=True)
        return str(path)

    raise RuntimeError("未检测到可用的 PDF 导出引擎。")

