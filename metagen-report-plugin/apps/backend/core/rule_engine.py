from __future__ import annotations
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List
import yaml


@dataclass
class Rule:
    code: str
    enabled: bool
    domain: str
    metric: str
    op: str
    threshold: Any
    severity: str
    title: str
    message: str


def _eval_op(value: float, op: str, threshold: Any) -> bool:
    if op == "<":
        return value < float(threshold)
    if op == ">":
        return value > float(threshold)
    if op == "<=":
        return value <= float(threshold)
    if op == ">=":
        return value >= float(threshold)
    if op == "outside":
        lo, hi = threshold
        return value < float(lo) or value > float(hi)
    raise ValueError(f"Unsupported op: {op}")


def load_rules(path: str | Path) -> List[Rule]:
    data = yaml.safe_load(Path(path).read_text(encoding="utf-8"))
    rules = []
    for r in data.get("rules", []):
        rules.append(Rule(
            code=r["code"],
            enabled=bool(r.get("enabled", True)),
            domain=r["domain"],
            metric=r["metric"],
            op=r["op"],
            threshold=r["threshold"],
            severity=r.get("severity", "info"),
            title=r.get("title", r["code"]),
            message=r.get("message", ""),
        ))
    return rules


def evaluate_sample(sample: Dict[str, Any], rules: List[Rule]) -> List[Dict[str, Any]]:
    alerts = []
    for r in rules:
        if not r.enabled:
            continue
        domain_data = sample.get(r.domain, {})
        if r.metric not in domain_data:
            continue
        value = domain_data[r.metric]
        if value is None:
            continue
        try:
            hit = _eval_op(float(value), r.op, r.threshold)
        except Exception:
            continue
        if hit:
            alerts.append({
                "code": r.code,
                "severity": r.severity,
                "title": r.title,
                "message": r.message,
                "metric": r.metric,
                "value": value,
                "threshold": str(r.threshold),
            })
    return alerts
