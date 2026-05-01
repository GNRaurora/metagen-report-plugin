import json
from pathlib import Path
from apps.backend.core.parser_fastp import parse_fastp
from apps.backend.core.parser_metabat2 import parse_metabat2_tsv
from apps.backend.core.parser_kraken2 import parse_kraken2_report
from apps.backend.core.rule_engine import load_rules, evaluate_sample
from apps.backend.core.report_builder import export_report
from datetime import datetime

root = Path('.').resolve()
fastp = json.loads((root/'examples'/'sample_fastp.json').read_text(encoding='utf-8'))
metabat = (root/'examples'/'sample_metabat2.tsv').read_text(encoding='utf-8')
kraken = (root/'examples'/'sample_kraken2.report').read_text(encoding='utf-8')

sample = {
  'sample_id':'S1',
  'qc': parse_fastp(fastp),
  'assembly': {'contig_count': 24567, 'total_length': 189000000, 'n50': 9000, 'max_contig': 201234},
  'binning': {'tool':'MetaBAT2', **parse_metabat2_tsv(metabat)},
  'taxonomy': {'tool':'Kraken2', **parse_kraken2_report(kraken)},
  'alerts': []
}

rules = load_rules(root/'apps'/'backend'/'rules'/'rules.v1.yaml')
sample['alerts'] = evaluate_sample(sample, rules)
report = {
  'project_id':'proj_001',
  'generated_at': datetime.now().isoformat(),
  'samples':[sample],
  'summary': {
    'sample_count':1,
    'alert_count': len(sample['alerts']),
    'severe_alert_count': sum(1 for a in sample['alerts'] if a['severity']=='critical'),
    'avg_q30_rate': sample['qc'].get('q30_rate'),
    'avg_classified_rate': sample['taxonomy'].get('classified_rate'),
    'best_q30_sample_id': sample['sample_id'],
    'best_classified_sample_id': sample['sample_id'],
    'highest_hq_bins_sample_id': sample['sample_id'],
    'largest_assembly_sample_id': sample['sample_id']
  },
  'comparison': {
    'rows': [
      {
        'sample_id': sample['sample_id'],
        'q30_rate': sample['qc'].get('q30_rate'),
        'gc_content': sample['qc'].get('gc_content'),
        'classified_rate': sample['taxonomy'].get('classified_rate'),
        'high_quality_bins': sample['binning'].get('high_quality_bins'),
        'medium_quality_bins': sample['binning'].get('medium_quality_bins'),
        'n50': sample['assembly'].get('n50'),
        'total_length': sample['assembly'].get('total_length')
      }
    ]
  }
}

out = export_report(report, str(root/'apps'/'backend'/'templates'/'report_template.md.j2'), str(root/'output'/'reports'), 'md')
print('ok', out, 'alerts', len(sample['alerts']))
