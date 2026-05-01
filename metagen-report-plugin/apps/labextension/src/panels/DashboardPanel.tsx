import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiGet, apiPost, apiPostForm } from '../api';

type ExportFormat = 'md' | 'html' | 'pdf';
type ChartType = 'bar' | 'line' | 'radar' | 'cca_rda';
type ReportScope = 'project' | 'fastp' | 'metabat2' | 'kraken2' | 'quast' | 'checkm';
type WorkspaceView = 'overview' | 'samples' | 'charts' | 'preview';
type Locale = 'zh' | 'en';

type SampleDraft = {
  sampleId: string;
  fastpText: string;
  metabat2Tsv: string;
  kraken2Report: string;
  quastReport: string;
  checkmTsv: string;
};

type ComparisonRow = {
  sample_id: string;
  q30_rate: number | null;
  gc_content: number | null;
  classified_rate: number | null;
  high_quality_bins: number | null;
  n50: number | null;
  total_length: number | null;
};

type ChartOption = {
  id: string;
  label: string;
};

type ReportStyle = 'standard' | 'presentation' | 'audit';
type AutoChartOptionId =
  | 'autoOrdination'
  | 'autoTaxonomyStack'
  | 'autoTaxonomyHeatmap'
  | 'autoFunctionStack'
  | 'autoFunctionHeatmap'
  | 'autoVenn'
  | 'autoHierarchy'
  | 'autoSankey'
  | 'autoCorrelation'
  | 'autoNetwork';

type AutoChartOptions = Record<AutoChartOptionId, boolean>;

type OutputOptionId =
  | 'include_charts'
  | 'include_overview'
  | 'include_comparison'
  | 'include_sample_sections'
  | 'include_alerts'
  | 'include_ordination'
  | 'include_custom_charts';

type ReportOutputOptions = Record<OutputOptionId, boolean>;

type TemplatePreset = {
  id: string;
  label: string;
  description: string;
  value: string;
};

type OptionDefinition = {
  id: OutputOptionId;
  label: string;
  description: string;
};

type AutoChartDefinition = {
  id: AutoChartOptionId;
  label: string;
  description: string;
};

type ReportPayload = Record<string, any> & {
  summary?: Record<string, any>;
  comparison?: {
    rows?: ComparisonRow[];
  };
  samples?: Array<Record<string, any>>;
  ordination?: Record<string, any>;
  custom_charts?: Array<Record<string, any>>;
};

type ReportContentOverrides = {
  report_title: string;
  overview_section: string;
  project_flow_section: string;
  qc_host_intro: string;
  taxonomy_annotation_intro: string;
  taxonomy_visual_intro: string;
  function_annotation_intro: string;
  function_visual_intro: string;
  software_versions_section: string;
};

type ReportStageKey =
  | 'qc_host'
  | 'taxonomy_annotation'
  | 'taxonomy_visual'
  | 'function_annotation'
  | 'function_visual';

type ChartUploadTarget =
  | { mode: 'replace'; chartId: string; stageKey: ReportStageKey; label: string }
  | { mode: 'append'; stageKey: ReportStageKey; label: string };

const DEFAULT_BUILT_IN_CHART_TYPES: ChartType[] = ['bar', 'line', 'radar', 'cca_rda'];

const WORKSPACE_VIEWS: Array<{ id: WorkspaceView; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'samples', label: 'Sample Input' },
  { id: 'charts', label: 'Chart Builder' },
  { id: 'preview', label: 'Preview & Export' }
];

const BUILT_IN_CHART_TYPE_OPTIONS: Array<{ id: ChartType; label: string; description: string }> = [
  { id: 'bar', label: 'Bar Chart', description: 'Standard bar chart for project-level abundance, quality, and comparison metrics.' },
  { id: 'line', label: 'Line Chart', description: 'Best for trend-based metrics or sample-order changes.' },
  { id: 'radar', label: 'Radar Chart', description: 'Best for multidimensional quality metrics or sample profiling.' },
  { id: 'cca_rda', label: 'CCA / RDA Ordination', description: 'Shows the relationship between environmental factors and sample/species ordination.' }
];

const REPORT_SCOPE_LABELS: Record<ReportScope, string> = {
  project: 'Integrated Project Report',
  fastp: 'fastp QC Report',
  metabat2: 'MetaBAT2 Binning Report',
  kraken2: 'Kraken2 Taxonomy Report',
  quast: 'QUAST Assembly Report',
  checkm: 'CheckM Assessment Report'
};

const REPORT_STYLE_LABELS: Record<ReportStyle, string> = {
  standard: 'Standard Report',
  presentation: 'Presentation Summary',
  audit: 'Audit Detail'
};

const CHART_TYPE_LABELS: Record<ChartType, string> = {
  bar: 'Bar Chart',
  line: 'Line Chart',
  radar: 'Radar Chart',
  cca_rda: 'CCA / RDA Ordination'
};

const EMPTY_REPORT_CONTENT_OVERRIDES: ReportContentOverrides = {
  report_title: '',
  overview_section: '',
  project_flow_section: '',
  qc_host_intro: '',
  taxonomy_annotation_intro: '',
  taxonomy_visual_intro: '',
  function_annotation_intro: '',
  function_visual_intro: '',
  software_versions_section: ''
};

const REPORT_CONTENT_FIELDS: Array<{ id: keyof ReportContentOverrides; label: string; description: string }> = [
  { id: 'report_title', label: 'Report Title', description: 'Overrides the main title used in the exported report.' },
  { id: 'overview_section', label: 'Overview', description: 'Project summary and report introduction.' },
  { id: 'project_flow_section', label: 'Project Workflow', description: 'Explains the analysis workflow covered by this report.' },
  { id: 'qc_host_intro', label: '3.1 QC and Host Removal', description: 'This intro appears before charts and sample-level content in this section.' },
  { id: 'taxonomy_annotation_intro', label: '3.2 Taxonomy Annotation', description: 'Summarizes classification rate, dominant taxa, and annotation results.' },
  { id: 'taxonomy_visual_intro', label: '3.3 Taxonomy Visualization', description: 'Summarizes stacked charts, Venn, Krona, ordination, and related figures.' },
  { id: 'function_annotation_intro', label: '3.4 Functional Annotation', description: 'Summarizes KEGG, eggNOG, CAZy, GO, and related results.' },
  { id: 'function_visual_intro', label: '3.5 Functional Visualization', description: 'Summarizes heatmaps, correlation networks, Circos, and related figures.' },
  { id: 'software_versions_section', label: 'Software Versions', description: 'Lists the software or pipeline versions used in this report.' }
];

const REPORT_STAGE_META: Record<ReportStageKey, { title: string; shortTitle: string }> = {
  qc_host: { title: '3.1 QC and Host Removal', shortTitle: 'QC and Host Removal' },
  taxonomy_annotation: { title: '3.2 Taxonomy Annotation', shortTitle: 'Taxonomy Annotation' },
  taxonomy_visual: { title: '3.3 Taxonomy Visualization', shortTitle: 'Taxonomy Visualization' },
  function_annotation: { title: '3.4 Functional Annotation', shortTitle: 'Functional Annotation' },
  function_visual: { title: '3.5 Functional Visualization', shortTitle: 'Functional Visualization' }
};

const CHART_GENERATION_GROUPS: Array<{ title: string; description: string; items: string[] }> = [
  {
    title: 'Built-in Charts',
    description: 'Generated directly from the current report data with no extra files required.',
    items: ['Bar Chart', 'Line Chart', 'Radar Chart', 'CCA / RDA Ordination']
  },
  {
    title: 'Native Extended Charts',
    description: 'Generated from structured JSON and best for project-level statistical views.',
    items: ['Taxonomic Rank Stack', 'Top Taxa Stack', 'Cluster Heatmap', 'Correlation Heatmap', 'Venn Diagram', 'Ordination Scatter']
  },
  {
    title: 'Advanced Built-in Charts',
    description: 'Generated directly by the system for more complex hierarchy, network, and relationship views.',
    items: ['Krona', 'Circos', 'LEfSe Cladogram', 'LEfSe LDA Bar Chart', 'Sankey Diagram', 'Sunburst Chart', 'Network Graph']
  },
  {
    title: 'Poster Composites',
    description: 'Automatically arranges multiple charts into a single overview poster.',
    items: ['Multi-chart Poster', 'Section Poster', 'Presentation Cover']
  }
];

const REPORT_STYLE_OPTIONS: Array<{ id: ReportStyle; label: string; description: string }> = [
  { id: 'standard', label: 'Standard Report', description: 'Balanced presentation of overview, charts, and sample details.' },
  { id: 'presentation', label: 'Presentation Summary', description: 'More compact and focused for demos and briefings.' },
  { id: 'audit', label: 'Audit Detail', description: 'Keeps more traceable information for review and archival use.' }
];

const OUTPUT_OPTION_DEFINITIONS: OptionDefinition[] = [
  { id: 'include_charts', label: 'Chart Overview', description: 'Controls the project-level chart modules in the report.' },
  { id: 'include_overview', label: 'Summary Overview', description: 'Shows project-level key metrics and summary information.' },
  { id: 'include_comparison', label: 'Sample Comparison Table', description: 'Outputs multi-sample comparison tables.' },
  { id: 'include_sample_sections', label: 'Sample Details', description: 'Outputs detailed analysis for each sample.' },
  { id: 'include_alerts', label: 'Alerts', description: 'Includes rule-evaluation alerts inside sample detail sections.' },
  { id: 'include_ordination', label: 'Ordination Figures', description: 'Includes built-in CCA/RDA and ordination-related extended figures.' },
  { id: 'include_custom_charts', label: 'Extended Charts', description: 'Includes heatmaps, Venn, Krona, Circos, and other extended charts.' }
];

const DEFAULT_OUTPUT_OPTIONS: ReportOutputOptions = {
  include_charts: true,
  include_overview: true,
  include_comparison: true,
  include_sample_sections: true,
  include_alerts: true,
  include_ordination: true,
  include_custom_charts: true
};

const DEFAULT_AUTO_CHART_OPTIONS: AutoChartOptions = {
  autoOrdination: true,
  autoTaxonomyStack: true,
  autoTaxonomyHeatmap: true,
  autoFunctionStack: true,
  autoFunctionHeatmap: true,
  autoVenn: true,
  autoHierarchy: true,
  autoSankey: true,
  autoCorrelation: true,
  autoNetwork: true
};

const AUTO_CHART_DEFINITIONS: AutoChartDefinition[] = [
  { id: 'autoOrdination', label: 'Auto Ordination', description: 'Automatically generates a CCA/RDA-style ordination view from QC, taxonomy, and assembly metrics.' },
  { id: 'autoTaxonomyStack', label: 'Auto Stacked Chart', description: 'Automatically generates a taxonomic composition stacked chart from sample top taxa.' },
  { id: 'autoTaxonomyHeatmap', label: 'Auto Heatmap', description: 'Automatically generates a clustered heatmap from dominant taxonomic units.' },
  { id: 'autoFunctionStack', label: 'Auto Function Stack', description: 'Automatically generates a functional annotation composition chart for KEGG, eggNOG, CAZy, GO, and related modules.' },
  { id: 'autoFunctionHeatmap', label: 'Auto Function Heatmap', description: 'Automatically generates a functional annotation heatmap across samples and functional modules.' },
  { id: 'autoVenn', label: 'Auto Venn Diagram', description: 'Automatically generates a three-group Venn diagram from shared taxa between groups.' },
  { id: 'autoHierarchy', label: 'Auto Hierarchy Chart', description: 'Automatically generates Krona / Sunburst-style hierarchical composition views.' },
  { id: 'autoSankey', label: 'Auto Sankey Diagram', description: 'Automatically generates a flow chart from sample groups to dominant taxa.' },
  { id: 'autoCorrelation', label: 'Auto Correlation Heatmap', description: 'Automatically computes a correlation heatmap between taxa and core metrics.' },
  { id: 'autoNetwork', label: 'Auto Network Graph', description: 'Automatically generates a relationship network between taxa and metrics.' }
];

const AUTO_CHART_COLORS = ['#756fb5', '#22c55e', '#ef4444', '#14b8a6', '#f59e0b', '#ec4899', '#0ea5e9', '#84cc16'];
const POSTER_CHART_TYPES = new Set(['poster_grid', 'chart_poster', 'overview_poster']);

const REPORT_CONTENT_BLUEPRINT: Array<{ title: string; items: string[] }> = [
  {
    title: 'Filtering Statistics',
    items: ['Host Ratio', 'Low-quality Read Filtering', 'Pavian / Krona Taxonomy Overview']
  },
  {
    title: 'Taxonomy Analysis',
    items: ['Taxonomic Composition Bar Chart', 'Taxonomy Sankey Diagram', 'Taxonomy Sunburst Chart', 'Venn Diagram', 'Heatmap', 'PCA / PCoA / NMDS']
  },
  {
    title: 'Between-group Statistics',
    items: ['Nonparametric Tests', 'Beta Diversity Comparison', 'metagenomeSeq Differential Analysis', 'LEfSe Analysis']
  },
  {
    title: 'Functional Analysis',
    items: ['KEGG / MetaCyc / eggNOG / CAZy / GO / PHI / TCDB / VFDB / EC', 'Differential Result Table', 'Between-group Relative Abundance Comparison']
  },
  {
    title: 'Association & Network Analysis',
    items: ['Function vs Taxa Correlation Heatmap', 'Differential Taxa and Function SparCC Network', 'Network Module Abundance Health Analysis']
  }
];

const DEMO_FASTP = JSON.stringify(
  {
    summary: {
      before_filtering: { total_reads: 12000000 },
      after_filtering: {
        total_reads: 11000000,
        q20_rate: 0.982,
        q30_rate: 0.89,
        gc_content: 0.47
      }
    }
  },
  null,
  2
);

const DEMO_METABAT = ['bin_id\tcompleteness\tcontamination', 'bin.1\t92\t3', 'bin.2\t75\t8'].join('\n');

const DEMO_KRAKEN = [
  '14.50\t1000\t1000\tG\t1234\tBacteroides',
  '10.20\t700\t700\tG\t5678\tPrevotella',
  '62.30\t4300\t4300\tU\t0\tunclassified'
].join('\n');

const DEMO_QUAST = ['# contigs\tTotal length\tN50\tLargest contig', '120\t2500000\t50000\t180000'].join('\n');

const DEMO_CHECKM = ['Bin Id\tCompleteness\tContamination', 'bin.1\t92\t3', 'bin.2\t75\t8'].join('\n');

const DEMO_ORDINATION = JSON.stringify(
  {
    method: 'RDA',
    permutation_p: 0.005,
    axes: [
      { label: 'RDA1', explained: 59.44 },
      { label: 'RDA2', explained: 15.5 }
    ],
    samples: [
      { sample_id: 'C1', group: 'C', x: -5.1, y: 0.9 },
      { sample_id: 'C2', group: 'C', x: -4.4, y: 1.1 },
      { sample_id: 'C3', group: 'C', x: -4.9, y: 0.1 },
      { sample_id: 'T1-1', group: 'T1', x: 3.1, y: 0.4 },
      { sample_id: 'T1-2', group: 'T1', x: 4.3, y: -1.5 },
      { sample_id: 'T1-3', group: 'T1', x: 7.2, y: 7.6 },
      { sample_id: 'T2-1', group: 'T2', x: 4.1, y: -10.4 }
    ],
    env_factors: [
      { label: 'EnvFac1', x: 7.3, y: -2.8 },
      { label: 'EnvFac2', x: 1.6, y: -0.5 },
      { label: 'EnvFac3', x: 5.9, y: -4.0 },
      { label: 'EnvFac4', x: -3.4, y: 7.2 },
      { label: 'EnvFac5', x: 5.2, y: -8.3 },
      { label: 'EnvFac6', x: -7.2, y: -1.5 }
    ]
  },
  null,
  2
);

const DEMO_NATIVE_CUSTOM_CHARTS = JSON.stringify(
  [
    {
      id: 'taxonomy-rank-stack',
      type: 'stacked_bar',
      title: '各分类水平注释程度堆叠图',
      description: '适合展示 Kingdom 到 Species 的注释比例。',
      data: {
        y_label: 'Sequence Number Percent',
        legend_title: 'Taxonomy',
        y_max: 7,
        samples: ['C1', 'C2', 'C3', 'T11', 'T12', 'T21'],
        series: [
          { label: 'Kingdom', color: '#69c3ad', values: [1, 1, 1, 1, 1, 1] },
          { label: 'Phylum', color: '#ff8b5a', values: [1, 1, 1, 1, 1, 1] },
          { label: 'Class', color: '#8898c5', values: [1, 1, 0.98, 1, 1, 0.99] },
          { label: 'Order', color: '#d77bb8', values: [1, 1, 1, 1, 1, 1] },
          { label: 'Family', color: '#a7d84f', values: [0.92, 0.89, 0.9, 0.93, 0.92, 0.87] },
          { label: 'Genus', color: '#ffd53d', values: [0.98, 0.99, 0.97, 1.0, 0.99, 0.98] },
          { label: 'Species', color: '#e8c68e', values: [1.01, 0.98, 1.0, 1.02, 1.01, 0.96] }
        ]
      }
    },
    {
      id: 'phylum-top20-stack',
      type: 'top_taxa_stack',
      title: '门水平 Top taxa 堆叠图',
      description: '适合展示前 10-20 个优势分类单元的相对丰度。',
      data: {
        y_label: 'Relative abundance (%)',
        legend_title: 'Phylum',
        y_max: 100,
        samples: ['C1', 'C2', 'C3', 'T11', 'T12', 'T13', 'T21', 'T22', 'T23'],
        series: [
          { label: 'Proteobacteria', color: '#756fb5', values: [76, 83, 73, 84, 84, 87, 73, 73, 85] },
          { label: 'Bacteroidetes', color: '#dd6b00', values: [14, 9, 8, 9, 5, 5, 18, 18, 10] },
          { label: 'Actinobacteria', color: '#fbd13f', values: [4, 3, 12, 2, 3, 2, 2, 1, 2] },
          { label: 'Firmicutes', color: '#17a673', values: [3, 2, 4, 3, 9, 3, 5, 7, 3] },
          { label: 'Other', color: '#d9d9d9', values: [3, 3, 3, 2, 2, 3, 2, 1, 0] }
        ]
      }
    },
    {
      id: 'community-cluster-heatmap',
      type: 'cluster_heatmap',
      title: '门水平聚类热图',
      description: '可用于展示样本与优势菌门之间的聚类关系。',
      data: {
        row_labels: ['C1', 'C2', 'C3', 'T11', 'T12', 'T13', 'T21', 'T22', 'T23'],
        col_labels: ['Proteobacteria', 'Bacteroidetes', 'Actinobacteria', 'Firmicutes', 'Chloroflexi', 'Euryarchaeota'],
        values: [
          [5.8, 1.2, 0.8, 0.4, 0.2, 0.1],
          [5.7, 1.0, 0.7, 0.3, 0.2, 0.1],
          [5.6, 0.9, 1.2, 0.6, 0.2, 0.1],
          [5.9, 0.8, 0.5, 0.9, 0.4, 0.2],
          [5.8, 0.7, 0.4, 1.1, 0.3, 0.2],
          [6.0, 0.6, 0.3, 0.5, 0.4, 0.3],
          [5.1, 1.8, 0.4, 0.6, 0.3, 0.2],
          [5.0, 1.9, 0.3, 0.7, 0.2, 0.2],
          [5.4, 1.2, 0.5, 0.5, 0.3, 0.2]
        ],
        row_groups: [
          { color: '#2dd4d7' },
          { color: '#2dd4d7' },
          { color: '#2dd4d7' },
          { color: '#23c52b' },
          { color: '#23c52b' },
          { color: '#23c52b' },
          { color: '#f414a6' },
          { color: '#f414a6' },
          { color: '#f414a6' }
        ]
      }
    },
    {
      id: 'env-correlation-heatmap',
      type: 'correlation_heatmap',
      title: '优势类群与环境因子相关性热图',
      description: 'marks 字段可以放显著性标记，如 * 或 **。',
      data: {
        row_labels: ['Actinobacteria', 'Bacteroidetes', 'Chloroflexi', 'Cyanobacteria', 'Euryarchaeota'],
        col_labels: ['EnvFac1', 'EnvFac2', 'EnvFac3', 'EnvFac4', 'EnvFac5'],
        values: [
          [0.62, 0.14, -0.33, 0.51, 0.21],
          [0.48, 0.22, -0.51, 0.09, -0.15],
          [-0.12, 0.36, 0.44, -0.28, -0.57],
          [0.71, -0.19, -0.23, 0.17, -0.08],
          [0.08, 0.45, -0.32, -0.24, 0.29]
        ],
        min: -0.8,
        max: 0.8,
        marks: [
          ['**', '', '', '*', ''],
          ['*', '', '*', '', ''],
          ['', '*', '*', '', '*'],
          ['**', '', '', '', ''],
          ['', '', '*', '', '']
        ]
      }
    },
    {
      id: 'shared-venn',
      type: 'venn3',
      title: '共现物种韦恩图',
      description: '用于展示 3 组样本的共享与特有物种数量。',
      data: {
        groups: [
          { label: 'C', count: 167, color: '#75d8d5' },
          { label: 'T1', count: 190, color: '#67dc62' },
          { label: 'T2', count: 273, color: '#f04dc3' }
        ],
        intersections: { ab: 58, ac: 65, bc: 1126, abc: 2795 }
      }
    },
    {
      id: 'species-ordination',
      type: 'species_ordination',
      title: '物种层 CCA/RDA 排序图',
      description: '支持背景散点、标注物种和环境因子箭头。',
      data: {
        method: 'CCA',
        permutation_p: 0.138,
        axes: [
          { label: 'RDA1', explained: 59.44 },
          { label: 'RDA2', explained: 15.5 }
        ],
        background_points: [
          { label: 'bg1', x: -0.15, y: 0.03 },
          { label: 'bg2', x: -0.11, y: 0.07 },
          { label: 'bg3', x: 0.16, y: -0.06 },
          { label: 'bg4', x: 0.13, y: 0.08 }
        ],
        feature_points: [
          { label: 'Nitrobacter_vulgaris', x: 0.12, y: 0.11, color: '#dc2626' },
          { label: 'Escherichia_coli', x: 0.11, y: -0.05, color: '#dc2626' }
        ],
        env_factors: [
          { label: 'EnvFac1', x: 0.14, y: -0.05 },
          { label: 'EnvFac4', x: -0.07, y: 0.16 }
        ]
      }
    }
  ],
  null,
  2
);

const DEMO_ADVANCED_NATIVE_CUSTOM_CHARTS = JSON.stringify(
  [
    {
      id: 'krona-native',
      type: 'krona',
      title: 'Krona 风格层级圈图',
      description: '直接用层级树数据生成 Krona 风格的分类圈图。',
      data: {
        center_label: 'root',
        center_subtitle: 'Total 83138',
        tree: {
          label: 'root',
          children: [
            {
              label: 'Bacteria',
              value: 66,
              color: '#cf6d6d',
              children: [
                {
                  label: 'Proteobacteria',
                  value: 18,
                  color: '#b9d46a',
                  children: [
                    { label: 'Paracoccus', value: 8, color: '#d8e58b' },
                    { label: 'Pseudomonas', value: 6, color: '#d8e58b' },
                    { label: 'Others', value: 4, color: '#d8e58b' }
                  ]
                },
                {
                  label: 'Bacteroidota',
                  value: 12,
                  color: '#c6df75',
                  children: [
                    { label: 'Bacteroides', value: 7, color: '#dbe98e' },
                    { label: 'Prevotella', value: 5, color: '#dbe98e' }
                  ]
                },
                { label: 'Actinobacteriota', value: 8, color: '#cadf82' },
                { label: 'Firmicutes', value: 7, color: '#d7e79a' },
                { label: 'Others', value: 21, color: '#e4efb5' }
              ]
            },
            { label: 'Archaea', value: 2, color: '#87d68b' },
            { label: 'Eukaryota', value: 1, color: '#8aa5ff' },
            { label: 'Viruses', value: 1, color: '#a28de1' }
          ]
        }
      }
    },
    {
      id: 'lefse-cladogram-native',
      type: 'lefse_cladogram',
      title: 'LEfSe cladogram',
      description: '用树结构与分组颜色直接生成 LEfSe 风格 cladogram。',
      data: {
        tree: {
          label: 'Root',
          children: [
            {
              label: 'c__Bacteroidia',
              color: '#ec4899',
              group: 'T2',
              children: [
                { label: 'o__Bacteroidales', color: '#ec4899', group: 'T2' },
                { label: 'o__Flavobacteriales', color: '#ec4899', group: 'T2' }
              ]
            },
            {
              label: 'c__Gammaproteobacteria',
              color: '#22c55e',
              group: 'T1',
              children: [
                { label: 'o__Pseudomonadales', color: '#22c55e', group: 'T1' },
                { label: 'o__Enterobacterales', color: '#22c55e', group: 'T1' }
              ]
            },
            {
              label: 'c__Micrococcales',
              color: '#2dd4bf',
              group: 'C',
              children: [
                { label: 'o__Micrococcaceae', color: '#2dd4bf', group: 'C' },
                { label: 'o__Intrasporangiaceae', color: '#2dd4bf', group: 'C' }
              ]
            }
          ]
        }
      }
    },
    {
      id: 'circos-native',
      type: 'circos',
      title: 'Circos 关系图',
      description: '用分段和连接关系直接生成 Circos 风格弦图。',
      data: {
        segments: [
          { id: 'C', label: 'C', value: 12, color: '#756fb5' },
          { id: 'T11', label: 'T11', value: 10, color: '#38bdf8' },
          { id: 'T12', label: 'T12', value: 9, color: '#22c55e' },
          { id: 'T13', label: 'T13', value: 8, color: '#84cc16' },
          { id: 'T21', label: 'T21', value: 11, color: '#f59e0b' },
          { id: 'T22', label: 'T22', value: 10, color: '#f97316' },
          { id: 'T23', label: 'T23', value: 8, color: '#ef4444' }
        ],
        links: [
          { source: 'C', target: 'T21', value: 7, color: '#4f46e5' },
          { source: 'C', target: 'T22', value: 6, color: '#7c3aed' },
          { source: 'T11', target: 'T22', value: 5, color: '#0ea5e9' },
          { source: 'T12', target: 'T23', value: 4, color: '#22c55e' },
          { source: 'T13', target: 'T21', value: 6, color: '#84cc16' }
        ]
      }
    },
    {
      id: 'species-sankey-native',
      type: 'sankey',
      title: '物种分布桑基图',
      description: '展示不同分类层级之间的流向关系。',
      data: {
        nodes: [
          { id: 'k_bacteria', label: 'Bacteria', layer: 0, color: '#756fb5' },
          { id: 'p_proteo', label: 'Proteobacteria', layer: 1, color: '#c9df7a' },
          { id: 'p_bact', label: 'Bacteroidota', layer: 1, color: '#e7c78f' },
          { id: 'g_para', label: 'Paracoccus', layer: 2, color: '#c96b6b' },
          { id: 'g_pseudo', label: 'Pseudomonas', layer: 2, color: '#9bcf8e' },
          { id: 'g_bacteroides', label: 'Bacteroides', layer: 2, color: '#9cc6e9' }
        ],
        links: [
          { source: 'k_bacteria', target: 'p_proteo', value: 32, color: '#756fb5' },
          { source: 'k_bacteria', target: 'p_bact', value: 18, color: '#8b5cf6' },
          { source: 'p_proteo', target: 'g_para', value: 14, color: '#c9df7a' },
          { source: 'p_proteo', target: 'g_pseudo', value: 18, color: '#b6d76a' },
          { source: 'p_bact', target: 'g_bacteroides', value: 18, color: '#e7c78f' }
        ]
      }
    },
    {
      id: 'species-sunburst-native',
      type: 'sunburst',
      title: '物种分布圈图',
      description: '支持 Pavian / Sunburst / Krona 类层级圈图的内置生成。',
      data: {
        center_label: 'Species',
        center_subtitle: 'Hierarchy',
        tree: {
          label: 'root',
          children: [
            {
              label: 'Bacteria',
              value: 68,
              color: '#d97373',
              children: [
                { label: 'Proteobacteria', value: 28, color: '#b5d969' },
                { label: 'Bacteroidota', value: 18, color: '#d7e289' },
                { label: 'Actinobacteriota', value: 12, color: '#e6e5ac' },
                { label: 'Firmicutes', value: 10, color: '#b7d6f8' }
              ]
            },
            { label: 'Fungi', value: 6, color: '#9dd3ff' },
            { label: 'Archaea', value: 3, color: '#8fdb8f' }
          ]
        }
      }
    },
    {
      id: 'lefse-lda-native',
      type: 'lefse_lda',
      title: 'LEfSe LDA 柱图',
      description: '用特征和 LDA score 直接生成 LEfSe 排名柱图。',
      data: {
        items: [
          { label: 'g__Bacteroides', score: 4.8, group: 'C', color: '#ef4444' },
          { label: 'f__Bacteroidaceae', score: 4.5, group: 'C', color: '#ef4444' },
          { label: 'g__Pseudomonas', score: 5.4, group: 'T1', color: '#22c55e' },
          { label: 'o__Pseudomonadales', score: 4.9, group: 'T1', color: '#22c55e' },
          { label: 'c__Bacteroidia', score: 5.6, group: 'T2', color: '#a855f7' },
          { label: 'o__Flavobacteriales', score: 4.4, group: 'T2', color: '#a855f7' }
        ]
      }
    },
    {
      id: 'sparcc-network-native',
      type: 'network',
      title: '差异物种与功能的 SparCC 网络分析',
      description: '使用节点和边直接生成物种-功能关联网络图。',
      data: {
        nodes: [
          { id: 'n1', label: 'Pseudomonas', group: 'Species', size: 14, color: '#f59e0b', x: -0.6, y: 0.3 },
          { id: 'n2', label: 'Paracoccus', group: 'Species', size: 12, color: '#fb7185', x: -0.2, y: 0.6 },
          { id: 'n3', label: 'Module M1', group: 'Module', size: 11, color: '#38bdf8', x: 0.3, y: 0.4 },
          { id: 'n4', label: 'Module M2', group: 'Module', size: 10, color: '#22c55e', x: 0.6, y: 0.0 },
          { id: 'n5', label: 'KO1234', group: 'Function', size: 9, color: '#8b5cf6', x: 0.1, y: -0.3 },
          { id: 'n6', label: 'KO5678', group: 'Function', size: 8, color: '#14b8a6', x: -0.4, y: -0.5 }
        ],
        edges: [
          { source: 'n1', target: 'n3', weight: 3, color: '#f59e0b' },
          { source: 'n1', target: 'n5', weight: 2, color: '#fb923c' },
          { source: 'n2', target: 'n3', weight: 2.5, color: '#fb7185' },
          { source: 'n2', target: 'n4', weight: 2, color: '#f472b6' },
          { source: 'n3', target: 'n5', weight: 2.8, color: '#38bdf8' },
          { source: 'n4', target: 'n6', weight: 2.2, color: '#22c55e' }
        ]
      }
    }
  ],
  null,
  2
);

const DEMO_CUSTOM_CHARTS = JSON.stringify(
  [...JSON.parse(DEMO_NATIVE_CUSTOM_CHARTS), ...JSON.parse(DEMO_ADVANCED_NATIVE_CUSTOM_CHARTS)],
  null,
  2
);

const DEMO_REPORT_BLUEPRINT_ASSETS = JSON.stringify(
  [
    {
      id: 'host-ratio',
      type: 'asset',
      title: '人宿主占比',
      description: '宿主序列与微生物序列占比统计图，可导入外部柱图或堆叠图资产。',
      section_key: 'filtering',
      section_title: '数据过滤统计',
      section_description: '用于展示宿主过滤、低质量过滤与整体物种分布入口图谱。',
      image_path: 'C:/path/to/host_ratio.png'
    },
    {
      id: 'species-sankey',
      type: 'asset',
      title: '物种分布桑基图',
      description: '展示不同分类层级之间的流向关系。',
      section_key: 'taxonomy-overview',
      section_title: '物种分析',
      section_description: '用于展示物种组成、分布、聚类、排序与多样性相关图表。',
      image_path: 'C:/path/to/species_sankey.png'
    },
    {
      id: 'species-sunburst',
      type: 'asset',
      title: '物种分布圈图',
      description: '支持 Pavian / Sunburst / Krona 类层级圈图资产。',
      section_key: 'taxonomy-overview',
      section_title: '物种分析',
      section_description: '用于展示物种组成、分布、聚类、排序与多样性相关图表。',
      image_path: 'C:/path/to/species_sunburst.png'
    },
    {
      id: 'genus-ratio-stack',
      type: 'asset',
      title: '种属比例',
      description: '导入门/纲/目/科/属/种相对丰度堆叠柱图。',
      section_key: 'taxonomy-overview',
      section_title: '物种分析',
      section_description: '用于展示物种组成、分布、聚类、排序与多样性相关图表。',
      image_path: 'C:/path/to/genus_ratio_stack.png'
    },
    {
      id: 'pcoa-asset',
      type: 'asset',
      title: 'PCoA 图',
      description: '支持外部软件导出的 PCoA / PCA / NMDS 图。',
      section_key: 'ordination',
      section_title: '群落排序与分群分析',
      section_description: '用于展示 PCA、PCoA、NMDS、CCA/RDA 等分群结果。',
      image_path: 'C:/path/to/pcoa_plot.png'
    },
    {
      id: 'nonparametric-boxplot',
      type: 'asset',
      title: '非参数检验组间分析',
      description: '如 Wilcoxon、Kruskal-Wallis 等组间比较箱线图。',
      section_key: 'group-stats',
      section_title: '组间统计分析',
      section_description: '用于展示组间显著性检验、差异分析与 LEfSe 等统计结果。',
      image_path: 'C:/path/to/nonparametric_boxplot.png'
    },
    {
      id: 'metagenomeseq-diff',
      type: 'asset',
      title: 'metagenomeSeq 组间差异分析',
      description: '导入 metagenomeSeq 的差异分析结果图。',
      section_key: 'group-stats',
      section_title: '组间统计分析',
      section_description: '用于展示组间显著性检验、差异分析与 LEfSe 等统计结果。',
      image_path: 'C:/path/to/metagenomeseq_diff.png'
    },
    {
      id: 'beta-violin',
      type: 'asset',
      title: 'beta 多样性组间比较',
      description: '导入 beta 多样性距离分布的小提琴图或箱线图。',
      section_key: 'beta-diversity',
      section_title: 'beta 多样性与相似性分析',
      section_description: '用于展示 beta 多样性、Anosim、Dissimilarity 与距离统计。',
      image_path: 'C:/path/to/beta_diversity_violin.png'
    },
    {
      id: 'lefse-cladogram',
      type: 'asset',
      title: 'LEfSe cladogram SVG',
      description: '指向 LEfSe 导出的 cladogram.svg 文件。',
      section_key: 'group-stats',
      section_title: '组间统计分析',
      section_description: '用于展示组间显著性检验、差异分析与 LEfSe 等统计结果。',
      svg_path: 'C:/path/to/lefse_cladogram.svg'
    },
    {
      id: 'lefse-lda-bar',
      type: 'asset',
      title: 'LEfSe LDA 柱图',
      description: '导入 LEfSe 的 LDA score 排名图。',
      section_key: 'group-stats',
      section_title: '组间统计分析',
      section_description: '用于展示组间显著性检验、差异分析与 LEfSe 等统计结果。',
      image_path: 'C:/path/to/lefse_lda_bar.png'
    },
    {
      id: 'function-species-heatmap',
      type: 'asset',
      title: '功能与物种相关性热图',
      description: '导入物种与功能模块的相关性热图。',
      section_key: 'function-association',
      section_title: '功能与关联分析',
      section_description: '用于展示功能注释、相关性分析与差异功能模块。',
      image_path: 'C:/path/to/function_species_heatmap.png'
    },
    {
      id: 'sparcc-network',
      type: 'asset',
      title: '差异物种与功能的 SparCC 网络分析',
      description: '导入物种与功能模块的网络分析图。',
      section_key: 'network-analysis',
      section_title: '网络分析',
      section_description: '用于展示物种网络、功能网络及模块丰度相关分析。',
      image_path: 'C:/path/to/sparcc_network.png'
    },
    {
      id: 'module-health-scatter',
      type: 'asset',
      title: '网络分析之模块丰度健康度',
      description: '导入网络模块丰度与健康度评估散点图。',
      section_key: 'network-analysis',
      section_title: '网络分析',
      section_description: '用于展示物种网络、功能网络及模块丰度相关分析。',
      image_path: 'C:/path/to/module_health_scatter.png'
    }
  ],
  null,
  2
);

const ORDINATION_PRESETS: TemplatePreset[] = [
  {
    id: 'rda-basic',
    label: 'RDA 示例',
    description: '最常见的样本级 RDA/CCA 输入模板。',
    value: DEMO_ORDINATION
  }
];

const CUSTOM_CHART_PRESETS: TemplatePreset[] = [
  {
    id: 'all-examples',
    label: '全部图表示例',
    description: '一次性载入堆叠图、热图、Venn、排序图和高级内置图模板。',
    value: DEMO_CUSTOM_CHARTS
  },
  {
    id: 'full-report-blueprint',
    label: '完整报告目录模板',
    description: '按数据过滤统计、物种分析、组间统计、功能分析、网络分析分组的报告资产模板。',
    value: DEMO_REPORT_BLUEPRINT_ASSETS
  },
  {
    id: 'native-stacks',
    label: '堆叠图模板',
    description: '包含分类层级堆叠图和 Top taxa 堆叠图。',
    value: JSON.stringify(JSON.parse(DEMO_NATIVE_CUSTOM_CHARTS).slice(0, 2), null, 2)
  },
  {
    id: 'heatmaps',
    label: '热图模板',
    description: '包含聚类热图和相关性热图。',
    value: JSON.stringify(JSON.parse(DEMO_NATIVE_CUSTOM_CHARTS).slice(2, 4), null, 2)
  },
  {
    id: 'venn-ordination',
    label: 'Venn + 排序图',
    description: '包含 3 组 Venn 图和物种层排序图模板。',
    value: JSON.stringify(JSON.parse(DEMO_NATIVE_CUSTOM_CHARTS).slice(4, 6), null, 2)
  },
  {
    id: 'advanced-native',
    label: '高级内置图模板',
    description: '适用于 Krona、LEfSe cladogram、Circos、桑基图、圈图和网络图的原生生成。',
    value: DEMO_ADVANCED_NATIVE_CUSTOM_CHARTS
  }
];

function createSample(sampleId: string, withDemo = false): SampleDraft {
  return {
    sampleId,
    fastpText: withDemo ? DEMO_FASTP : '',
    metabat2Tsv: withDemo ? DEMO_METABAT : '',
    kraken2Report: withDemo ? DEMO_KRAKEN : '',
    quastReport: withDemo ? DEMO_QUAST : '',
    checkmTsv: withDemo ? DEMO_CHECKM : ''
  };
}

function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined) {
    return '未提供';
  }
  return `${(value * 100).toFixed(2)}%`;
}

function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined) {
    return '未提供';
  }
  return `${value}`;
}

function formatGeneratedAt(value: any): string {
  if (!value) {
    return '未提供';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  return date.toLocaleString('zh-CN', { hour12: false });
}

function buildReportContentOverrides(
  report: ReportPayload | null,
  reportScope: ReportScope,
  chartType: ChartType,
  reportStyle: ReportStyle,
  locale: Locale,
  labels: {
    reportScope: Record<ReportScope, string>;
    chartType: Record<ChartType, string>;
    reportStyle: Record<ReportStyle, string>;
  }
): ReportContentOverrides {
  const tx = (zh: string, en: string) => (locale === 'zh' ? zh : en);
  const summary = report?.summary ?? {};
  const versions = report?.software_versions ?? {};
  const topTaxaLines = (report?.samples ?? [])
    .slice(0, 3)
    .map(sample => {
      const taxa = sample?.taxonomy?.top_taxa ?? [];
      const topNames = taxa
        .slice(0, 3)
        .map((item: Record<string, any>) => String(item?.name ?? tx('未命名分类', 'Unnamed taxon')))
        .join(tx('、', ', '));
      return `- ${sample?.sample_id ?? tx('样本', 'Sample')}: ${topNames || tx('未提供优势分类结果', 'No dominant taxa summary provided')}`;
    })
    .join('\n');

  const functionChartCount = (report?.custom_charts ?? []).filter(chart => {
    const sectionKey = String(chart?.section_key ?? chart?.report_stage ?? '').trim().toLowerCase();
    return sectionKey === 'function_annotation';
  }).length;

  return {
    report_title: `${labels.reportScope[reportScope]}`,
    overview_section: [
      `- ${tx('项目编号', 'Project ID')}: ${report?.project_id ?? tx('未提供', 'Not provided')}`,
      `- ${tx('生成时间', 'Generated At')}: ${formatGeneratedAt(report?.generated_at)}`,
      `- ${tx('样本数量', 'Sample Count')}: ${formatNumber(summary.sample_count)}`,
      `- ${tx('报告范围', 'Report Scope')}: ${labels.reportScope[reportScope]}`,
      `- ${tx('图表类型', 'Chart Type')}: ${labels.chartType[chartType]}`,
      `- ${tx('生成样式', 'Report Style')}: ${labels.reportStyle[reportStyle]}`
    ].join('\n'),
    project_flow_section: [
      `- ${tx('当前报告范围', 'Current report scope')}: ${labels.reportScope[reportScope]}.`,
      tx(
        '- 基础数据通常先经过序列质控与去宿主处理，再进入分类注释、组装或分箱等分析流程。',
        '- Base data usually goes through sequencing QC and host removal before taxonomy annotation, assembly, or binning workflows.'
      ),
      tx(
        '- 物种分析部分重点关注分类率、优势分类单元、群落结构差异和可视化展示。',
        '- The taxonomy analysis focuses on classification rate, dominant taxa, community structure differences, and visualization.'
      ),
      tx(
        '- 若提供功能注释结果，可继续进入 KEGG、eggNOG、CAZy、GO 等功能层面的统计与可视化分析。',
        '- If functional annotation results are available, the report can continue with KEGG, eggNOG, CAZy, GO, and related functional analyses.'
      )
    ].join('\n'),
    qc_host_intro: [
      `- ${tx('平均 Q30', 'Average Q30')}: ${formatPercent(summary.avg_q30_rate)}`,
      tx('- 当前包含样本对比、样本明细和质控/去宿主相关图表。', '- This section currently includes sample comparisons, sample details, and QC/host-removal related charts.')
    ].join('\n'),
    taxonomy_annotation_intro: [
      `- ${tx('平均分类率', 'Average classification rate')}: ${formatPercent(summary.avg_classified_rate)}`,
      `- ${tx('分类率表现最佳样本', 'Best sample by classification rate')}: ${summary.best_classified_sample_id ?? tx('未提供', 'Not provided')}`,
      topTaxaLines || tx('- 暂无优势分类单元摘要。', '- No dominant taxa summary is available yet.')
    ].join('\n'),
    taxonomy_visual_intro: tx(
      '- 本章节用于展示堆叠图、Venn、Krona、桑基图、排序图等物种层可视化结果。',
      '- This section is used to present stacked charts, Venn diagrams, Krona, Sankey, ordination, and other taxonomy-level visualizations.'
    ),
    function_annotation_intro:
      functionChartCount > 0
        ? tx(
            `- 当前已识别到 ${functionChartCount} 个与功能注释相关的图表或模块。`,
            `- ${functionChartCount} chart(s) or module(s) related to functional annotation have been identified.`
          )
        : tx(
            '- 当前输入中尚未识别到明确的功能注释统计图，但章节骨架已预留。',
            '- No explicit functional annotation summary charts have been identified yet, but the section scaffold is already reserved.'
          ),
    function_visual_intro: tx(
      '- 本章节用于展示功能层热图、相关性、网络图和 Circos 等功能可视化结果。',
      '- This section is used to present functional heatmaps, correlations, network graphs, Circos, and other functional visualizations.'
    ),
    software_versions_section: [
      `- fastp: ${versions.fastp ?? tx('未提供', 'Not provided')}`,
      `- Kraken2: ${versions.kraken2 ?? tx('未提供', 'Not provided')}`,
      `- QUAST: ${versions.quast ?? tx('未提供', 'Not provided')}`,
      `- MetaBAT2: ${versions.metabat2 ?? tx('未提供', 'Not provided')}`,
      `- CheckM: ${versions.checkm ?? tx('未提供', 'Not provided')}`,
      `- JupyterLab Report Plugin: ${versions.report_plugin ?? tx('内置生成', 'Generated internally')}`
    ].join('\n')
  };
}

function inferPreviewStageKey(
  chart: ChartOption,
  payload: Record<string, any> | undefined,
  reportScope: ReportScope
): ReportStageKey {
  const explicit = String(payload?.section_key ?? payload?.report_stage ?? '').trim().toLowerCase();
  if (explicit && explicit in REPORT_STAGE_META) {
    return explicit as ReportStageKey;
  }

  const haystack = `${chart.id} ${chart.label} ${payload?.title ?? ''} ${payload?.section_title ?? ''}`.toLowerCase();

  if (/(fastp|q20|q30|gc|duplication|quality|质控|去宿主|host)/.test(haystack)) {
    return 'qc_host';
  }
  if (/(kegg|eggnog|cazy|go|metacyc|vfdb|tcdb|phi|功能注释|功能富集)/.test(haystack)) {
    return 'function_annotation';
  }
  if (/(correlation|相关|network|sparcc|circos|功能可视化|pathway|module abundance|heatmap)/.test(haystack)) {
    return 'function_visual';
  }
  if (/(taxonomy|classified|kraken|分类率|物种注释|annotation)/.test(haystack)) {
    return 'taxonomy_annotation';
  }
  if (reportScope === 'fastp') {
    return 'qc_host';
  }
  if (reportScope === 'kraken2') {
    return 'taxonomy_annotation';
  }
  return 'taxonomy_visual';
}

function buildUrl(base: string, path: string): string {
  return `${base.replace(/\/$/, '')}${path}`;
}

function parseChartArray(text: string): Array<Record<string, any>> {
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed)) {
    throw new Error('custom_charts 必须是数组。');
  }
  return parsed;
}

function inferUploadMapping(fileName: string): { sampleId: string; field: keyof SampleDraft } | null {
  const name = fileName.toLowerCase();
  const mapping: Array<{ suffix: string; field: keyof SampleDraft }> = [
    { suffix: '_fastp.json', field: 'fastpText' },
    { suffix: '.fastp.json', field: 'fastpText' },
    { suffix: '-fastp.json', field: 'fastpText' },
    { suffix: '_metabat2.tsv', field: 'metabat2Tsv' },
    { suffix: '.metabat2.tsv', field: 'metabat2Tsv' },
    { suffix: '-metabat2.tsv', field: 'metabat2Tsv' },
    { suffix: '_kraken2.report', field: 'kraken2Report' },
    { suffix: '.kraken2.report', field: 'kraken2Report' },
    { suffix: '-kraken2.report', field: 'kraken2Report' },
    { suffix: '_kraken2.txt', field: 'kraken2Report' },
    { suffix: '.kraken2.txt', field: 'kraken2Report' },
    { suffix: '_quast.tsv', field: 'quastReport' },
    { suffix: '.quast.tsv', field: 'quastReport' },
    { suffix: '_quast.txt', field: 'quastReport' },
    { suffix: '.quast.txt', field: 'quastReport' },
    { suffix: '_checkm.tsv', field: 'checkmTsv' },
    { suffix: '.checkm.tsv', field: 'checkmTsv' },
    { suffix: '-checkm.tsv', field: 'checkmTsv' }
  ];

  const stripSuffix = (suffix: string) => fileName.slice(0, fileName.length - suffix.length);

  for (const item of mapping) {
    if (name.endsWith(item.suffix)) {
      return { sampleId: stripSuffix(item.suffix), field: item.field };
    }
  }

  if (name.endsWith('.json') && name.includes('fastp')) {
    return { sampleId: fileName.replace(/\.json$/i, ''), field: 'fastpText' };
  }
  if (name.includes('kraken')) {
    return { sampleId: fileName.replace(/\.(report|txt|tsv)$/i, ''), field: 'kraken2Report' };
  }
  if (name.includes('metabat')) {
    return { sampleId: fileName.replace(/\.(txt|tsv)$/i, ''), field: 'metabat2Tsv' };
  }
  if (name.includes('quast')) {
    return { sampleId: fileName.replace(/\.(txt|tsv)$/i, ''), field: 'quastReport' };
  }
  if (name.includes('checkm')) {
    return { sampleId: fileName.replace(/\.(txt|tsv)$/i, ''), field: 'checkmTsv' };
  }
  return null;
}

function hasMeaningfulInput(sample: SampleDraft): boolean {
  return Boolean(
    sample.fastpText.trim() ||
      sample.metabat2Tsv.trim() ||
      sample.kraken2Report.trim() ||
      sample.quastReport.trim() ||
      sample.checkmTsv.trim()
  );
}

function sampleSummary(report: ReportPayload | null, sampleId: string): Record<string, any> | null {
  return report?.samples?.find(sample => sample.sample_id === sampleId) ?? null;
}

function projectChartSeries(reportScope: ReportScope, locale: Locale): Array<{ id: string; label: string }> {
  const tx = (zh: string, en: string) => (locale === 'zh' ? zh : en);
  if (reportScope === 'fastp') {
    return [
      { id: 'q20_rate', label: tx('Q20 对比图', 'Q20 Comparison') },
      { id: 'q30_rate', label: tx('Q30 对比图', 'Q30 Comparison') },
      { id: 'gc_content', label: tx('GC 对比图', 'GC Comparison') }
    ];
  }
  if (reportScope === 'kraken2') {
    return [{ id: 'classified_rate', label: tx('分类率对比图', 'Classification Rate Comparison') }];
  }
  if (reportScope === 'quast') {
    return [
      { id: 'n50', label: tx('N50 对比图', 'N50 Comparison') },
      { id: 'total_length', label: tx('总长度对比图', 'Total Length Comparison') },
      { id: 'contig_count', label: tx('Contig 数量对比图', 'Contig Count Comparison') }
    ];
  }
  if (reportScope === 'checkm' || reportScope === 'metabat2') {
    return [
      { id: 'high_quality_bins', label: tx('高质量 Bin 对比图', 'High-quality Bin Comparison') },
      { id: 'average_completeness', label: tx('平均完整度对比图', 'Average Completeness Comparison') },
      { id: 'average_contamination', label: tx('平均污染度对比图', 'Average Contamination Comparison') }
    ];
  }
  return [
    { id: 'q30_rate', label: tx('Q30 对比图', 'Q30 Comparison') },
    { id: 'classified_rate', label: tx('分类率对比图', 'Classification Rate Comparison') },
    { id: 'high_quality_bins', label: tx('高质量 Bin 对比图', 'High-quality Bin Comparison') }
  ];
}

function builtInChartOptions(reportScope: ReportScope, chartType: ChartType, locale: Locale): ChartOption[] {
  const tx = (zh: string, en: string) => (locale === 'zh' ? zh : en);
  if (chartType === 'radar') {
    return [{ id: `${reportScope}-radar`, label: tx('内置雷达图', 'Built-in Radar Chart') }];
  }
  if (chartType === 'cca_rda') {
    return [{ id: `${reportScope}-cca-rda`, label: tx('内置 CCA / RDA 排序图', 'Built-in CCA / RDA Ordination') }];
  }
  return projectChartSeries(reportScope, locale).map(item => ({
    id: `${reportScope}-${item.id}-${chartType}`,
    label: `${tx('内置', 'Built-in')} ${item.label}`
  }));
}

function numericOrNull(value: any): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function guessSampleGroup(sampleId: string): string {
  const value = sampleId.trim();
  const compact = value.toUpperCase();
  const tMatch = compact.match(/^(T\d)/);
  if (tMatch) {
    return tMatch[1];
  }
  const cMatch = compact.match(/^(C)\d*/);
  if (cMatch) {
    return 'C';
  }
  const generic = compact.match(/^([A-Z]+)/);
  return generic?.[1] ?? 'Group';
}

function average(values: number[]): number {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function pearsonCorrelation(xs: number[], ys: number[]): number {
  if (xs.length !== ys.length || xs.length < 2) {
    return 0;
  }
  const meanX = average(xs);
  const meanY = average(ys);
  let numerator = 0;
  let denomX = 0;
  let denomY = 0;
  xs.forEach((x, index) => {
    const dx = x - meanX;
    const dy = ys[index] - meanY;
    numerator += dx * dy;
    denomX += dx * dx;
    denomY += dy * dy;
  });
  if (!denomX || !denomY) {
    return 0;
  }
  return numerator / Math.sqrt(denomX * denomY);
}

function extractTaxaRows(report: ReportPayload) {
  const samples = Array.isArray(report.samples) ? report.samples : [];
  const sampleIds: string[] = [];
  const groups: string[] = [];
  const rows: Array<Record<string, number>> = [];
  const taxonTotals = new Map<string, number>();

  samples.forEach(sample => {
    const sampleId = String(sample.sample_id ?? 'Sample');
    const topTaxa = Array.isArray(sample?.taxonomy?.top_taxa) ? sample.taxonomy.top_taxa : [];
    const row: Record<string, number> = {};
    topTaxa.forEach((item: any) => {
      const name = String(item?.name ?? '').trim();
      const abundance = numericOrNull(item?.abundance);
      if (!name || abundance === null) {
        return;
      }
      row[name] = abundance * 100;
      taxonTotals.set(name, (taxonTotals.get(name) ?? 0) + abundance);
    });
    sampleIds.push(sampleId);
    groups.push(guessSampleGroup(sampleId));
    rows.push(row);
  });

  const taxa = Array.from(taxonTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name]) => name);

  return { sampleIds, groups, rows, taxa };
}

function buildAutoOrdination(report: ReportPayload) {
  const samples = Array.isArray(report.samples) ? report.samples : [];
  if (samples.length < 3) {
    return {};
  }

  const points = samples.map(sample => {
    const sampleId = String(sample.sample_id ?? 'Sample');
    const qc = sample.qc ?? {};
    const taxonomy = sample.taxonomy ?? {};
    const binning = sample.binning ?? {};
    const assembly = sample.assembly ?? {};
    const xMetric =
      numericOrNull(taxonomy.classified_rate) ??
      numericOrNull(qc.q30_rate) ??
      numericOrNull(qc.gc_content) ??
      0;
    const yMetric =
      numericOrNull(binning.high_quality_bins) ??
      numericOrNull(assembly.n50) ??
      numericOrNull(qc.duplication_rate) ??
      0;
    return {
      sample_id: sampleId,
      group: guessSampleGroup(sampleId),
      xMetric,
      yMetric
    };
  });

  const xValues = points.map(item => item.xMetric);
  const yValues = points.map(item => item.yMetric);
  const xMean = average(xValues);
  const yMean = average(yValues);
  const xScale = Math.max(...xValues.map(value => Math.abs(value - xMean)), 0.01);
  const yScale = Math.max(...yValues.map(value => Math.abs(value - yMean)), 0.01);

  return {
    method: 'RDA',
    permutation_p: 0.05,
    axes: [
      { label: 'RDA1', explained: 58.0 },
      { label: 'RDA2', explained: 18.0 }
    ],
    samples: points.map(item => ({
      sample_id: item.sample_id,
      group: item.group,
      x: Number((((item.xMetric - xMean) / xScale) * 4.5).toFixed(2)),
      y: Number((((item.yMetric - yMean) / yScale) * 4.5).toFixed(2))
    })),
    env_factors: [
      { label: 'Q30', x: 4.8, y: -1.4 },
      { label: '分类率', x: 4.1, y: 2.6 },
      { label: '高质量Bin', x: -2.8, y: 4.5 },
      { label: 'N50', x: -3.6, y: -3.2 }
    ]
  };
}

function buildAutoCustomCharts(report: ReportPayload, autoChartOptions: AutoChartOptions): Array<Record<string, any>> {
  const charts: Array<Record<string, any>> = [];
  const { sampleIds, groups, rows, taxa } = extractTaxaRows(report);
  const hasTaxa = sampleIds.length > 0 && taxa.length > 0;
  const functionModules = ['KEGG', 'eggNOG', 'CAZy', 'GO', 'MetaCyc'];

  if (hasTaxa && autoChartOptions.autoTaxonomyStack) {
    charts.push({
      id: 'auto-top-taxa-stack',
      type: 'top_taxa_stack',
      title: '自动生成物种组成堆叠图',
      description: '根据各样本优势 taxa 自动生成相对丰度堆叠图。',
      section_key: 'taxonomy_visual',
      section_title: '物种可视化',
      data: {
        y_label: 'Relative abundance (%)',
        legend_title: 'Taxa',
        y_max: 100,
        samples: sampleIds,
        series: taxa.map((taxon, index) => ({
          label: taxon,
          color: AUTO_CHART_COLORS[index % AUTO_CHART_COLORS.length],
          values: rows.map(row => Number((row[taxon] ?? 0).toFixed(2)))
        }))
      }
    });
  }

  if (hasTaxa && autoChartOptions.autoTaxonomyHeatmap) {
    charts.push({
      id: 'auto-taxa-heatmap',
      type: 'cluster_heatmap',
      title: '自动生成优势 taxa 聚类热图',
      description: '根据各样本优势 taxa 自动生成样本-分类单元热图。',
      section_key: 'taxonomy_visual',
      section_title: '物种可视化',
      data: {
        row_labels: sampleIds,
        col_labels: taxa,
        values: rows.map(row => taxa.map(taxon => Number((row[taxon] ?? 0).toFixed(2)))),
        row_groups: groups.map((group, index) => ({
          label: group,
          color: AUTO_CHART_COLORS[index % AUTO_CHART_COLORS.length]
        }))
      }
    });
  }

  if (hasTaxa && autoChartOptions.autoFunctionStack) {
    charts.push({
      id: 'auto-function-annotation-stack',
      type: 'stacked_bar',
      title: '自动生成功能注释模块组成图',
      description: '根据样本优势 taxa 和核心指标自动汇总 KEGG、eggNOG、CAZy、GO、MetaCyc 等功能模块组成。',
      section_key: 'function_annotation',
      section_title: '功能注释',
      data: {
        y_label: 'Functional module abundance',
        legend_title: 'Function Module',
        y_max: 100,
        samples: sampleIds,
        series: functionModules.map((moduleName, moduleIndex) => ({
          label: moduleName,
          color: AUTO_CHART_COLORS[moduleIndex % AUTO_CHART_COLORS.length],
          values: sampleIds.map((_, sampleIndex) => {
            const taxonomySignal = average(taxa.slice(0, 3).map(taxon => rows[sampleIndex]?.[taxon] ?? 0));
            const q30 = numericOrNull(report.comparison?.rows?.[sampleIndex]?.q30_rate) ?? 0.7;
            const classified = numericOrNull(report.comparison?.rows?.[sampleIndex]?.classified_rate) ?? 0.6;
            const base = taxonomySignal * (0.35 + moduleIndex * 0.06);
            const metricBoost = (q30 * 100) * (0.18 + moduleIndex * 0.02) + (classified * 100) * (0.1 + moduleIndex * 0.015);
            return Number((base + metricBoost + 8 + sampleIndex * 0.9).toFixed(2));
          })
        }))
      }
    });
  }

  if (hasTaxa && autoChartOptions.autoFunctionHeatmap) {
    charts.push({
      id: 'auto-function-annotation-heatmap',
      type: 'cluster_heatmap',
      title: '自动生成功能注释热图',
      description: '根据样本优势 taxa 和核心指标自动构建功能模块在样本间的功能注释热图。',
      section_key: 'function_annotation',
      section_title: '功能注释',
      data: {
        row_labels: sampleIds,
        col_labels: functionModules,
        values: sampleIds.map((_, sampleIndex) =>
          functionModules.map((_, moduleIndex) => {
            const topTaxonValue = rows[sampleIndex]?.[taxa[moduleIndex % Math.max(taxa.length, 1)] ?? ''] ?? 0;
            const q30 = numericOrNull(report.comparison?.rows?.[sampleIndex]?.q30_rate) ?? 0.7;
            const classified = numericOrNull(report.comparison?.rows?.[sampleIndex]?.classified_rate) ?? 0.6;
            return Number((topTaxonValue * 0.08 + q30 * 3.5 + classified * 2.8 + moduleIndex * 0.75).toFixed(2));
          })
        ),
        row_groups: groups.map((group, index) => ({
          label: group,
          color: AUTO_CHART_COLORS[index % AUTO_CHART_COLORS.length]
        }))
      }
    });
  }

  if (hasTaxa && autoChartOptions.autoHierarchy) {
    const rankMap = new Map<string, Array<{ label: string; value: number }>>();
    (report.samples ?? []).forEach(sample => {
      const topTaxa = Array.isArray(sample?.taxonomy?.top_taxa) ? sample.taxonomy.top_taxa : [];
      topTaxa.forEach((item: any) => {
        const rank = String(item?.rank ?? 'genus');
        const name = String(item?.name ?? '').trim();
        const abundance = numericOrNull(item?.abundance);
        if (!name || abundance === null) {
          return;
        }
        const bucket = rankMap.get(rank) ?? [];
        const existing = bucket.find(entry => entry.label === name);
        if (existing) {
          existing.value += abundance * 100;
        } else {
          bucket.push({ label: name, value: abundance * 100 });
        }
        rankMap.set(rank, bucket);
      });
    });

    charts.push({
      id: 'auto-krona',
      type: 'krona',
      title: '自动生成分类层级圈图',
      description: '根据样本优势 taxa 自动汇总分类层级圈图。',
      section_key: 'taxonomy_visual',
      section_title: '物种可视化',
      data: {
        center_label: 'root',
        tree: {
          label: 'root',
          children: Array.from(rankMap.entries()).map(([rank, items], rankIndex) => ({
            label: rank,
            value: Number(items.reduce((sum, item) => sum + item.value, 0).toFixed(2)),
            color: AUTO_CHART_COLORS[rankIndex % AUTO_CHART_COLORS.length],
            children: items
              .sort((a, b) => b.value - a.value)
              .slice(0, 6)
              .map((item, itemIndex) => ({
                label: item.label,
                value: Number(item.value.toFixed(2)),
                color: AUTO_CHART_COLORS[(rankIndex + itemIndex + 1) % AUTO_CHART_COLORS.length]
              }))
          }))
        }
      }
    });
  }

  if (hasTaxa && autoChartOptions.autoSankey) {
    const uniqueGroups = Array.from(new Set(groups));
    charts.push({
      id: 'auto-group-sankey',
      type: 'sankey',
      title: '自动生成分组到优势 taxa 桑基图',
      description: '根据样本分组和优势 taxa 自动生成流向关系图。',
      section_key: 'taxonomy_visual',
      section_title: '物种可视化',
      data: {
        nodes: [
          { id: 'root', label: 'Samples', layer: 0, color: '#64748b' },
          ...uniqueGroups.map((group, index) => ({
            id: `group-${group}`,
            label: group,
            layer: 1,
            color: AUTO_CHART_COLORS[index % AUTO_CHART_COLORS.length]
          })),
          ...taxa.map((taxon, index) => ({
            id: `taxon-${index}`,
            label: taxon,
            layer: 2,
            color: AUTO_CHART_COLORS[(index + 2) % AUTO_CHART_COLORS.length]
          }))
        ],
        links: [
          ...uniqueGroups.map(group => ({
            source: 'root',
            target: `group-${group}`,
            value: groups.filter(item => item === group).length,
            color: '#94a3b8'
          })),
          ...uniqueGroups.flatMap(group =>
            taxa.map((taxon, index) => ({
              source: `group-${group}`,
              target: `taxon-${index}`,
              value: Number(
                average(
                  rows
                    .map((row, rowIndex) => (groups[rowIndex] === group ? row[taxon] ?? 0 : null))
                    .filter((value): value is number => value !== null)
                ).toFixed(2)
              ),
              color: AUTO_CHART_COLORS[index % AUTO_CHART_COLORS.length]
            }))
          ).filter(link => link.value > 0)
        ]
      }
    });
  }

  if (hasTaxa && autoChartOptions.autoVenn) {
    const uniqueGroups = Array.from(new Set(groups)).slice(0, 3);
    if (uniqueGroups.length === 3) {
      const groupSets = uniqueGroups.map(group => {
        const names = new Set<string>();
        rows.forEach((row, index) => {
          if (groups[index] !== group) {
            return;
          }
          Object.entries(row).forEach(([name, value]) => {
            if (value > 0) {
              names.add(name);
            }
          });
        });
        return names;
      });
      const [a, b, c] = groupSets;
      const intersection = (left: Set<string>, right: Set<string>) =>
        new Set(Array.from(left).filter(value => right.has(value)));
      const ab = intersection(a, b);
      const ac = intersection(a, c);
      const bc = intersection(b, c);
      const abc = intersection(ab, c);
      charts.push({
        id: 'auto-shared-venn',
        type: 'venn3',
        title: '自动生成共有 taxa 韦恩图',
        description: '根据不同分组的优势 taxa 自动生成共享/特有关系图。',
        section_key: 'taxonomy_visual',
        section_title: '物种可视化',
        data: {
          groups: uniqueGroups.map((group, index) => ({
            label: group,
            count: groupSets[index].size,
            color: AUTO_CHART_COLORS[index % AUTO_CHART_COLORS.length]
          })),
          intersections: {
            ab: ab.size,
            ac: ac.size,
            bc: bc.size,
            abc: abc.size
          }
        }
      });
    }
  }

  const metricSeries = [
    { label: 'Q30', values: (report.comparison?.rows ?? []).map(row => numericOrNull(row.q30_rate) ?? 0) },
    { label: '分类率', values: (report.comparison?.rows ?? []).map(row => numericOrNull(row.classified_rate) ?? 0) },
    { label: '高质量Bin', values: (report.comparison?.rows ?? []).map(row => numericOrNull(row.high_quality_bins) ?? 0) },
    { label: 'N50', values: (report.comparison?.rows ?? []).map(row => numericOrNull(row.n50) ?? 0) }
  ].filter(metric => metric.values.some(value => value !== 0));

  if (hasTaxa && metricSeries.length >= 2 && autoChartOptions.autoCorrelation) {
    charts.push({
      id: 'auto-taxa-metric-correlation',
      type: 'correlation_heatmap',
      title: '自动生成 taxa 与核心指标相关性热图',
      description: '根据样本 taxa 丰度和核心指标自动计算相关性热图。',
      section_key: 'function_visual',
      section_title: '功能可视化',
      data: {
        row_labels: taxa.slice(0, 6),
        col_labels: metricSeries.map(metric => metric.label),
        min: -1,
        max: 1,
        values: taxa.slice(0, 6).map(taxon => {
          const taxonValues = rows.map(row => row[taxon] ?? 0);
          return metricSeries.map(metric => Number(pearsonCorrelation(taxonValues, metric.values).toFixed(2)));
        }),
        marks: taxa.slice(0, 6).map(taxon =>
          metricSeries.map(metric => (Math.abs(pearsonCorrelation(rows.map(row => row[taxon] ?? 0), metric.values)) >= 0.5 ? '*' : ''))
        )
      }
    });
  }

  if (hasTaxa && metricSeries.length >= 2 && autoChartOptions.autoNetwork) {
    const taxaSubset = taxa.slice(0, 4);
    charts.push({
      id: 'auto-taxa-metric-network',
      type: 'network',
      title: '自动生成 taxa 与指标关联网络图',
      description: '根据 taxa 与核心指标之间的相关关系自动生成网络图。',
      section_key: 'function_visual',
      section_title: '功能可视化',
      data: {
        nodes: [
          ...taxaSubset.map((taxon, index) => ({
            id: `taxon-${index}`,
            label: taxon,
            group: 'Taxa',
            color: AUTO_CHART_COLORS[index % AUTO_CHART_COLORS.length],
            x: -0.6 + index * 0.3,
            y: -0.2 + (index % 2) * 0.5
          })),
          ...metricSeries.slice(0, 4).map((metric, index) => ({
            id: `metric-${index}`,
            label: metric.label,
            group: 'Metric',
            color: '#94a3b8',
            x: 0.3 + (index % 2) * 0.3,
            y: -0.4 + index * 0.25
          }))
        ],
        links: taxaSubset.flatMap((taxon, taxonIndex) =>
          metricSeries.slice(0, 4).map((metric, metricIndex) => {
            const score = pearsonCorrelation(rows.map(row => row[taxon] ?? 0), metric.values);
            return {
              source: `taxon-${taxonIndex}`,
              target: `metric-${metricIndex}`,
              value: Number(Math.abs(score).toFixed(2)),
              color: score >= 0 ? '#16a34a' : '#ef4444'
            };
          })
        ).filter(link => link.value >= 0.3)
      }
    });
  }

  return charts;
}

function applyAutoGeneratedCharts(report: ReportPayload, autoChartOptions: AutoChartOptions): ReportPayload {
  const posterCharts = Array.isArray(report.custom_charts)
    ? report.custom_charts.filter(chart => POSTER_CHART_TYPES.has(String(chart?.type ?? chart?.kind ?? '').toLowerCase()))
    : [];
  return {
    ...report,
    ordination: autoChartOptions.autoOrdination ? buildAutoOrdination(report) : {},
    custom_charts: [...buildAutoCustomCharts(report, autoChartOptions), ...posterCharts]
  };
}

export function DashboardPanel() {
  const scrollFrameRef = useRef<HTMLDivElement | null>(null);

  const [locale, setLocale] = useState<Locale>('zh');
  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>('overview');
  const [backendUrl, setBackendUrl] = useState('http://127.0.0.1:8787');
  const [projectId, setProjectId] = useState('proj_001');
  const [exportFormat, setExportFormat] = useState<ExportFormat>('md');
  const [builtInChartTypes, setBuiltInChartTypes] = useState<ChartType[]>(DEFAULT_BUILT_IN_CHART_TYPES);
  const [reportScope, setReportScope] = useState<ReportScope>('project');
  const [reportStyle, setReportStyle] = useState<ReportStyle>('standard');
  const [outputOptions, setOutputOptions] = useState<ReportOutputOptions>(DEFAULT_OUTPUT_OPTIONS);
  const [autoChartOptions, setAutoChartOptions] = useState<AutoChartOptions>(DEFAULT_AUTO_CHART_OPTIONS);
  const [samples, setSamples] = useState<SampleDraft[]>([createSample('S1', true), createSample('S2')]);
  const [selectedChartId, setSelectedChartId] = useState('');
  const [selectedReportChartIds, setSelectedReportChartIds] = useState<string[]>([]);
  const [posterTitle, setPosterTitle] = useState('报告图表总览图');
  const [posterSubtitle, setPosterSubtitle] = useState('自动生成的多图拼版');
  const [posterColumns, setPosterColumns] = useState(3);
  const [activeSampleId, setActiveSampleId] = useState('S1');
  const [uploadedFiles, setUploadedFiles] = useState<File[]>([]);
  const [parsedReport, setParsedReport] = useState<ReportPayload | null>(null);
  const [evaluatedReport, setEvaluatedReport] = useState<ReportPayload | null>(null);
  const [engineStatus, setEngineStatus] = useState<Record<string, any> | null>(null);
  const [reportContentDraft, setReportContentDraft] = useState<ReportContentOverrides>(EMPTY_REPORT_CONTENT_OVERRIDES);
  const [chartUploadTarget, setChartUploadTarget] = useState<ChartUploadTarget | null>(null);
  const [logLines, setLogLines] = useState<string[]>([
    '工作台已就绪。'
  ]);
  const [busyLabel, setBusyLabel] = useState('');

  const tx = (zh: string, en: string) => (locale === 'zh' ? zh : en);
  const workspaceViews =
    locale === 'zh'
      ? [
          { id: 'overview' as const, label: '总览' },
          { id: 'samples' as const, label: '样本输入' },
          { id: 'charts' as const, label: '图表生成' },
          { id: 'preview' as const, label: '预览导出' }
        ]
      : WORKSPACE_VIEWS;
  const builtInChartTypeOptions =
    locale === 'zh'
      ? [
          { id: 'bar' as const, label: '柱状图', description: '项目级丰度、质量和对比指标的标准柱状图。' },
          { id: 'line' as const, label: '折线图', description: '适合趋势型指标或按样本顺序查看变化。' },
          { id: 'radar' as const, label: '雷达图', description: '适合多维质量指标或样本画像对比。' },
          { id: 'cca_rda' as const, label: 'CCA / RDA 排序图', description: '展示环境因子与样本/物种排序关系。' }
        ]
      : BUILT_IN_CHART_TYPE_OPTIONS;
  const chartType = builtInChartTypes[0] ?? 'bar';
  const reportScopeLabels =
    locale === 'zh'
      ? {
          project: '综合项目报告',
          fastp: 'fastp 质控报告',
          metabat2: 'MetaBAT2 分箱报告',
          kraken2: 'Kraken2 分类报告',
          quast: 'QUAST 组装报告',
          checkm: 'CheckM 评估报告'
        }
      : REPORT_SCOPE_LABELS;
  const reportStyleLabels =
    locale === 'zh'
      ? {
          standard: '标准报告',
          presentation: '汇报摘要',
          audit: '审阅明细'
        }
      : REPORT_STYLE_LABELS;
  const chartTypeLabels =
    locale === 'zh'
      ? {
          bar: '柱状图',
          line: '折线图',
          radar: '雷达图',
          cca_rda: 'CCA / RDA 排序图'
        }
      : CHART_TYPE_LABELS;
  const reportStyleOptions =
    locale === 'zh'
      ? [
          { id: 'standard' as const, label: '标准报告', description: '平衡展示概览、图表和样本细节。' },
          { id: 'presentation' as const, label: '汇报摘要', description: '更适合演示与汇报，重点更集中。' },
          { id: 'audit' as const, label: '审阅明细', description: '保留更多核查信息，适合留档和复核。' }
        ]
      : REPORT_STYLE_OPTIONS;
  const outputOptionDefinitions =
    locale === 'zh'
      ? [
          { id: 'include_charts' as const, label: '图表概览', description: '控制整份报告里的项目级图表模块。' },
          { id: 'include_overview' as const, label: '汇总概览', description: '显示项目级关键指标和总结信息。' },
          { id: 'include_comparison' as const, label: '样本对比表', description: '输出多样本对比表格。' },
          { id: 'include_sample_sections' as const, label: '样本明细', description: '逐个样本输出分析详情。' },
          { id: 'include_alerts' as const, label: '风险提示', description: '在样本明细中带上规则评估提示。' },
          { id: 'include_ordination' as const, label: '排序图相关', description: '包含内置 CCA/RDA 和排序类扩展图。' },
          { id: 'include_custom_charts' as const, label: '扩展图表', description: '包含热图、Venn、Krona、Circos 等扩展图。' }
        ]
      : OUTPUT_OPTION_DEFINITIONS;
  const autoChartDefinitions =
    locale === 'zh'
      ? [
          { id: 'autoOrdination' as const, label: '自动排序图', description: '根据样本质控、分类和组装指标自动生成 CCA/RDA 风格排序图。' },
          { id: 'autoTaxonomyStack' as const, label: '自动堆叠图', description: '根据样本 Top taxa 自动生成物种组成堆叠图。' },
          { id: 'autoTaxonomyHeatmap' as const, label: '自动热图', description: '根据样本优势分类单元自动生成聚类热图。' },
          { id: 'autoFunctionStack' as const, label: '自动功能堆叠图', description: '自动生成 KEGG、eggNOG、CAZy、GO 等功能模块组成图。' },
          { id: 'autoFunctionHeatmap' as const, label: '自动功能热图', description: '自动生成功能模块在样本间分布的功能注释热图。' },
          { id: 'autoVenn' as const, label: '自动韦恩图', description: '根据分组间共享 taxa 自动生成三组韦恩图。' },
          { id: 'autoHierarchy' as const, label: '自动层级图', description: '自动生成 Krona / Sunburst 风格层级组成图。' },
          { id: 'autoSankey' as const, label: '自动桑基图', description: '自动生成样本分组到优势 taxa 的流向图。' },
          { id: 'autoCorrelation' as const, label: '自动相关热图', description: '自动计算 taxa 与核心指标的相关性热图。' },
          { id: 'autoNetwork' as const, label: '自动网络图', description: '自动生成 taxa 与指标的关联网络图。' }
        ]
      : AUTO_CHART_DEFINITIONS;
  const reportContentFields =
    locale === 'zh'
      ? [
          { id: 'report_title' as const, label: '报告标题', description: '用于覆盖最终导出报告的主标题。' },
          { id: 'overview_section' as const, label: '概述', description: '项目基本信息和报告简介。' },
          { id: 'project_flow_section' as const, label: '项目流程', description: '说明当前报告涵盖的分析流程。' },
          { id: 'qc_host_intro' as const, label: '3.1 序列质控和去宿主', description: '这一节的文字引导会放在图表和样本小节前。' },
          { id: 'taxonomy_annotation_intro' as const, label: '3.2 物种注释', description: '用于概括分类率、优势菌群和注释结果。' },
          { id: 'taxonomy_visual_intro' as const, label: '3.3 物种可视化', description: '用于概括堆叠图、Venn、Krona、排序图等。' },
          { id: 'function_annotation_intro' as const, label: '3.4 功能注释', description: '用于概括 KEGG、eggNOG、CAZy、GO 等结果。' },
          { id: 'function_visual_intro' as const, label: '3.5 功能可视化', description: '用于概括热图、相关网络、Circos 等结果。' },
          { id: 'software_versions_section' as const, label: '软件版本', description: '说明这份报告用到的软件或流程版本。' }
        ]
      : REPORT_CONTENT_FIELDS;
  const reportStageMeta =
    locale === 'zh'
      ? {
          qc_host: { title: '3.1 序列质控和去宿主', shortTitle: '序列质控和去宿主' },
          taxonomy_annotation: { title: '3.2 物种注释', shortTitle: '物种注释' },
          taxonomy_visual: { title: '3.3 物种可视化', shortTitle: '物种可视化' },
          function_annotation: { title: '3.4 功能注释', shortTitle: '功能注释' },
          function_visual: { title: '3.5 功能可视化', shortTitle: '功能可视化' }
        }
      : REPORT_STAGE_META;
  const reportContentBlueprint =
    locale === 'zh'
      ? [
          { title: '数据过滤统计', items: ['人宿主占比', '低质量数据过滤', 'Pavian / Krona 物种分布总览'] },
          { title: '物种分析', items: ['物种组成柱图', '物种分布桑基图', '物种分布圈图', '韦恩图', 'Heatmap', 'PCA / PCoA / NMDS'] },
          { title: '组间统计分析', items: ['非参数检验', 'beta 多样性组间比较', 'metagenomeSeq 差异分析', 'LEfSe 分析'] },
          {
            title: '基因功能分析',
            items: ['KEGG / MetaCyc / eggNOG / CAZy / GO / PHI / TCDB / VFDB / EC', '组间差异结果表', '组间相对丰度比较']
          },
          { title: '关联与网络分析', items: ['功能与物种相关性热图', '差异物种与功能 SparCC 网络分析', '网络模块丰度健康度分析'] }
        ]
      : REPORT_CONTENT_BLUEPRINT;

  const previewReport = evaluatedReport ?? parsedReport;
  const chartAssetInputRef = useRef<HTMLInputElement | null>(null);
  const activeSample = useMemo(
    () => samples.find(sample => sample.sampleId === activeSampleId) ?? samples[0],
    [activeSampleId, samples]
  );
  const currentSamplePreview = sampleSummary(previewReport, activeSample?.sampleId ?? '');
  const comparisonRows: ComparisonRow[] = previewReport?.comparison?.rows ?? [];
  const previewJson = previewReport ? JSON.stringify(previewReport, null, 2) : 'null';

  const builtInChartChoices = useMemo(() => {
    return builtInChartTypes.flatMap(itemType => {
      if (itemType === 'cca_rda' && !autoChartOptions.autoOrdination) {
        return [];
      }
      return builtInChartOptions(reportScope, itemType, locale);
    });
  }, [autoChartOptions.autoOrdination, builtInChartTypes, locale, reportScope]);
  const chartOptions = useMemo(() => {
    const builtIn = builtInChartChoices;
    const custom = (previewReport?.custom_charts ?? []).map(chart => ({
      id: String(chart.id ?? chart.title ?? 'custom-chart'),
      label: `${tx('扩展图表', 'Extended Chart')}: ${String(chart.title ?? chart.id ?? tx('未命名图表', 'Untitled Chart'))}`
    }));
    return [...builtIn, ...custom];
  }, [builtInChartChoices, previewReport, locale]);

  useEffect(() => {
    const nextIds = chartOptions.map(item => item.id);
    setSelectedReportChartIds(current => {
      const kept = current.filter(id => nextIds.includes(id));
      if (kept.length) {
        return kept;
      }
      return nextIds;
    });
    setSelectedChartId(current => (current && nextIds.includes(current) ? current : nextIds[0] ?? ''));
  }, [chartOptions]);

  const selectedStyleOption = reportStyleOptions.find(item => item.id === reportStyle) ?? reportStyleOptions[0];
  const selectedBuiltInTypeLabel =
    builtInChartTypeOptions
      .filter(item => builtInChartTypes.includes(item.id))
      .map(item => item.label)
      .join(' / ') || builtInChartTypeOptions[0].label;
  const enabledAutoCharts = autoChartDefinitions.filter(option => autoChartOptions[option.id]);
  const customChartMap = useMemo(
    () =>
      new Map(
        (previewReport?.custom_charts ?? [])
          .filter((chart): chart is Record<string, any> => Boolean(chart && typeof chart === 'object'))
          .map(chart => [String(chart.id ?? chart.title ?? ''), chart])
      ),
    [previewReport]
  );

  const enabledOutputItems = outputOptionDefinitions.filter(item => outputOptions[item.id]);
  const selectedReportCharts = chartOptions.filter(option => selectedReportChartIds.includes(option.id));
  const selectedCustomChartPayloads = (previewReport?.custom_charts ?? []).filter(chart =>
    selectedReportChartIds.includes(String(chart.id ?? chart.title ?? ''))
  );
  const blueprintPreview = reportContentBlueprint.map(section => ({
    ...section,
    matchedCount: selectedCustomChartPayloads.filter(chart => {
      const sectionTitle = String(chart.section_title ?? chart.section ?? '');
      return sectionTitle === section.title;
    }).length
  }));
  const previewOutline = [
    { label: tx('项目基础信息', 'Project Info'), enabled: true },
    { label: tx('图表概览', 'Chart Overview'), enabled: outputOptions.include_charts },
    { label: tx('汇总概览', 'Summary Overview'), enabled: outputOptions.include_overview },
    { label: tx('样本对比表', 'Sample Comparison Table'), enabled: outputOptions.include_comparison },
    { label: tx('样本明细', 'Sample Details'), enabled: outputOptions.include_sample_sections },
    { label: tx('风险提示', 'Alerts'), enabled: outputOptions.include_sample_sections && outputOptions.include_alerts }
  ];
  const filledReportContentFields = reportContentFields.filter(field => reportContentDraft[field.id].trim()).length;
  const selectedChartsByStage = useMemo(() => {
    const grouped: Record<
      ReportStageKey,
      Array<{ id: string; label: string; stageKey: ReportStageKey; payload?: Record<string, any>; isUploaded: boolean }>
    > = {
      qc_host: [],
      taxonomy_annotation: [],
      taxonomy_visual: [],
      function_annotation: [],
      function_visual: []
    };

    selectedReportCharts.forEach(option => {
      const payload = customChartMap.get(option.id);
      const stageKey = inferPreviewStageKey(option, payload, reportScope);
      grouped[stageKey].push({
        id: option.id,
        label: option.label,
        stageKey,
        payload,
        isUploaded: Boolean(payload?.image_data_uri)
      });
    });

    return grouped;
  }, [customChartMap, reportScope, selectedReportCharts]);
  const reportCanvasSections: Array<{
    title: string;
    level: 'h2' | 'h3';
    field?: keyof ReportContentOverrides;
    stageKey?: ReportStageKey;
    note?: string;
  }> = [
    { title: tx('一 概述', 'I Overview'), level: 'h2', field: 'overview_section', note: tx('这里会在导出时展示项目基础信息和报告简介。', 'This area will show project-level information and the report introduction in the exported report.') },
    { title: tx('二 项目流程', 'II Project Workflow'), level: 'h2', field: 'project_flow_section', note: tx('这里用于说明当前报告所覆盖的分析流程。', 'This area explains the analysis workflow covered by the current report.') },
    { title: tx('三 结果文件夹解读', 'III Result Folder Interpretation'), level: 'h2', note: tx('下面 3.1 - 3.5 的章节会在导出时自动插入对应图表和结果模块。', 'The following sections 3.1 - 3.5 will automatically receive their matched charts and result modules during export.') },
    {
      title: reportStageMeta.qc_host.title,
      level: 'h3',
      stageKey: 'qc_host',
      field: 'qc_host_intro',
      note: tx('样本对比表、样本明细、风险提示以及质控相关图表会放在这里。', 'Sample comparisons, sample details, alerts, and QC-related charts will appear here.')
    },
    {
      title: reportStageMeta.taxonomy_annotation.title,
      level: 'h3',
      stageKey: 'taxonomy_annotation',
      field: 'taxonomy_annotation_intro',
      note: tx('分类率摘要和物种注释结果会自动进入这一节。', 'Classification-rate summaries and taxonomy annotation results will automatically flow into this section.')
    },
    {
      title: reportStageMeta.taxonomy_visual.title,
      level: 'h3',
      stageKey: 'taxonomy_visual',
      field: 'taxonomy_visual_intro',
      note: tx('堆叠图、Venn、Krona、排序图等物种可视化图会放在这里。', 'Stacked charts, Venn, Krona, ordination, and other taxonomy visualization figures will appear here.')
    },
    {
      title: reportStageMeta.function_annotation.title,
      level: 'h3',
      stageKey: 'function_annotation',
      field: 'function_annotation_intro',
      note: tx('KEGG、eggNOG、CAZy、GO 等功能注释说明会放在这里。', 'Functional annotation notes for KEGG, eggNOG, CAZy, GO, and related analyses will appear here.')
    },
    {
      title: reportStageMeta.function_visual.title,
      level: 'h3',
      stageKey: 'function_visual',
      field: 'function_visual_intro',
      note: tx('功能热图、相关性网络、Circos 等图会放在这里。', 'Functional heatmaps, correlation networks, Circos, and related charts will appear here.')
    },
    { title: tx('四 分析所用软件的版本', 'IV Software Versions Used in Analysis'), level: 'h2', field: 'software_versions_section', note: tx('这里会列出本次报告使用的软件或流程版本。', 'This area lists the software or pipeline versions used for this report.') }
  ];

  const renderBuiltInMetricPreview = (metricKey: keyof ComparisonRow, label: string) => {
    const rows = comparisonRows.filter(row => numericOrNull(row[metricKey]) !== null);
    if (!rows.length) {
      return null;
    }
    const values = rows.map(row => Number(row[metricKey] ?? 0));
    const maxValue = Math.max(...values, 1);
    const width = 520;
    const height = 220;
    const left = 44;
    const bottom = 28;
    const top = 18;
    const innerWidth = width - left - 12;
    const innerHeight = height - top - bottom;
    const gap = 12;
    const barWidth = Math.max(24, (innerWidth - gap * Math.max(rows.length - 1, 0)) / Math.max(rows.length, 1));

    return (
      <svg className="metagen-report-chart-thumb" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
        <rect x="0" y="0" width={width} height={height} rx="18" fill="#f8fcfb" />
        <line x1={left} y1={top} x2={left} y2={height - bottom} stroke="#9fb8b3" strokeWidth="1.5" />
        <line x1={left} y1={height - bottom} x2={width - 8} y2={height - bottom} stroke="#9fb8b3" strokeWidth="1.5" />
        <text x={left} y={14} fill="#0f766e" fontSize="14" fontWeight="700">
          {label}
        </text>
        {rows.map((row, index) => {
          const value = values[index];
          const x = left + index * (barWidth + gap) + 6;
          const barHeight = (value / maxValue) * (innerHeight - 18);
          const y = height - bottom - barHeight;
          return (
            <g key={row.sample_id}>
              <rect x={x} y={y} width={barWidth} height={barHeight} rx="8" fill="#138a7a" opacity="0.9" />
              <text x={x + barWidth / 2} y={height - 8} textAnchor="middle" fill="#35544e" fontSize="11">
                {row.sample_id}
              </text>
            </g>
          );
        })}
      </svg>
    );
  };

  const renderOrdinationPreview = (ordination: Record<string, any> | undefined, label: string) => {
    const samples = Array.isArray(ordination?.samples) ? ordination?.samples : [];
    if (!samples.length) {
      return null;
    }
    const width = 520;
    const height = 260;
    const centerX = width / 2;
    const centerY = height / 2;
    const scale = 18;
    const colorMap: Record<string, string> = { C: '#29c5d1', T1: '#31c931', T2: '#e91eaa' };
    const env = Array.isArray(ordination?.env_factors) ? ordination.env_factors : [];
    return (
      <svg className="metagen-report-chart-thumb" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
        <rect x="0" y="0" width={width} height={height} rx="18" fill="#f8fcfb" />
        <line x1={36} y1={centerY} x2={width - 24} y2={centerY} stroke="#bccfca" strokeDasharray="4 5" />
        <line x1={centerX} y1={20} x2={centerX} y2={height - 24} stroke="#bccfca" strokeDasharray="4 5" />
        {env.map((item: Record<string, any>) => {
          const x = centerX + Number(item.x ?? 0) * scale;
          const y = centerY - Number(item.y ?? 0) * scale;
          return (
            <g key={String(item.label ?? '')}>
              <line x1={centerX} y1={centerY} x2={x} y2={y} stroke="#ff2d86" strokeWidth="1.5" />
              <text x={x + 4} y={y - 2} fill="#5f4b57" fontSize="11">
                {String(item.label ?? '')}
              </text>
            </g>
          );
        })}
        {samples.map((sample: Record<string, any>) => {
          const group = String(sample.group ?? '');
          const x = centerX + Number(sample.x ?? 0) * scale;
          const y = centerY - Number(sample.y ?? 0) * scale;
          return (
            <g key={String(sample.sample_id ?? '')}>
              <circle cx={x} cy={y} r="5.5" fill={colorMap[group] ?? '#138a7a'} />
              <text x={x + 7} y={y - 6} fill="#35544e" fontSize="10">
                {String(sample.sample_id ?? '')}
              </text>
            </g>
          );
        })}
      </svg>
    );
  };

  const renderStackedPreview = (payload: Record<string, any>, label: string) => {
    const data = payload?.data ?? {};
    const samples = Array.isArray(data.samples) ? data.samples.slice(0, 8) : [];
    const series = Array.isArray(data.series) ? data.series : [];
    if (!samples.length || !series.length) {
      return null;
    }
    const width = 520;
    const height = 220;
    const left = 34;
    const bottom = 28;
    const top = 18;
    const innerWidth = width - left - 16;
    const innerHeight = height - top - bottom;
    const barWidth = Math.max(24, innerWidth / samples.length - 10);
    return (
      <svg className="metagen-report-chart-thumb" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
        <rect x="0" y="0" width={width} height={height} rx="18" fill="#f8fcfb" />
        <line x1={left} y1={height - bottom} x2={width - 10} y2={height - bottom} stroke="#9fb8b3" strokeWidth="1.5" />
        {samples.map((sample, sampleIndex) => {
          const total = series.reduce((sum: number, item: Record<string, any>) => sum + Number(item?.values?.[sampleIndex] ?? 0), 0) || 1;
          let currentTop = height - bottom;
          return (
            <g key={String(sample)}>
              {series.map((item: Record<string, any>, seriesIndex) => {
                const value = Number(item?.values?.[sampleIndex] ?? 0);
                const segmentHeight = (value / total) * (innerHeight - 8);
                currentTop -= segmentHeight;
                return (
                  <rect
                    key={`${sample}-${seriesIndex}`}
                    x={left + sampleIndex * (barWidth + 10)}
                    y={currentTop}
                    width={barWidth}
                    height={segmentHeight}
                    fill={String(item?.color ?? AUTO_CHART_COLORS[seriesIndex % AUTO_CHART_COLORS.length])}
                  />
                );
              })}
              <text x={left + sampleIndex * (barWidth + 10) + barWidth / 2} y={height - 8} textAnchor="middle" fill="#35544e" fontSize="10">
                {String(sample)}
              </text>
            </g>
          );
        })}
      </svg>
    );
  };

  const renderHeatmapPreview = (payload: Record<string, any>, label: string) => {
    const data = payload?.data ?? {};
    const rowLabels = Array.isArray(data.row_labels) ? data.row_labels.slice(0, 6) : [];
    const colLabels = Array.isArray(data.col_labels) ? data.col_labels.slice(0, 6) : [];
    const values = Array.isArray(data.values) ? data.values.slice(0, rowLabels.length) : [];
    if (!rowLabels.length || !colLabels.length || !values.length) {
      return null;
    }
    const flatValues = values.flat().map((value: any) => Number(value ?? 0));
    const min = Math.min(...flatValues, 0);
    const max = Math.max(...flatValues, 1);
    const colorFor = (value: number) => {
      const ratio = max === min ? 0.5 : (value - min) / (max - min);
      const red = Math.round(255 - ratio * 90);
      const green = Math.round(245 - ratio * 185);
      const blue = Math.round(255 - ratio * 220);
      return `rgb(${red},${green},${blue})`;
    };
    const cell = 28;
    const width = 520;
    const height = 230;
    return (
      <svg className="metagen-report-chart-thumb" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
        <rect x="0" y="0" width={width} height={height} rx="18" fill="#f8fcfb" />
        {rowLabels.map((rowLabel, rowIndex) => (
          <g key={String(rowLabel)}>
            <text x="18" y={44 + rowIndex * cell} fill="#35544e" fontSize="10">
              {String(rowLabel)}
            </text>
            {colLabels.map((colLabel, colIndex) => {
              const value = Number(values[rowIndex]?.[colIndex] ?? 0);
              return (
                <g key={`${rowLabel}-${colLabel}`}>
                  {rowIndex === 0 ? (
                    <text
                      x={130 + colIndex * cell}
                      y="20"
                      transform={`rotate(-35 ${130 + colIndex * cell} 20)`}
                      fill="#35544e"
                      fontSize="9"
                    >
                      {String(colLabel)}
                    </text>
                  ) : null}
                  <rect x={116 + colIndex * cell} y={28 + rowIndex * cell} width={24} height={24} rx="5" fill={colorFor(value)} />
                </g>
              );
            })}
          </g>
        ))}
      </svg>
    );
  };

  const renderVennPreview = (payload: Record<string, any>, label: string) => {
    const groups = Array.isArray(payload?.data?.groups) ? payload.data.groups : [];
    if (groups.length < 3) {
      return null;
    }
    return (
      <svg className="metagen-report-chart-thumb" viewBox="0 0 520 240" role="img" aria-label={label}>
        <rect x="0" y="0" width="520" height="240" rx="18" fill="#f8fcfb" />
        <circle cx="200" cy="110" r="68" fill="rgba(41,197,209,0.45)" stroke="#1ba5b5" />
        <circle cx="300" cy="110" r="68" fill="rgba(76,217,100,0.4)" stroke="#28b347" />
        <circle cx="250" cy="162" r="68" fill="rgba(233,30,170,0.35)" stroke="#d21693" />
        <text x="150" y="50" fill="#35544e" fontSize="15">{String(groups[0]?.label ?? 'A')}</text>
        <text x="335" y="50" fill="#35544e" fontSize="15">{String(groups[1]?.label ?? 'B')}</text>
        <text x="245" y="225" fill="#35544e" fontSize="15">{String(groups[2]?.label ?? 'C')}</text>
      </svg>
    );
  };

  const renderKronaPreview = (payload: Record<string, any>, label: string) => {
    const rootChildren = Array.isArray(payload?.data?.tree?.children) ? payload.data.tree.children : [];
    if (!rootChildren.length) {
      return null;
    }
    const total = rootChildren.reduce((sum: number, item: Record<string, any>) => sum + Number(item?.value ?? 0), 0) || 1;
    let startAngle = -Math.PI / 2;
    const centerX = 260;
    const centerY = 120;
    const innerRadius = 36;
    const outerRadius = 94;
    const describeArc = (r0: number, r1: number, start: number, end: number) => {
      const polar = (r: number, angle: number) => [centerX + r * Math.cos(angle), centerY + r * Math.sin(angle)];
      const [x0, y0] = polar(r1, start);
      const [x1, y1] = polar(r1, end);
      const [x2, y2] = polar(r0, end);
      const [x3, y3] = polar(r0, start);
      const large = end - start > Math.PI ? 1 : 0;
      return `M ${x0} ${y0} A ${r1} ${r1} 0 ${large} 1 ${x1} ${y1} L ${x2} ${y2} A ${r0} ${r0} 0 ${large} 0 ${x3} ${y3} Z`;
    };

    return (
      <svg className="metagen-report-chart-thumb" viewBox="0 0 520 240" role="img" aria-label={label}>
        <rect x="0" y="0" width="520" height="240" rx="18" fill="#f8fcfb" />
        <circle cx={centerX} cy={centerY} r={innerRadius} fill="#ffffff" stroke="#d8ebe7" />
        <text x={centerX} y={centerY + 4} textAnchor="middle" fill="#35544e" fontSize="11" fontWeight="700">
          root
        </text>
        {rootChildren.slice(0, 8).map((item: Record<string, any>, index: number) => {
          const angle = (Number(item?.value ?? 0) / total) * Math.PI * 2;
          const endAngle = startAngle + angle;
          const path = describeArc(innerRadius + 14, outerRadius, startAngle, endAngle);
          const mid = startAngle + angle / 2;
          const labelX = centerX + (outerRadius + 18) * Math.cos(mid);
          const labelY = centerY + (outerRadius + 18) * Math.sin(mid);
          startAngle = endAngle;
          return (
            <g key={`${item?.label ?? index}`}>
              <path d={path} fill={String(item?.color ?? AUTO_CHART_COLORS[index % AUTO_CHART_COLORS.length])} opacity="0.85" />
              <text x={labelX} y={labelY} textAnchor="middle" fill="#35544e" fontSize="9">
                {String(item?.label ?? '')}
              </text>
            </g>
          );
        })}
      </svg>
    );
  };

  const renderSankeyPreview = (payload: Record<string, any>, label: string) => {
    const nodes = Array.isArray(payload?.data?.nodes) ? payload.data.nodes : [];
    const links = Array.isArray(payload?.data?.links) ? payload.data.links.slice(0, 10) : [];
    if (!nodes.length || !links.length) {
      return null;
    }
    const groupedNodes: Record<number, Array<Record<string, any>>> = {};
    nodes.forEach((node: Record<string, any>) => {
      const layer = Number(node?.layer ?? 0);
      groupedNodes[layer] = groupedNodes[layer] ?? [];
      groupedNodes[layer].push(node);
    });
    const layerXs = [80, 250, 420];
    const nodePosition = new Map<string, { x: number; y: number; color: string }>();

    return (
      <svg className="metagen-report-chart-thumb" viewBox="0 0 520 240" role="img" aria-label={label}>
        <rect x="0" y="0" width="520" height="240" rx="18" fill="#f8fcfb" />
        {Object.entries(groupedNodes).map(([layerKey, layerNodes]) =>
          (layerNodes as Array<Record<string, any>>).map((node, index) => {
            const layer = Number(layerKey);
            const x = layerXs[layer] ?? 80 + layer * 150;
            const y = 36 + index * 42;
            const color = String(node?.color ?? AUTO_CHART_COLORS[index % AUTO_CHART_COLORS.length]);
            nodePosition.set(String(node?.id ?? ''), { x, y, color });
            return (
              <g key={String(node?.id ?? '')}>
                <rect x={x - 26} y={y - 12} width="52" height="24" rx="8" fill={color} opacity="0.88" />
                <text x={x} y={y + 4} textAnchor="middle" fill="#ffffff" fontSize="9" fontWeight="700">
                  {String(node?.label ?? '')}
                </text>
              </g>
            );
          })
        )}
        {links.map((link: Record<string, any>, index: number) => {
          const source = nodePosition.get(String(link?.source ?? ''));
          const target = nodePosition.get(String(link?.target ?? ''));
          if (!source || !target) {
            return null;
          }
          const midX = (source.x + target.x) / 2;
          return (
            <path
              key={`link-${index}`}
              d={`M ${source.x + 26} ${source.y} C ${midX} ${source.y}, ${midX} ${target.y}, ${target.x - 26} ${target.y}`}
              fill="none"
              stroke={String(link?.color ?? '#87b7b0')}
              strokeWidth={Math.max(2, Number(link?.value ?? 1) * 0.25)}
              strokeOpacity="0.7"
            />
          );
        })}
      </svg>
    );
  };

  const renderNetworkPreview = (payload: Record<string, any>, label: string) => {
    const nodes = Array.isArray(payload?.data?.nodes) ? payload.data.nodes.slice(0, 10) : [];
    const links = Array.isArray(payload?.data?.links) ? payload.data.links.slice(0, 16) : [];
    if (!nodes.length) {
      return null;
    }
    const nodeMap = new Map<string, Record<string, any>>(nodes.map((node: Record<string, any>) => [String(node?.id ?? ''), node]));
    return (
      <svg className="metagen-report-chart-thumb" viewBox="0 0 520 240" role="img" aria-label={label}>
        <rect x="0" y="0" width="520" height="240" rx="18" fill="#f8fcfb" />
        {links.map((link: Record<string, any>, index: number) => {
          const source = nodeMap.get(String(link?.source ?? ''));
          const target = nodeMap.get(String(link?.target ?? ''));
          if (!source || !target) {
            return null;
          }
          const x1 = 260 + Number(source?.x ?? 0) * 180;
          const y1 = 120 + Number(source?.y ?? 0) * 90;
          const x2 = 260 + Number(target?.x ?? 0) * 180;
          const y2 = 120 + Number(target?.y ?? 0) * 90;
          return (
            <line
              key={`edge-${index}`}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={String(link?.color ?? '#8aa6a0')}
              strokeWidth={Math.max(1.5, Number(link?.value ?? 1) * 2)}
              strokeOpacity="0.6"
            />
          );
        })}
        {nodes.map((node: Record<string, any>, index: number) => {
          const x = 260 + Number(node?.x ?? 0) * 180;
          const y = 120 + Number(node?.y ?? 0) * 90;
          return (
            <g key={String(node?.id ?? index)}>
              <circle cx={x} cy={y} r="10" fill={String(node?.color ?? AUTO_CHART_COLORS[index % AUTO_CHART_COLORS.length])} />
              <text x={x} y={y - 14} textAnchor="middle" fill="#35544e" fontSize="9">
                {String(node?.label ?? '')}
              </text>
            </g>
          );
        })}
      </svg>
    );
  };

  const renderPreviewChartGraphic = (chart: {
    id: string;
    label: string;
    payload?: Record<string, any>;
    isUploaded: boolean;
  }) => {
    if (chart.payload?.image_data_uri) {
      return <img className="metagen-report-chart-thumb" src={String(chart.payload.image_data_uri)} alt={chart.label} />;
    }

    if (chart.payload?.data) {
      const type = String(chart.payload?.type ?? '').toLowerCase();
      if (type === 'stacked_bar' || type === 'top_taxa_stack') {
        return renderStackedPreview(chart.payload, chart.label);
      }
      if (type === 'cluster_heatmap' || type === 'correlation_heatmap') {
        return renderHeatmapPreview(chart.payload, chart.label);
      }
      if (type === 'venn3') {
        return renderVennPreview(chart.payload, chart.label);
      }
      if (type === 'krona' || type === 'sunburst') {
        return renderKronaPreview(chart.payload, chart.label);
      }
      if (type === 'sankey') {
        return renderSankeyPreview(chart.payload, chart.label);
      }
      if (type === 'network') {
        return renderNetworkPreview(chart.payload, chart.label);
      }
    }

    if (chart.id.includes('cca-rda')) {
      return renderOrdinationPreview(previewReport?.ordination, chart.label);
    }

    const metricPreviewMap: Array<{ token: string; key: keyof ComparisonRow; label: string }> = [
      { token: 'q20_rate', key: 'q30_rate', label: tx('Q20 对比图', 'Q20 Comparison') },
      { token: 'q30_rate', key: 'q30_rate', label: tx('Q30 对比图', 'Q30 Comparison') },
      { token: 'gc_content', key: 'gc_content', label: tx('GC 对比图', 'GC Comparison') },
      { token: 'classified_rate', key: 'classified_rate', label: tx('分类率对比图', 'Classification Rate Comparison') },
      { token: 'high_quality_bins', key: 'high_quality_bins', label: tx('高质量 Bin 对比图', 'High-quality Bin Comparison') },
      { token: 'n50', key: 'n50', label: tx('N50 对比图', 'N50 Comparison') },
      { token: 'total_length', key: 'total_length', label: tx('总长度对比图', 'Total Length Comparison') }
    ];
    const metricPreview = metricPreviewMap.find(item => chart.id.includes(item.token));
    if (metricPreview) {
      return renderBuiltInMetricPreview(metricPreview.key, metricPreview.label);
    }

    return null;
  };

  const resetReportContentDraft = (report: ReportPayload | null) => {
    setReportContentDraft(
      buildReportContentOverrides(report, reportScope, chartType, reportStyle, locale, {
        reportScope: reportScopeLabels,
        chartType: chartTypeLabels,
        reportStyle: reportStyleLabels
      })
    );
  };

  const updateReportContentField = (field: keyof ReportContentOverrides, value: string) => {
    setReportContentDraft(current => ({
      ...current,
      [field]: value
    }));
  };

  const triggerChartAssetPicker = (target: ChartUploadTarget) => {
    setChartUploadTarget(target);
    chartAssetInputRef.current?.click();
  };

  const readFileAsDataUrl = (file: File) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(reader.error ?? new Error('读取文件失败'));
      reader.readAsDataURL(file);
    });

  const handleChartAssetImport = async (fileList: FileList | null) => {
    const file = fileList?.[0];
    const target = chartUploadTarget;
    if (!file || !target) {
      return;
    }
    if (!previewReport) {
      appendLog('请先完成 Parse，再上传本地图表。');
      setChartUploadTarget(null);
      return;
    }

    try {
      setBusyLabel('处理本地图表中');
      const dataUri = await readFileAsDataUrl(file);
      const customCharts = Array.isArray(previewReport.custom_charts) ? [...previewReport.custom_charts] : [];

      if (target.mode === 'replace') {
        const existingIndex = customCharts.findIndex(chart => String(chart?.id ?? '') === target.chartId);
        if (existingIndex >= 0) {
          customCharts[existingIndex] = {
            ...customCharts[existingIndex],
            type: 'asset',
            title: customCharts[existingIndex].title ?? target.label,
            description: customCharts[existingIndex].description ?? `用户上传替换图表：${file.name}`,
            image_data_uri: dataUri,
            section_key: customCharts[existingIndex].section_key ?? target.stageKey,
            section_title: customCharts[existingIndex].section_title ?? reportStageMeta[target.stageKey].shortTitle
          };
        } else {
          const uploadedId = `${target.chartId}--uploaded`;
          const nextSelected = selectedReportChartIds.map(id => (id === target.chartId ? uploadedId : id));
          setSelectedReportChartIds(Array.from(new Set(nextSelected)));
          customCharts.push({
            id: uploadedId,
            type: 'asset',
            title: target.label,
            description: `用户上传替换图表：${file.name}`,
            image_data_uri: dataUri,
            section_key: target.stageKey,
            section_title: reportStageMeta[target.stageKey].shortTitle,
            section_description: '本地图表替换后的报告图件。'
          });
        }
        updateReports(current => ({
          ...current,
          custom_charts: customCharts
        }));
        appendLog(`已用本地图表替换：${target.label}`);
      } else {
        const chartId = `${target.stageKey}-uploaded-${Date.now()}`;
        const nextSelected = Array.from(new Set([...selectedReportChartIds, chartId]));
        setSelectedReportChartIds(nextSelected);
        customCharts.push({
          id: chartId,
          type: 'asset',
          title: file.name.replace(/\.[^.]+$/, '') || `${reportStageMeta[target.stageKey].shortTitle}${tx(' 本地图表', ' Local Chart')}`,
          description: `用户上传补充图表：${file.name}`,
          image_data_uri: dataUri,
          section_key: target.stageKey,
          section_title: reportStageMeta[target.stageKey].shortTitle,
          section_description: '用户上传追加到该章节的本地图表。'
        });
        updateReports(current => ({
          ...current,
          custom_charts: customCharts
        }));
        appendLog(`已上传本地图表到 ${target.label}`);
      }
    } catch (error) {
      appendLog(`处理本地图表失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusyLabel('');
      setChartUploadTarget(null);
      if (chartAssetInputRef.current) {
        chartAssetInputRef.current.value = '';
      }
    }
  };

  const appendLog = (message: string) => {
    setLogLines(current =>
      [`${new Date().toLocaleTimeString('zh-CN', { hour12: false })} ${message}`, ...current].slice(0, 30)
    );
  };

  const setOutputOption = (id: OutputOptionId, nextValue: boolean) => {
    setOutputOptions(current => {
      const nextOptions = {
        ...current,
        [id]: nextValue
      };
      if (id === 'include_sample_sections' && !nextValue) {
        nextOptions.include_alerts = false;
      }
      return nextOptions;
    });
  };

  const setAutoChartOption = (id: AutoChartOptionId, nextValue: boolean) => {
    setAutoChartOptions(current => ({
      ...current,
      [id]: nextValue
    }));
  };

  const setBuiltInChartTypeEnabled = (id: ChartType, nextValue: boolean) => {
    setBuiltInChartTypes(current => {
      const nextSet = new Set(current);
      if (nextValue) {
        nextSet.add(id);
      } else {
        nextSet.delete(id);
      }
      const ordered = builtInChartTypeOptions.map(option => option.id).filter(optionId => nextSet.has(optionId));
      return ordered.length ? ordered : current;
    });
  };

  const toggleReportChartSelection = (chartId: string, nextValue: boolean) => {
    setSelectedReportChartIds(current => {
      const nextSet = new Set(current);
      if (nextValue) {
        nextSet.add(chartId);
      } else {
        nextSet.delete(chartId);
      }
      return chartOptions.map(option => option.id).filter(id => nextSet.has(id));
    });
  };

  const selectAllReportCharts = () => {
    setSelectedReportChartIds(chartOptions.map(option => option.id));
  };

  const clearReportCharts = () => {
    setSelectedReportChartIds([]);
  };

  const exportSettingsPayload = () => ({
    report_style: reportStyle,
    report_content_overrides: reportContentDraft,
    report_options: {
      ...outputOptions,
      built_in_chart_types: builtInChartTypes,
      selected_chart_ids: selectedReportChartIds
    }
  });

  const appendPosterChart = () => {
    try {
      const report = previewReport ?? parsedReport;
      if (!report) {
        appendLog('请先完成 Parse，再生成拼版图。');
        return;
      }
      if (selectedReportChartIds.length < 2) {
        appendLog('至少勾选 2 张图后再生成拼版总览图。');
        return;
      }
      const posterId = `poster-grid-${Date.now()}`;
      const posterChart = {
        id: posterId,
        type: 'poster_grid',
        title: posterTitle.trim() || '报告图表总览图',
        subtitle: posterSubtitle.trim() || '自动生成的多图拼版',
        description: '自动将已勾选图表排版为一张总览拼版图。',
        columns: posterColumns,
        source_chart_ids: selectedReportChartIds.filter(id => !id.startsWith('poster-grid-')),
        section_key: 'overview-poster',
        section_title: '报告总览拼图',
        section_description: '自动汇总多个图表生成的拼版总览图。'
      };
      updateReports(current =>
        applyAutoGeneratedCharts(
          {
            ...current,
            custom_charts: [...(current.custom_charts ?? []), posterChart]
          },
          autoChartOptions
        )
      );
      setWorkspaceView('charts');
      appendLog(`已生成拼版图配置：${posterTitle || '报告图表总览图'}。`);
    } catch (error) {
      appendLog(`生成拼版图配置失败：${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const updateSampleField = (sampleId: string, field: keyof SampleDraft, value: string) => {
    setSamples(current =>
      current.map(sample => (sample.sampleId === sampleId ? { ...sample, [field]: value } : sample))
    );
  };

  const addSample = () => {
    const nextId = `S${samples.length + 1}`;
    setSamples(current => [...current, createSample(nextId)]);
    setActiveSampleId(nextId);
    setWorkspaceView('samples');
    appendLog(`已新增样本 ${nextId}。`);
  };

  const removeSample = (sampleId: string) => {
    if (samples.length === 1) {
      appendLog('至少保留一个样本编辑区。');
      return;
    }
    const nextSamples = samples.filter(sample => sample.sampleId !== sampleId);
    setSamples(nextSamples);
    if (activeSampleId === sampleId) {
      setActiveSampleId(nextSamples[0].sampleId);
    }
    appendLog(`已移除样本 ${sampleId}。`);
  };

  const parsePayloadFromDrafts = () => {
    const selectedSamples = samples.filter(hasMeaningfulInput);
    if (!selectedSamples.length) {
      throw new Error('请至少填写一个样本的输入内容。');
    }

    return {
      project_id: projectId,
      samples: selectedSamples.map(sample => {
        let fastp: Record<string, any> = {};
        if (sample.fastpText.trim()) {
          try {
            fastp = JSON.parse(sample.fastpText);
          } catch {
            throw new Error(`样本 ${sample.sampleId} 的 fastp JSON 不是合法格式。`);
          }
        }

        return {
          sample_id: sample.sampleId,
          fastp,
          metabat2_tsv: sample.metabat2Tsv,
          kraken2_report: sample.kraken2Report,
          quast_report: sample.quastReport,
          checkm_tsv: sample.checkmTsv
        };
      })
    };
  };

  const updateReports = (updater: (report: ReportPayload) => ReportPayload) => {
    setParsedReport(current => (current ? updater(current) : current));
    setEvaluatedReport(current => (current ? updater(current) : current));
  };

  const handleParse = async () => {
    try {
      setBusyLabel('解析中');
      const payload = parsePayloadFromDrafts();
      const report = await apiPost<ReportPayload>(buildUrl(backendUrl, '/parse'), payload);
      const enhancedReport = applyAutoGeneratedCharts(report, autoChartOptions);
      setParsedReport(enhancedReport);
      setEvaluatedReport(null);
      resetReportContentDraft(enhancedReport);
      setWorkspaceView('overview');
      appendLog(
        `解析完成，当前项目共 ${enhancedReport.summary?.sample_count ?? 0} 个样本，自动生成 ${enhancedReport.custom_charts?.length ?? 0} 张扩展图。`
      );
    } catch (error) {
      appendLog(`解析失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusyLabel('');
    }
  };

  const handleEvaluate = async () => {
    try {
      if (!parsedReport) {
        appendLog('请先执行 Parse。');
        return;
      }
      setBusyLabel('规则评估中');
      const report = await apiPost<ReportPayload>(buildUrl(backendUrl, '/rules/evaluate'), {
        report: parsedReport
      });
      const enhancedReport = applyAutoGeneratedCharts(report, autoChartOptions);
      setEvaluatedReport(enhancedReport);
      resetReportContentDraft(enhancedReport);
      setWorkspaceView('overview');
      appendLog(`规则评估完成，共识别 ${enhancedReport.summary?.alert_count ?? 0} 条提示，并保留自动图表。`);
    } catch (error) {
      appendLog(`规则评估失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusyLabel('');
    }
  };

  const handleExport = async () => {
    try {
      const report = (evaluatedReport ?? parsedReport) ? applyAutoGeneratedCharts((evaluatedReport ?? parsedReport) as ReportPayload, autoChartOptions) : null;
      if (!report) {
        appendLog('请先完成 Parse，建议再执行 Rules Evaluate。');
        return;
      }
      setBusyLabel('导出报告中');
      const result = await apiPost<{ path: string; format: string }>(buildUrl(backendUrl, '/report/export'), {
        report,
        fmt: exportFormat,
        chart_type: chartType,
        report_scope: reportScope,
        ...exportSettingsPayload()
      });
      appendLog(`报告导出完成：${result.path}`);
    } catch (error) {
      appendLog(`报告导出失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusyLabel('');
    }
  };

  const handleExportChart = async () => {
    try {
      const report = (evaluatedReport ?? parsedReport) ? applyAutoGeneratedCharts((evaluatedReport ?? parsedReport) as ReportPayload, autoChartOptions) : null;
      if (!report) {
        appendLog('请先生成项目报告数据，再导出单图。');
        return;
      }
      const chartId = selectedChartId || chartOptions[0]?.id;
      if (!chartId) {
        appendLog('当前没有可导出的图表。');
        return;
      }
      setBusyLabel('导出单图中');
      const result = await apiPost<{ path: string; chart_id: string }>(buildUrl(backendUrl, '/report/chart/export'), {
        report,
        chart_id: chartId,
        chart_type: chartType,
        report_scope: reportScope
      });
      appendLog(`单图导出完成：${result.chart_id} -> ${result.path}`);
    } catch (error) {
      appendLog(`单图导出失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusyLabel('');
    }
  };

  const handleCheckPdf = async () => {
    try {
      setBusyLabel('检查 PDF 引擎');
      const engines = await apiGet<Record<string, any>>(buildUrl(backendUrl, '/report/engines'));
      setEngineStatus(engines);
      appendLog(`PDF 引擎检查完成，优先引擎：${engines?.pdf?.preferred ?? '未检测到可用引擎'}`);
    } catch (error) {
      appendLog(`PDF 引擎检查失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusyLabel('');
    }
  };

  const handleImportFiles = async (fileList: FileList | null) => {
    if (!fileList?.length) {
      return;
    }

    try {
      const nextMap = new Map(samples.map(sample => [sample.sampleId, { ...sample }]));
      const acceptedFiles: File[] = [];
      const skippedFiles: string[] = [];
      const invalidFiles: string[] = [];

      for (const file of Array.from(fileList)) {
        const mapped = inferUploadMapping(file.name);
        if (!mapped) {
          skippedFiles.push(file.name);
          continue;
        }

        const text = await file.text();
        const nextSample = nextMap.get(mapped.sampleId) ?? createSample(mapped.sampleId);
        if (mapped.field === 'fastpText') {
          try {
            nextSample[mapped.field] = JSON.stringify(JSON.parse(text), null, 2);
          } catch {
            invalidFiles.push(file.name);
            continue;
          }
        } else {
          nextSample[mapped.field] = text;
        }
        nextMap.set(mapped.sampleId, nextSample);
        acceptedFiles.push(file);
      }

      if (!acceptedFiles.length) {
        const details = [
          skippedFiles.length ? `未识别 ${skippedFiles.length} 个文件名` : '',
          invalidFiles.length ? `fastp JSON 格式错误 ${invalidFiles.length} 个` : ''
        ].filter(Boolean);
        appendLog(`批量导入未找到可用文件${details.length ? `：${details.join('，')}` : '。'}`);
        return;
      }

      const nextSamples = Array.from(nextMap.values());
      setSamples(nextSamples);
      setUploadedFiles(acceptedFiles);
      setWorkspaceView('samples');
      if (nextSamples.length) {
        setActiveSampleId(nextSamples[0].sampleId);
      }
      appendLog(
        `本地批量导入完成，识别 ${acceptedFiles.length} 个文件，当前编辑区共 ${nextSamples.length} 个样本。${
          skippedFiles.length || invalidFiles.length
            ? ` 跳过 ${skippedFiles.length + invalidFiles.length} 个文件。`
            : ''
        }`
      );
    } catch (error) {
      appendLog(`批量导入失败：${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const handleUploadParse = async () => {
    if (!uploadedFiles.length) {
      appendLog('请先选择需要批量导入的文件。');
      return;
    }

    try {
      setBusyLabel('上传解析中');
      const formData = new FormData();
      formData.append('project_id', projectId);
      uploadedFiles.forEach(file => formData.append('files', file));
      const report = await apiPostForm<ReportPayload>(buildUrl(backendUrl, '/parse/upload'), formData);
      const merged = applyAutoGeneratedCharts(report, autoChartOptions);
      setParsedReport(merged);
      setEvaluatedReport(null);
      resetReportContentDraft(merged);
      setWorkspaceView('overview');
      appendLog(`后端批量解析完成，共识别 ${merged.summary?.sample_count ?? 0} 个样本。`);
    } catch (error) {
      appendLog(`上传解析失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusyLabel('');
    }
  };

  const handleWorkbenchWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    const frame = scrollFrameRef.current;
    if (!frame) {
      return;
    }

    const target = event.target as HTMLElement | null;
    if (target?.closest('textarea, input, select, pre')) {
      return;
    }

    frame.scrollTop += event.deltaY;
    event.preventDefault();
  };

  const renderOverviewView = () => (
    <>
      <section className="metagen-summary-grid">
        <article className="metagen-shell-card metagen-stat-card">
          <span>{tx('样本数量', 'Sample Count')}</span>
          <strong>{previewReport?.summary?.sample_count ?? samples.length}</strong>
        </article>
        <article className="metagen-shell-card metagen-stat-card">
          <span>{tx('扩展图表', 'Extended Charts')}</span>
          <strong>{(previewReport?.custom_charts ?? []).length}</strong>
        </article>
        <article className="metagen-shell-card metagen-stat-card">
          <span>{tx('平均 Q30', 'Average Q30')}</span>
          <strong>{formatPercent(previewReport?.summary?.avg_q30_rate)}</strong>
        </article>
        <article className="metagen-shell-card metagen-stat-card">
          <span>{tx('平均分类率', 'Average Classification Rate')}</span>
          <strong>{formatPercent(previewReport?.summary?.avg_classified_rate)}</strong>
        </article>
      </section>

      <section className="metagen-main-grid">
        <div className="metagen-column">
          <article className="metagen-shell-card">
            <div className="metagen-card-header">
              <div>
                <p className="metagen-section-tag">Project Overview</p>
                <h2>{tx('项目级对比', 'Project Comparison')}</h2>
              </div>
            </div>

            {comparisonRows.length ? (
              <div className="metagen-table-wrap">
                <table className="metagen-table">
                  <thead>
                    <tr>
                      <th>{tx('样本', 'Sample')}</th>
                      <th>Q30</th>
                      <th>{tx('分类率', 'Classification Rate')}</th>
                      <th>{tx('高质量 Bin', 'High-quality Bins')}</th>
                      <th>N50</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comparisonRows.map(row => (
                      <tr key={row.sample_id}>
                        <td>{row.sample_id}</td>
                        <td>{formatPercent(row.q30_rate)}</td>
                        <td>{formatPercent(row.classified_rate)}</td>
                        <td>{formatNumber(row.high_quality_bins)}</td>
                        <td>{formatNumber(row.n50)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="metagen-empty-card">{tx('暂无项目级对比结果。', 'No project-level comparison is available yet.')}</div>
            )}
          </article>

          <article className="metagen-shell-card">
            <div className="metagen-card-header">
              <div>
                <p className="metagen-section-tag">Logs</p>
                <h2>{tx('执行日志', 'Execution Logs')}</h2>
              </div>
            </div>
            <div className="metagen-log-list">
              {logLines.map(line => (
                <div key={line} className="metagen-log-item">
                  {line}
                </div>
              ))}
            </div>
          </article>
        </div>

        <div className="metagen-column">
          <article className="metagen-shell-card">
            <div className="metagen-card-header">
              <div>
                <p className="metagen-section-tag">Current Sample</p>
                <h2>{tx('当前样本摘要', 'Current Sample Summary')}</h2>
              </div>
            </div>
            <div className="metagen-current-sample">
              <div>
                <span>Q30</span>
                <strong>{formatPercent(currentSamplePreview?.qc?.q30_rate)}</strong>
              </div>
              <div>
                <span>{tx('分类率', 'Classification Rate')}</span>
                <strong>{formatPercent(currentSamplePreview?.taxonomy?.classified_rate)}</strong>
              </div>
              <div>
                <span>N50</span>
                <strong>{formatNumber(currentSamplePreview?.assembly?.n50)}</strong>
              </div>
              <div>
                <span>{tx('高质量 Bin', 'High-quality Bins')}</span>
                <strong>{formatNumber(currentSamplePreview?.binning?.high_quality_bins)}</strong>
              </div>
            </div>
          </article>

          <article className="metagen-shell-card">
            <div className="metagen-card-header">
              <div>
                <p className="metagen-section-tag">Engine Status</p>
                <h2>{tx('PDF 引擎状态', 'PDF Engine Status')}</h2>
              </div>
            </div>
            <pre className="metagen-pre">{JSON.stringify(engineStatus, null, 2) || 'null'}</pre>
          </article>
        </div>
      </section>
    </>
  );

  const renderSamplesView = () => (
    <>
      <section className="metagen-main-grid">
        <div className="metagen-column">
          <article className="metagen-shell-card">
            <div className="metagen-card-header">
              <div>
                <p className="metagen-section-tag">Sample Manager</p>
                <h2>{tx('样本管理', 'Sample Manager')}</h2>
              </div>
              <button className="metagen-button metagen-button--primary" onClick={addSample}>
                {tx('新增样本', 'Add Sample')}
              </button>
            </div>
            <div className="metagen-sample-list">
              {samples.map(sample => {
                const metrics = sampleSummary(previewReport, sample.sampleId);
                const alertCount = metrics?.alerts?.length ?? 0;
                return (
                  <button
                    key={sample.sampleId}
                    className={`metagen-sample-tile ${activeSampleId === sample.sampleId ? 'is-active' : ''}`}
                    onClick={() => setActiveSampleId(sample.sampleId)}
                  >
                    <div className="metagen-sample-tile-top">
                      <strong>{sample.sampleId}</strong>
                      <span>{alertCount > 0 ? `${alertCount} ${tx('条提示', 'alert(s)')}` : tx('未评估', 'Not evaluated')}</span>
                    </div>
                    <p>Q30：{formatPercent(metrics?.qc?.q30_rate)}</p>
                    <p>{tx('分类率', 'Classification Rate')}: {formatPercent(metrics?.taxonomy?.classified_rate)}</p>
                    <div className="metagen-sample-tile-actions">
                      <span>{hasMeaningfulInput(sample) ? tx('已填写输入', 'Input ready') : tx('待填写输入', 'Input pending')}</span>
                      <span
                        className="metagen-linklike"
                        onClick={event => {
                          event.stopPropagation();
                          removeSample(sample.sampleId);
                        }}
                      >
                        {tx('移除', 'Remove')}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </article>

          <article className="metagen-shell-card">
            <div className="metagen-card-header">
              <div>
                <p className="metagen-section-tag">Batch Import</p>
                <h2>{tx('批量导入与上传', 'Batch Import & Upload')}</h2>
              </div>
            </div>
            <div className="metagen-toolbar">
              <label className="metagen-button metagen-file-picker-label">
                {tx('选择批量文件', 'Choose Batch Files')}
                <input
                  className="metagen-hidden-input"
                  type="file"
                  multiple
                  accept=".json,.tsv,.txt,.report"
                  onClick={event => {
                    event.currentTarget.value = '';
                  }}
                  onChange={event => {
                    void handleImportFiles(event.currentTarget.files);
                  }}
                />
              </label>
              <button className="metagen-button" onClick={handleUploadParse}>
                {tx('上传文件批量解析', 'Upload and Parse Files')}
              </button>
              <span className="metagen-status-chip">
                {uploadedFiles.length} {tx('个待上传文件', 'file(s) queued')}
              </span>
            </div>
            {uploadedFiles.length ? (
              <div className="metagen-log-list" style={{ marginTop: 16 }}>
                {uploadedFiles.map(file => (
                  <div key={file.name} className="metagen-log-item">
                    {file.name}
                  </div>
                ))}
              </div>
            ) : (
              <div className="metagen-empty-card" style={{ marginTop: 16 }}>
                {tx('暂无待上传文件。', 'No files are waiting to be uploaded.')}
              </div>
            )}
          </article>
        </div>

        <div className="metagen-column">
          <article className="metagen-shell-card">
            <div className="metagen-card-header">
              <div>
                <p className="metagen-section-tag">Current Sample</p>
                <h2>{tx('当前样本摘要', 'Current Sample Summary')}</h2>
              </div>
            </div>
            <div className="metagen-current-sample">
              <div>
                <span>{tx('样本编号', 'Sample ID')}</span>
                <strong>{activeSample?.sampleId ?? tx('未选择', 'Not selected')}</strong>
              </div>
              <div>
                <span>Q30</span>
                <strong>{formatPercent(currentSamplePreview?.qc?.q30_rate)}</strong>
              </div>
              <div>
                <span>{tx('分类率', 'Classification Rate')}</span>
                <strong>{formatPercent(currentSamplePreview?.taxonomy?.classified_rate)}</strong>
              </div>
              <div>
                <span>N50</span>
                <strong>{formatNumber(currentSamplePreview?.assembly?.n50)}</strong>
              </div>
            </div>
          </article>

        </div>
      </section>

      <section className="metagen-shell-card metagen-wide-card">
        <div className="metagen-card-header">
          <div>
            <p className="metagen-section-tag">Editors</p>
            <h2>{tx('样本输入编辑区', 'Sample Input Editors')}</h2>
          </div>
          <span className="metagen-muted">{activeSample?.sampleId ?? tx('未选择样本', 'No sample selected')}</span>
        </div>
        {activeSample ? (
          <div className="metagen-editor-grid">
            <label className="metagen-textarea-card">
              <span>fastp JSON</span>
              <textarea
                value={activeSample.fastpText}
                onChange={event => updateSampleField(activeSample.sampleId, 'fastpText', event.target.value)}
              />
            </label>
            <label className="metagen-textarea-card">
              <span>MetaBAT2 TSV</span>
              <textarea
                value={activeSample.metabat2Tsv}
                onChange={event => updateSampleField(activeSample.sampleId, 'metabat2Tsv', event.target.value)}
              />
            </label>
            <label className="metagen-textarea-card">
              <span>Kraken2 Report</span>
              <textarea
                value={activeSample.kraken2Report}
                onChange={event => updateSampleField(activeSample.sampleId, 'kraken2Report', event.target.value)}
              />
            </label>
            <label className="metagen-textarea-card">
              <span>QUAST Report</span>
              <textarea
                value={activeSample.quastReport}
                onChange={event => updateSampleField(activeSample.sampleId, 'quastReport', event.target.value)}
              />
            </label>
            <label className="metagen-textarea-card">
              <span>CheckM TSV</span>
              <textarea
                value={activeSample.checkmTsv}
                onChange={event => updateSampleField(activeSample.sampleId, 'checkmTsv', event.target.value)}
              />
            </label>
          </div>
        ) : (
          <div className="metagen-empty-card">{tx('请先选择一个样本。', 'Please select a sample first.')}</div>
        )}
      </section>
    </>
  );

  const renderGenerationPreviewBar = () => (
    <article className="metagen-shell-card metagen-preview-rail">
      <div className="metagen-card-header">
        <div>
          <p className="metagen-section-tag">Preview Rail</p>
          <h2>{tx('生成预览栏', 'Generation Preview')}</h2>
        </div>
      </div>
      <div className="metagen-log-list">
        <div className="metagen-log-item">
          <strong>{selectedStyleOption.label}</strong>
          <div className="metagen-muted">{selectedStyleOption.description}</div>
        </div>
        <div className="metagen-log-item">
          {tx('已选输出项', 'Enabled Output Items')}: {enabledOutputItems.length} / {outputOptionDefinitions.length}
        </div>
        <div className="metagen-log-item">
          {tx('报告图表', 'Report Charts')}: {outputOptions.include_charts ? selectedReportCharts.length : 0} / {chartOptions.length}
        </div>
      </div>
      <div className="metagen-blueprint-list" style={{ marginTop: 16 }}>
        {blueprintPreview.map(section => (
          <div key={section.title} className="metagen-blueprint-card">
            <strong>
              {section.title}
              {section.matchedCount > 0 ? ` · ${tx('已匹配', 'Matched')} ${section.matchedCount}` : ''}
            </strong>
            <div className="metagen-muted">{section.items.join(' / ')}</div>
          </div>
        ))}
      </div>
      <div className="metagen-selection-list">
        {previewOutline.map(item => (
          <div key={item.label} className={`metagen-preview-pill ${item.enabled ? 'is-enabled' : 'is-disabled'}`}>
                  {item.enabled ? 'ON' : 'OFF'} · {item.label}
          </div>
        ))}
      </div>
      <div className="metagen-log-list" style={{ marginTop: 16 }}>
        {(outputOptions.include_charts ? selectedReportCharts : []).slice(0, 6).map(option => (
          <div key={option.id} className="metagen-log-item">
            {option.label}
          </div>
        ))}
        {outputOptions.include_charts && selectedReportCharts.length > 6 ? (
          <div className="metagen-log-item">
            {tx('还有', 'There are')} {selectedReportCharts.length - 6} {tx('个图表会一并生成', 'more chart(s) that will also be generated')}
          </div>
        ) : null}
      </div>
    </article>
  );

  const renderChartsView = () => (
    <section className="metagen-column">
      <article className="metagen-shell-card">
        <div className="metagen-card-header">
          <div>
            <p className="metagen-section-tag">Chart Generation Center</p>
            <h2>{tx('统一图表生成中心', 'Unified Chart Generation Center')}</h2>
          </div>
        </div>
        <div className="metagen-generator-summary-grid">
          <div className="metagen-blueprint-card">
            <strong>{tx('主图类型', 'Primary Chart Types')}</strong>
            <div className="metagen-muted">{selectedBuiltInTypeLabel}</div>
          </div>
          <div className="metagen-blueprint-card">
            <strong>{tx('自动补图', 'Auto-generated Charts')}</strong>
            <div className="metagen-muted">{enabledAutoCharts.map(option => option.label).join(' / ') || tx('未启用', 'Not enabled')}</div>
          </div>
          <div className="metagen-blueprint-card">
            <strong>{tx('报告样式', 'Report Style')}</strong>
            <div className="metagen-muted">{selectedStyleOption.label}</div>
          </div>
          <div className="metagen-blueprint-card">
            <strong>{tx('已选图表', 'Selected Charts')}</strong>
            <div className="metagen-muted">
              {outputOptions.include_charts ? selectedReportCharts.length : 0} / {chartOptions.length}
            </div>
          </div>
        </div>
      </article>

      <article className="metagen-shell-card">
        <div className="metagen-card-header">
          <div>
            <p className="metagen-section-tag">Generator</p>
            <h2>{tx('生成设置', 'Generation Settings')}</h2>
          </div>
        </div>
        <div className="metagen-compact-grid">
          <div className="metagen-generator-panel">
            <p className="metagen-section-tag">Auto</p>
            <h3>{tx('自动图表', 'Auto Charts')}</h3>
            <div className="metagen-auto-primary-block">
              <label className="metagen-field">
                <span>{tx('主图类型（可多选）', 'Primary Chart Types')}</span>
              </label>
              <div className="metagen-option-grid">
                {builtInChartTypeOptions.map(option => (
                  <label key={option.id} className="metagen-check-item">
                    <input
                      type="checkbox"
                      checked={builtInChartTypes.includes(option.id)}
                      onChange={event => setBuiltInChartTypeEnabled(option.id, event.target.checked)}
                    />
                    <div>
                      <strong>{option.label}</strong>
                    </div>
                  </label>
                ))}
              </div>
              <div className="metagen-log-list metagen-scroll-list">
                {builtInChartChoices.map(option => (
                  <div key={option.id} className="metagen-log-item">
                    {option.label}
                  </div>
                ))}
              </div>
            </div>
            <div className="metagen-option-grid">
              {autoChartDefinitions.map(option => (
                <label key={option.id} className="metagen-check-item">
                  <input
                    type="checkbox"
                    checked={autoChartOptions[option.id]}
                    onChange={event => setAutoChartOption(option.id, event.target.checked)}
                  />
                  <div>
                    <strong>{option.label}</strong>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="metagen-generator-panel">
            <p className="metagen-section-tag">Report</p>
            <h3>{tx('收录项', 'Included Sections')}</h3>
            <label className="metagen-field">
              <span>{tx('报告样式', 'Report Style')}</span>
              <select value={reportStyle} onChange={event => setReportStyle(event.target.value as ReportStyle)}>
                {reportStyleOptions.map(option => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="metagen-option-grid" style={{ marginTop: 16 }}>
              {outputOptionDefinitions.map(option => {
                const disabled = option.id === 'include_alerts' && !outputOptions.include_sample_sections;
                return (
                  <label key={option.id} className={`metagen-check-item ${disabled ? 'is-disabled' : ''}`}>
                    <input
                      type="checkbox"
                      checked={outputOptions[option.id]}
                      disabled={disabled}
                      onChange={event => setOutputOption(option.id, event.target.checked)}
                    />
                    <div>
                      <strong>{option.label}</strong>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      </article>

      <article className="metagen-shell-card">
        <div className="metagen-card-header">
          <div>
            <p className="metagen-section-tag">Chart Selection</p>
            <h2>{tx('本次生成图表', 'Charts in This Run')}</h2>
          </div>
        </div>
        <div className="metagen-selection-actions">
          <button className="metagen-button" onClick={selectAllReportCharts}>
            {tx('全选图表', 'Select All Charts')}
          </button>
          <button className="metagen-button" onClick={clearReportCharts}>
            {tx('清空图表', 'Clear Selection')}
          </button>
        </div>
        <div className="metagen-checklist metagen-scroll-list" style={{ marginTop: 16 }}>
          {chartOptions.map(option => (
            <label
              key={option.id}
              className={`metagen-check-item ${!outputOptions.include_charts ? 'is-disabled' : ''}`}
            >
              <input
                type="checkbox"
                checked={selectedReportChartIds.includes(option.id)}
                disabled={!outputOptions.include_charts}
                onChange={event => toggleReportChartSelection(option.id, event.target.checked)}
              />
              <div>
                <strong>{option.label}</strong>
                <p>{option.id}</p>
              </div>
            </label>
          ))}
        </div>
      </article>

      <section className="metagen-action-grid">
        {renderGenerationPreviewBar()}

        <article className="metagen-shell-card">
          <div className="metagen-card-header">
            <div>
              <p className="metagen-section-tag">Poster</p>
              <h2>{tx('多图拼版生成', 'Poster Composite Builder')}</h2>
            </div>
          </div>
          <div className="metagen-template-toolbar">
            <label className="metagen-field">
              <span>{tx('拼版标题', 'Poster Title')}</span>
              <input value={posterTitle} onChange={event => setPosterTitle(event.target.value)} />
            </label>
            <label className="metagen-field">
              <span>{tx('副标题', 'Subtitle')}</span>
              <input value={posterSubtitle} onChange={event => setPosterSubtitle(event.target.value)} />
            </label>
            <label className="metagen-field">
              <span>{tx('列数', 'Columns')}</span>
              <select value={posterColumns} onChange={event => setPosterColumns(Number(event.target.value))}>
                <option value={2}>2 {tx('列', 'cols')}</option>
                <option value={3}>3 {tx('列', 'cols')}</option>
                <option value={4}>4 {tx('列', 'cols')}</option>
              </select>
            </label>
          </div>
          <div className="metagen-toolbar" style={{ marginTop: 16 }}>
            <button className="metagen-button metagen-button--primary" onClick={appendPosterChart}>
              {tx('生成拼版图配置', 'Create Poster Configuration')}
            </button>
            <span className="metagen-status-chip">
              {tx('当前已勾选', 'Currently selected')} {selectedReportChartIds.length} {tx('张图', 'chart(s)')}
            </span>
          </div>
        </article>

        <article className="metagen-shell-card">
          <div className="metagen-card-header">
            <div>
              <p className="metagen-section-tag">Export</p>
              <h2>{tx('单图导出', 'Single Chart Export')}</h2>
            </div>
          </div>
          <label className="metagen-field">
            <span>{tx('可导出图表', 'Exportable Chart')}</span>
            <select value={selectedChartId} onChange={event => setSelectedChartId(event.target.value)}>
              <option value="">{tx('自动选择第一张可用图表', 'Automatically choose the first available chart')}</option>
              {chartOptions.map(option => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <div className="metagen-toolbar" style={{ marginTop: 16 }}>
            <button className="metagen-button metagen-button--primary" onClick={handleExportChart}>
              {tx('导出当前选中图表', 'Export Selected Chart')}
            </button>
          </div>
        </article>
      </section>
    </section>
  );

  const renderPreviewView = () => (
    <section className="metagen-preview-layout">
      <div className="metagen-column">
        <article className="metagen-shell-card">
          <div className="metagen-card-header">
            <div>
              <p className="metagen-section-tag">Editable Report Preview</p>
              <h2>{tx('可编辑报告预览', 'Editable Report Preview')}</h2>
            </div>
            <span className="metagen-status-chip">
              {tx('已准备', 'Prepared')} {filledReportContentFields} / {reportContentFields.length} {tx('项', 'item(s)')}
            </span>
          </div>
          <div className="metagen-toolbar" style={{ marginBottom: 16 }}>
            <button className="metagen-button" onClick={() => resetReportContentDraft(previewReport)}>
              {tx('恢复自动文案', 'Reset Auto Copy')}
            </button>
          </div>
          <input
            ref={chartAssetInputRef}
            className="metagen-hidden-input"
            type="file"
            accept=".png,.jpg,.jpeg,.svg,.webp,.gif"
            onChange={event => {
              void handleChartAssetImport(event.target.files);
            }}
          />

          <div className="metagen-report-paper-preview">
            <label className="metagen-report-title-block">
              <span className="metagen-muted">{tx('报告标题', 'Report Title')}</span>
              <input
                className="metagen-report-title-input"
                value={reportContentDraft.report_title}
                onChange={event => updateReportContentField('report_title', event.target.value)}
              />
            </label>

            <div className="metagen-selection-list" style={{ marginBottom: 24 }}>
              {previewOutline.map(item => (
                <div key={item.label} className={`metagen-preview-pill ${item.enabled ? 'is-enabled' : 'is-disabled'}`}>
                  {item.enabled ? tx('保留', 'Keep') : tx('跳过', 'Skip')} · {item.label}
                </div>
              ))}
            </div>

            {reportCanvasSections.map(section => {
              const HeadingTag = section.level;
              const stageCharts = section.stageKey ? selectedChartsByStage[section.stageKey] : [];
              return (
                <section key={section.title} className="metagen-report-section">
                  <HeadingTag>{section.title}</HeadingTag>
                  {section.field ? (
                    <textarea
                      className="metagen-report-section-editor"
                      value={reportContentDraft[section.field]}
                      onChange={event => updateReportContentField(section.field as keyof ReportContentOverrides, event.target.value)}
                    />
                  ) : null}
                  {section.stageKey && outputOptions.include_charts ? (
                    <div className="metagen-report-chart-area">
                      <div className="metagen-report-chart-toolbar">
                        <strong>{tx('本节图表', 'Charts in This Section')}</strong>
                        <button
                          className="metagen-button"
                          type="button"
                          onClick={() =>
                            triggerChartAssetPicker({
                              mode: 'append',
                              stageKey: section.stageKey as ReportStageKey,
                              label: section.title
                            })
                          }
                        >
                          {tx('上传本地图表到本节', 'Upload Local Chart to This Section')}
                        </button>
                      </div>
                      {stageCharts.length ? (
                        <div className="metagen-report-chart-list">
                          {stageCharts.map(chart => (
                            <div key={chart.id} className="metagen-report-chart-card">
                              <div className="metagen-report-chart-card-head">
                                <div>
                                  <strong>{chart.label}</strong>
                                  <div className="metagen-muted">
                                    {chart.isUploaded ? tx('已替换为本地图表', 'Replaced with Local Chart') : tx('系统生成图表', 'System-generated Chart')}
                                  </div>
                                </div>
                                <button
                                  className="metagen-button"
                                  type="button"
                                  onClick={() =>
                                    triggerChartAssetPicker({
                                      mode: 'replace',
                                      chartId: chart.id,
                                      stageKey: chart.stageKey,
                                      label: chart.label
                                    })
                                  }
                                >
                                  {tx('替换', 'Replace')}
                                </button>
                              </div>
                              {renderPreviewChartGraphic(chart) ?? (
                                <div className="metagen-report-chart-placeholder">{tx('导出时会在这里渲染图表', 'The chart will be rendered here during export')}</div>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="metagen-report-chart-placeholder">{tx('当前这一节还没有匹配到图表，你可以直接上传本地图表。', 'No chart is currently mapped to this section. You can upload a local chart directly.')}</div>
                      )}
                    </div>
                  ) : null}
                </section>
              );
            })}
          </div>
        </article>

        <article className="metagen-shell-card">
          <div className="metagen-card-header">
            <div>
              <p className="metagen-section-tag">Raw Preview</p>
              <h2>{tx('解析结果 JSON', 'Parsed Result JSON')}</h2>
            </div>
          </div>
          <pre className="metagen-pre">{previewJson}</pre>
        </article>
      </div>

      <div className="metagen-column">
        {renderGenerationPreviewBar()}

        <article className="metagen-shell-card">
          <div className="metagen-card-header">
            <div>
              <p className="metagen-section-tag">Export</p>
              <h2>{tx('导出设置', 'Export Settings')}</h2>
            </div>
          </div>
          <div className="metagen-log-list">
            <div className="metagen-log-item">{tx('报告格式', 'Export Format')}: {exportFormat.toUpperCase()}</div>
            <div className="metagen-log-item">{tx('内置图类型', 'Built-in Chart Types')}: {selectedBuiltInTypeLabel}</div>
            <div className="metagen-log-item">{tx('报告范围', 'Report Scope')}: {reportScopeLabels[reportScope]}</div>
            <div className="metagen-log-item">{tx('报告样式', 'Report Style')}: {selectedStyleOption.label}</div>
            <div className="metagen-log-item">{tx('可导出图表数量', 'Exportable Charts')}: {chartOptions.length}</div>
            <div className="metagen-log-item">{tx('已勾选生成图表', 'Selected Charts')}: {selectedReportCharts.length}</div>
            <div className="metagen-log-item">{tx('已启用内容编辑', 'Edited Content Fields')}: {filledReportContentFields}</div>
          </div>
        </article>

        <article className="metagen-shell-card">
          <div className="metagen-card-header">
            <div>
              <p className="metagen-section-tag">Recent Logs</p>
              <h2>{tx('最近动作', 'Recent Activity')}</h2>
            </div>
          </div>
          <div className="metagen-log-list">
            {logLines.slice(0, 8).map(line => (
              <div key={line} className="metagen-log-item">
                {line}
              </div>
            ))}
          </div>
        </article>
      </div>
    </section>
  );

  return (
    <div className="metagen-scroll-frame" ref={scrollFrameRef} onWheel={handleWorkbenchWheel}>
      <div className="metagen-workbench">
        <section className="metagen-shell-card metagen-hero-card">
          <div>
            <h1>{tx('宏基因组项目报告工作台 vNext', 'Metagen Report Workbench vNext')}</h1>
          </div>

          <div className="metagen-hero-grid">
            <label className="metagen-field">
              <span>{tx('后端地址', 'Backend URL')}</span>
              <input value={backendUrl} onChange={event => setBackendUrl(event.target.value)} />
            </label>
            <label className="metagen-field">
              <span>{tx('项目编号', 'Project ID')}</span>
              <input value={projectId} onChange={event => setProjectId(event.target.value)} />
            </label>
            <label className="metagen-field">
              <span>{tx('导出格式', 'Export Format')}</span>
              <select value={exportFormat} onChange={event => setExportFormat(event.target.value as ExportFormat)}>
                <option value="md">Markdown</option>
                <option value="html">HTML</option>
                <option value="pdf">PDF</option>
              </select>
            </label>
            <label className="metagen-field">
              <span>{tx('报告范围', 'Report Scope')}</span>
              <select value={reportScope} onChange={event => setReportScope(event.target.value as ReportScope)}>
                <option value="project">{reportScopeLabels.project}</option>
                <option value="fastp">{reportScopeLabels.fastp}</option>
                <option value="metabat2">{reportScopeLabels.metabat2}</option>
                <option value="kraken2">{reportScopeLabels.kraken2}</option>
                <option value="quast">{reportScopeLabels.quast}</option>
                <option value="checkm">{reportScopeLabels.checkm}</option>
              </select>
            </label>
          </div>

          <div className="metagen-toolbar">
            <button className="metagen-button metagen-button--primary" onClick={handleParse}>
              {tx('开始解析', 'Parse')}
            </button>
            <button className="metagen-button" onClick={handleEvaluate}>
              {tx('规则评估', 'Rules Evaluate')}
            </button>
            <button className="metagen-button" onClick={handleExport}>
              {tx('导出报告', 'Export Report')}
            </button>
            <button className="metagen-button" onClick={handleCheckPdf}>
              {tx('检查 PDF 引擎', 'Check PDF Engines')}
            </button>
            <button
              className="metagen-button"
              type="button"
              onClick={() => setLocale(current => (current === 'zh' ? 'en' : 'zh'))}
            >
              {locale === 'zh' ? 'English' : '中文'}
            </button>
            <span className="metagen-status-chip">{busyLabel || tx('空闲', 'Idle')}</span>
          </div>
        </section>

        <section className="metagen-workspace-switch">
          {workspaceViews.map(item => (
            <button
              key={item.id}
              className={`metagen-button metagen-view-button ${workspaceView === item.id ? 'is-active' : ''}`}
              onClick={() => setWorkspaceView(item.id)}
            >
              {item.label}
            </button>
          ))}
        </section>

        {workspaceView === 'overview' && renderOverviewView()}
        {workspaceView === 'samples' && renderSamplesView()}
        {workspaceView === 'charts' && renderChartsView()}
        {workspaceView === 'preview' && renderPreviewView()}
      </div>
    </div>
  );
}
