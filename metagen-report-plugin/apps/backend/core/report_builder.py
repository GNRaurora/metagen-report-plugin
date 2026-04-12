from __future__ import annotations
from pathlib import Path
from datetime import datetime
import shutil
import subprocess
from jinja2 import Environment, FileSystemLoader
import markdown as md


def build_markdown(report_payload: dict, template_path: str) -> str:
    p = Path(template_path)
    env = Environment(loader=FileSystemLoader(str(p.parent)), autoescape=False)
    tpl = env.get_template(p.name)
    return tpl.render(**report_payload)


def _build_html_document(markdown_text: str) -> str:
    body = md.markdown(markdown_text)
    return f"""<!doctype html>
<html lang=\"zh-CN\">
<head>
  <meta charset=\"utf-8\" />
  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />
  <title>宏基因组分析报告</title>
  <style>
    body {{ font-family: Arial, Helvetica, sans-serif; margin: 28px; line-height: 1.6; color: #222; }}
    h1, h2, h3 {{ color: #1f3a5f; }}
    ul {{ margin-top: 6px; }}
    code {{ background: #f2f2f2; padding: 2px 4px; }}
  </style>
</head>
<body>
{body}
</body>
</html>
"""


def _weasyprint_import_error() -> str | None:
    try:
        from weasyprint import HTML  # type: ignore  # noqa: F401
        return None
    except Exception as e:
        return str(e)


def _html_to_pdf_with_weasyprint(html: str, pdf_path: Path) -> bool:
    err = _weasyprint_import_error()
    if err is not None:
        return False

    from weasyprint import HTML  # type: ignore
    HTML(string=html).write_pdf(str(pdf_path))
    return True


def _html_to_pdf_with_wkhtmltopdf(html_path: Path, pdf_path: Path) -> bool:
    binary = shutil.which("wkhtmltopdf")
    if not binary:
        return False

    subprocess.run(
        [binary, "--encoding", "utf-8", str(html_path), str(pdf_path)],
        check=True,
        capture_output=True,
        text=True,
    )
    return True


def detect_pdf_engines() -> dict:
    weasy_err = _weasyprint_import_error()
    wkhtml_path = shutil.which("wkhtmltopdf")

    return {
        "weasyprint": {
            "available": weasy_err is None,
            "error": weasy_err,
        },
        "wkhtmltopdf": {
            "available": wkhtml_path is not None,
            "path": wkhtml_path,
        },
    }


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

    html = _build_html_document(markdown_text)

    if fmt == "html":
        out = base.with_suffix(".html")
        out.write_text(html, encoding="utf-8")
        return str(out)

    if fmt == "pdf":
        html_path = base.with_suffix(".html")
        pdf_path = base.with_suffix(".pdf")
        html_path.write_text(html, encoding="utf-8")

        # 优先 WeasyPrint；若不可用则尝试 wkhtmltopdf
        if _html_to_pdf_with_weasyprint(html, pdf_path) or _html_to_pdf_with_wkhtmltopdf(html_path, pdf_path):
            return str(pdf_path)

        raise RuntimeError(
            "PDF 导出失败：未检测到可用引擎。请安装 weasyprint（Python包）或 wkhtmltopdf（二进制）。"
        )

    raise ValueError(f"Unsupported format: {fmt}")
