from __future__ import annotations
from pathlib import Path
from typing import Any, Dict
from fastapi import APIRouter
from pydantic import BaseModel
from apps.backend.core.rule_engine import load_rules, evaluate_sample

router = APIRouter()


class RulesRequest(BaseModel):
    report: Dict[str, Any]


@router.post("/rules/evaluate")
def evaluate(req: RulesRequest):
    report = req.report
    rules_path = Path(__file__).resolve().parents[1] / "rules" / "rules.v1.yaml"
    rules = load_rules(rules_path)

    total = 0
    severe = 0
    for s in report.get("samples", []):
        alerts = evaluate_sample(s, rules)
        s["alerts"] = alerts
        total += len(alerts)
        severe += sum(1 for a in alerts if a.get("severity") == "critical")

    summary = dict(report.get("summary", {}))
    summary.update(
        {
            "sample_count": len(report.get("samples", [])),
            "alert_count": total,
            "severe_alert_count": severe,
        }
    )
    report["summary"] = summary
    report["rules_version"] = "1.0"
    return report
