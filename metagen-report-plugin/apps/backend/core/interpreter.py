from __future__ import annotations

from typing import Any, Callable


QC_Q30_MIN = 0.90
GC_MIN = 0.35
GC_MAX = 0.65
N50_MIN = 10000
CLASSIFIED_MIN = 0.70
BIN_COMPLETENESS_MIN = 90.0
BIN_CONTAMINATION_MAX = 5.0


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
        return "未提供"
    if numeric.is_integer():
        return str(int(numeric))
    return f"{numeric:.{digits}f}"


def _format_percent(value: Any, digits: int = 2) -> str:
    numeric = _safe_float(value)
    if numeric is None:
        return "未提供"
    return f"{numeric * 100:.{digits}f}%"


def _metric_value(sample: dict[str, Any], metric: str) -> Any:
    for section in ("qc", "assembly", "binning", "taxonomy"):
        data = sample.get(section, {})
        if isinstance(data, dict) and metric in data:
            return data.get(metric)
    return None


def _metric_label(metric: str) -> str:
    labels = {
        "q30_rate": "Q30",
        "gc_content": "GC 含量",
        "n50": "N50",
        "classified_rate": "分类率",
        "average_completeness": "平均 Bin 完整度",
        "average_contamination": "平均 Bin 污染度",
        "high_quality_bins": "高质量 Bin 数",
    }
    return labels.get(metric, metric)


def _metric_formatter(metric: str) -> Callable[[Any], str]:
    if metric in {"q30_rate", "gc_content", "classified_rate"}:
        return _format_percent
    return _format_number


ALERT_LIBRARY: dict[str, dict[str, str]] = {
    "QC_Q30_LOW": {
        "problem": "测序碱基质量低于推荐水平。",
        "impact": "Q30 偏低可能增加后续组装错误，并降低物种注释结果的可信度。",
        "recommendation": "建议检查原始数据质量、质控过滤参数和接头修剪效果；必要时考虑补充测序或采用更严格的过滤策略。",
    },
    "QC_GC_ABNORMAL": {
        "problem": "GC 含量超出常见宏基因组筛查范围。",
        "impact": "GC 异常可能提示污染、宿主残留、扩增/富集偏倚，或样本本身存在特殊群落结构。",
        "recommendation": "建议结合样本来源、阴性对照、去宿主比例和物种组成复核，再解释丰度差异。",
    },
    "ASM_N50_LOW": {
        "problem": "组装连续性偏弱。",
        "impact": "N50 偏低说明 contig 较碎，可能影响基因预测、分箱和基因组重构质量。",
        "recommendation": "建议检查测序深度、样本复杂度、读段质量和组装参数；必要时考虑联合组装或增加测序深度。",
    },
    "TAX_CLASSIFIED_LOW": {
        "problem": "物种分类率偏低。",
        "impact": "未分类比例较高会削弱群落组成结论的稳定性，也可能提示存在数据库覆盖不足或潜在新类群。",
        "recommendation": "建议检查 Kraken2 数据库版本与覆盖范围、置信度阈值、宿主/背景污染，并评估是否需要更广谱或更贴合研究对象的数据库。",
    },
    "BIN_COMPLETENESS_LOW": {
        "problem": "Bin 完整度未达到高质量阈值。",
        "impact": "完整度不足的 bin 可能缺失标记基因和功能模块，限制基因组层面的解释。",
        "recommendation": "建议复核分箱参数、测序深度和组装碎片化程度，并考虑使用互补分箱工具或精修流程优化。",
    },
    "BIN_CONTAMINATION_HIGH": {
        "problem": "Bin 污染度高于高质量阈值。",
        "impact": "污染会混入多个基因组信号，可能扭曲功能注释和系统发育解释。",
        "recommendation": "建议进行 bin refinement，检查覆盖度和四核苷酸频率特征，移除疑似污染 contig，并用 CheckM 等工具复核。",
    },
}


def enrich_alert(alert: dict[str, Any], sample: dict[str, Any]) -> dict[str, Any]:
    enriched = dict(alert)
    metric = str(enriched.get("metric") or "")
    value = enriched.get("value", _metric_value(sample, metric))
    formatter = _metric_formatter(metric)
    evidence = enriched.get("evidence") or (
        f"{_metric_label(metric)} = {formatter(value)}，阈值 {enriched.get('threshold', '未指定')}。"
    )
    library = ALERT_LIBRARY.get(str(enriched.get("code") or ""), {})
    enriched.setdefault("problem", library.get("problem") or enriched.get("title") or enriched.get("message") or "触发质量规则。")
    enriched.setdefault("evidence", evidence)
    enriched.setdefault("impact", library.get("impact") or "该问题可能降低后续报告结论的可信度。")
    enriched.setdefault("recommendation", library.get("recommendation") or "建议复核源文件和相关分析步骤，确认输入质量后重新运行。")
    return enriched


def bin_quality_alerts(sample: dict[str, Any]) -> list[dict[str, Any]]:
    binning = sample.get("binning", {}) if isinstance(sample.get("binning"), dict) else {}
    alerts: list[dict[str, Any]] = []
    completeness = _safe_float(binning.get("average_completeness"))
    contamination = _safe_float(binning.get("average_contamination"))
    if completeness is not None and completeness < BIN_COMPLETENESS_MIN:
        alerts.append(
            enrich_alert(
                {
                    "code": "BIN_COMPLETENESS_LOW",
                    "severity": "warning",
                    "title": "Bin 完整度偏低",
                    "message": "平均 Bin 完整度低于高质量 MAG 阈值。",
                    "metric": "average_completeness",
                    "value": completeness,
                    "threshold": f">= {BIN_COMPLETENESS_MIN}",
                },
                sample,
            )
        )
    if contamination is not None and contamination > BIN_CONTAMINATION_MAX:
        alerts.append(
            enrich_alert(
                {
                    "code": "BIN_CONTAMINATION_HIGH",
                    "severity": "warning",
                    "title": "Bin 污染度偏高",
                    "message": "平均 Bin 污染度高于高质量 MAG 阈值。",
                    "metric": "average_contamination",
                    "value": contamination,
                    "threshold": f"<= {BIN_CONTAMINATION_MAX}",
                },
                sample,
            )
        )
    return alerts


def _pick_sample(samples: list[dict[str, Any]], metric: str, prefer_high: bool = True) -> tuple[str | None, float | None]:
    values: list[tuple[str, float]] = []
    for sample in samples:
        value = _safe_float(_metric_value(sample, metric))
        sample_id = sample.get("sample_id")
        if value is not None and sample_id is not None:
            values.append((str(sample_id), value))
    if not values:
        return None, None
    values.sort(key=lambda item: item[1], reverse=prefer_high)
    return values[0]


def _metric_values(samples: list[dict[str, Any]], metric: str) -> list[tuple[str, float]]:
    rows: list[tuple[str, float]] = []
    for sample in samples:
        value = _safe_float(_metric_value(sample, metric))
        if value is not None:
            rows.append((str(sample.get("sample_id", "sample")), value))
    return rows


def _trend_sentence(samples: list[dict[str, Any]], metric: str, label: str, formatter: Callable[[Any], str], prefer_high: bool = True) -> str | None:
    values = _metric_values(samples, metric)
    if len(values) < 2:
        return None
    ranked = sorted(values, key=lambda item: item[1], reverse=prefer_high)
    high = ranked[0]
    low = ranked[-1]
    spread = abs(high[1] - low[1])
    return (
        f"{label}：最高为 {high[0]}（{formatter(high[1])}），最低为 {low[0]}"
        f"（{formatter(low[1])}），样本间差值为 {formatter(spread)}。"
    )


def _quality_status(sample: dict[str, Any]) -> list[dict[str, str]]:
    qc = sample.get("qc", {})
    assembly = sample.get("assembly", {})
    taxonomy = sample.get("taxonomy", {})
    binning = sample.get("binning", {})
    checks = [
        ("Q30", qc.get("q30_rate"), f">= {_format_percent(QC_Q30_MIN)}", _safe_float(qc.get("q30_rate")) is None or _safe_float(qc.get("q30_rate")) >= QC_Q30_MIN, _format_percent),
        ("GC", qc.get("gc_content"), f"{_format_percent(GC_MIN)}-{_format_percent(GC_MAX)}", _safe_float(qc.get("gc_content")) is None or GC_MIN <= _safe_float(qc.get("gc_content")) <= GC_MAX, _format_percent),
        ("N50", assembly.get("n50"), f">= {_format_number(N50_MIN)}", _safe_float(assembly.get("n50")) is None or _safe_float(assembly.get("n50")) >= N50_MIN, _format_number),
        ("分类率", taxonomy.get("classified_rate"), f">= {_format_percent(CLASSIFIED_MIN)}", _safe_float(taxonomy.get("classified_rate")) is None or _safe_float(taxonomy.get("classified_rate")) >= CLASSIFIED_MIN, _format_percent),
        ("Bin 完整度", binning.get("average_completeness"), f">= {_format_number(BIN_COMPLETENESS_MIN)}", _safe_float(binning.get("average_completeness")) is None or _safe_float(binning.get("average_completeness")) >= BIN_COMPLETENESS_MIN, _format_number),
        ("Bin 污染度", binning.get("average_contamination"), f"<= {_format_number(BIN_CONTAMINATION_MAX)}", _safe_float(binning.get("average_contamination")) is None or _safe_float(binning.get("average_contamination")) <= BIN_CONTAMINATION_MAX, _format_number),
    ]
    result = []
    for name, value, threshold, passed, formatter in checks:
        status = "未提供" if value is None else ("合格" if passed else "需关注")
        result.append({"metric": name, "value": formatter(value), "threshold": threshold, "status": status})
    return result


def interpret_report(report: dict[str, Any]) -> dict[str, Any]:
    interpreted = dict(report)
    samples = [sample for sample in interpreted.get("samples", []) if isinstance(sample, dict)]

    abnormal_samples = []
    recommendations: list[str] = []
    for sample in samples:
        enriched_alerts = [enrich_alert(alert, sample) for alert in sample.get("alerts", []) if isinstance(alert, dict)]
        existing_codes = {alert.get("code") for alert in enriched_alerts}
        for alert in bin_quality_alerts(sample):
            if alert.get("code") not in existing_codes:
                enriched_alerts.append(alert)
        sample["alerts"] = enriched_alerts
        sample["quality_judgement"] = _quality_status(sample)
        if enriched_alerts:
            abnormal_samples.append(
                {
                    "sample_id": sample.get("sample_id"),
                    "alert_count": len(enriched_alerts),
                    "problems": [alert.get("problem") for alert in enriched_alerts],
                }
            )
            for alert in enriched_alerts:
                recommendation = str(alert.get("recommendation") or "").strip()
                if recommendation and recommendation not in recommendations:
                    recommendations.append(recommendation)

    best_quality = _pick_sample(samples, "q30_rate", prefer_high=True)
    best_classified = _pick_sample(samples, "classified_rate", prefer_high=True)
    trends = [
        item
        for item in [
            _trend_sentence(samples, "q30_rate", "Q30", _format_percent),
            _trend_sentence(samples, "classified_rate", "分类率", _format_percent),
            _trend_sentence(samples, "n50", "N50", _format_number),
            _trend_sentence(samples, "high_quality_bins", "高质量 Bin 数", _format_number),
        ]
        if item
    ]

    interpreted["interpretation"] = {
        "quality_summary": {
            "best_quality_sample_id": best_quality[0],
            "best_quality_value": _format_percent(best_quality[1]),
            "best_classified_sample_id": best_classified[0],
            "best_classified_value": _format_percent(best_classified[1]),
            "abnormal_samples": abnormal_samples,
        },
        "comparison": {
            "trends": trends,
            "group_trend": "组间差异趋势需要 ordination 或自定义图表 payload 提供明确的分组信息。"
            if not interpreted.get("ordination", {}).get("samples")
            else _ordination_group_trend(interpreted.get("ordination", {})),
        },
        "recommendations": recommendations,
    }

    total = sum(len(sample.get("alerts", [])) for sample in samples)
    severe = sum(1 for sample in samples for alert in sample.get("alerts", []) if alert.get("severity") == "critical")
    summary = dict(interpreted.get("summary", {}))
    summary.update({"sample_count": len(samples), "alert_count": total, "severe_alert_count": severe})
    interpreted["summary"] = summary
    return interpreted


def _ordination_group_trend(ordination: dict[str, Any]) -> str:
    points = [item for item in ordination.get("samples", []) if isinstance(item, dict)]
    groups: dict[str, list[tuple[float, float]]] = {}
    for point in points:
        group = str(point.get("group") or "ungrouped")
        x = _safe_float(point.get("x"))
        y = _safe_float(point.get("y"))
        if x is None or y is None:
            continue
        groups.setdefault(group, []).append((x, y))
    if len(groups) < 2:
        return "排序分析中少于两个分组，暂不能判断组间分离趋势。"
    centers = []
    for group, coords in groups.items():
        cx = sum(x for x, _ in coords) / len(coords)
        cy = sum(y for _, y in coords) / len(coords)
        centers.append(f"{group} 组中心约为 ({cx:.2f}, {cy:.2f})")
    return "排序分析提示组间位置存在差异：" + "；".join(centers) + "。"


def chart_explanation(chart_title: str, chart_id: str, base_explanation: str, report: dict[str, Any]) -> str:
    lower = f"{chart_title} {chart_id}".lower()
    metric = ""
    if "q30" in lower:
        metric = "q30_rate"
    elif "classified" in lower or "分类" in chart_title:
        metric = "classified_rate"
    elif "n50" in lower:
        metric = "n50"
    elif "bin" in lower:
        metric = "high_quality_bins"
    if not metric:
        return base_explanation
    formatter = _metric_formatter(metric)
    trend = _trend_sentence(report.get("samples", []), metric, _metric_label(metric), formatter)
    if trend and trend not in base_explanation:
        return f"{base_explanation} {trend}"
    return base_explanation
