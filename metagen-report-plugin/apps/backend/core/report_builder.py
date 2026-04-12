from __future__ import annotations
from pathlib import Path
from datetime import datetime
from jinja2 import Environment, FileSystemLoader
import markdown as md


def build_markdown(report_payload: dict, template_path: str) -> str:
    p = Path(template_path)
    env = Environment(loader=FileSystemLoader(str(p.parent)), autoescape=False)
    tpl = env.get_template(p.name)
    return tpl.render(**report_payload)


def export_report(report_payload: dict, template_path: str, output_dir: str, fmt: str = "md") -> str:
    output = Path(output_dir)
    output.mkdir(parents=True, exist_ok=True)

    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    base = output / f"metagen_report_{stamp}"

    markdown_text = build_markdown(report_payload, template_path)

    if fmt == "md":
        out = base.with_suffix(".md")
        out.write_text(markdown_text, encoding="utf-8")
        return str(out)

    if fmt == "html":
        html = md.markdown(markdown_text)
        out = base.with_suffix(".html")
        out.write_text(html, encoding="utf-8")
        return str(out)

    if fmt == "pdf":
        # MVP: 占位实现，先导出html并提示后续接入wkhtmltopdf/weasyprint
        html = md.markdown(markdown_text)
        out = base.with_suffix(".html")
        out.write_text(html, encoding="utf-8")
        return str(out)

    raise ValueError(f"Unsupported format: {fmt}")
