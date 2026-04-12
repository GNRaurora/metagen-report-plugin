from pathlib import Path
root = Path(r"C:/Users/64983/.openclaw/workspace/metagen-report-plugin")
for rel in [
    'examples/sample_fastp.json',
    'examples/sample_metabat2.tsv',
    'examples/sample_kraken2.report',
    'apps/backend/rules/rules.v1.yaml',
    'apps/backend/templates/report_template.md.j2'
]:
    p = root / rel
    txt = p.read_text(encoding='utf-8-sig')
    p.write_text(txt, encoding='utf-8')
print('rewritten')
