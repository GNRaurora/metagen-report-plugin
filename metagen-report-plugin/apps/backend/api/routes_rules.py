from __future__ import annotations
from pathlib import Path
from typing import Any, Dict
from fastapi import APIRouter
from pydantic import BaseModel
from apps.backend.core.interpreter import enrich_alert, interpret_report
from apps.backend.core.rule_engine import load_rules, evaluate_sample
from apps.backend.core.schema import Evidence, validate_report_payload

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
        alerts = [enrich_alert(alert, s) for alert in evaluate_sample(s, rules)]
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
    interpreted = interpret_report(report)

    evidence = list(interpreted.get("evidence", []))
    for sample in interpreted.get("samples", []):
        if not isinstance(sample, dict):
            continue
        for index, alert in enumerate(sample.get("alerts", []), start=1):
            if not isinstance(alert, dict):
                continue
            evidence_id = alert.get("evidence_id") or f"{sample.get('sample_id', 'sample')}-{alert.get('code', 'rule')}-{index}"
            alert["evidence_id"] = evidence_id
            domain = next((rule.domain for rule in rules if rule.code == alert.get("code")), None)
            metric = alert.get("metric")
            evidence.append(
                Evidence(
                    evidence_id=evidence_id,
                    conclusion_id=alert.get("code"),
                    sample_id=sample.get("sample_id"),
                    metric=f"{domain}.{metric}" if domain and metric else metric,
                    value=alert.get("value"),
                    threshold=alert.get("threshold"),
                    rule_code=alert.get("code"),
                    source="rules.v1.yaml",
                    analysis_run_id=(sample.get("analysis_runs") or [{}])[0].get("run_id"),
                ).model_dump(mode="json", exclude_none=False)
            )
    interpreted["evidence"] = evidence
    try:
        return validate_report_payload(interpreted)
    except Exception:
        return interpreted
