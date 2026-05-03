import React, { useEffect, useMemo, useState } from 'react';
import { apiGet, apiPost, apiPostForm } from '../api';

type StageId = 'project' | 'import' | 'parse' | 'rules' | 'charts' | 'editor' | 'export' | 'history';
type ExportFormat = 'md' | 'html' | 'pdf';
type ChartType = 'bar' | 'line' | 'radar' | 'cca_rda';
type ReportScope = 'project' | 'fastp' | 'metabat2' | 'kraken2' | 'quast' | 'checkm';
type ReportStyle = 'standard' | 'presentation' | 'audit';

type ChartOption = {
  id: string;
  label: string;
};

type ChartProtocolDraft = Record<string, any> & {
  id?: string;
  type?: string;
  title?: string;
  section?: string;
  data_source?: string;
  data?: Record<string, any>;
  style?: Record<string, any>;
  caption?: {
    summary?: string;
    interpretation?: string;
    evidence?: Array<Record<string, any>>;
  };
  include_in_report?: boolean;
};

type ChartSpecMeta = {
  id: string;
  title: string;
  description?: string;
  explanation?: string;
  type?: string;
  section?: string;
  section_title?: string;
  report_stage?: string;
  report_stage_title?: string;
  data_source?: string;
  include_in_report?: boolean;
  caption?: Record<string, any>;
  evidence?: Array<Record<string, any>>;
  export_extension?: string;
  source_path?: string | null;
};

type SampleDraft = {
  id: string;
  name: string;
  group: string;
  source: string;
  batch: string;
  treatment: string;
  timepoint: string;
  rawFiles: string;
  functionJson: string;
  fastpJson: string;
  kraken2Report: string;
  metabat2Tsv: string;
  quastReport: string;
  checkmTsv: string;
};

type ReportPayload = Record<string, any> & {
  summary?: Record<string, any>;
  samples?: Array<Record<string, any>>;
  comparison?: { rows?: Array<Record<string, any>> };
  custom_charts?: Array<Record<string, any>>;
  evidence?: Array<Record<string, any>>;
  analysis_runs?: Array<Record<string, any>>;
};

type ProjectSummary = {
  id: string;
  name: string;
  created_at?: string;
  updated_at?: string;
  sample_count?: number | null;
  export_count?: number;
  latest_exported_at?: string | null;
  latest_export_format?: string | null;
};

type ProjectExportRecord = {
  id: string;
  version: number;
  format: string;
  path: string;
  exported_at: string;
  settings?: Record<string, any>;
  report_summary?: Record<string, any>;
  sample_ids?: string[];
};

type StoredProject = ProjectSummary & {
  files?: Array<Record<string, any>>;
  exports?: ProjectExportRecord[];
  latest_report?: ReportPayload | null;
};

type ProjectFileStatus = {
  filename: string;
  status: 'parsed' | 'skipped' | 'error';
  sample_id?: string | null;
  field?: string | null;
  error?: string | null;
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

type OutputOptions = {
  include_charts: boolean;
  include_overview: boolean;
  include_comparison: boolean;
  include_sample_sections: boolean;
  include_alerts: boolean;
  include_ordination: boolean;
  include_custom_charts: boolean;
};

const STAGES: Array<{ id: StageId; number: string; title: string; brief: string }> = [
  { id: 'project', number: '01', title: '项目中心', brief: '创建、加载、管理当前项目' },
  { id: 'import', number: '02', title: '数据导入', brief: '手动录入或批量上传样本文件' },
  { id: 'parse', number: '03', title: '解析校验', brief: '生成统一报告数据与比较表' },
  { id: 'rules', number: '04', title: '规则评估', brief: '生成风险提示、解释和证据链' },
  { id: 'charts', number: '05', title: '图表配置', brief: '内置图、自定义图和单图导出' },
  { id: 'editor', number: '06', title: '报告编辑', brief: '编辑章节文案与报告模块' },
  { id: 'export', number: '07', title: '导出发布', brief: '导出 Markdown / HTML / PDF' },
  { id: 'history', number: '08', title: '历史版本', brief: '查看导出记录并比较版本' }
];

const REPORT_SCOPE_LABELS: Record<ReportScope, string> = {
  project: '综合项目报告',
  fastp: 'fastp 质控报告',
  metabat2: 'MetaBAT2 分箱报告',
  kraken2: 'Kraken2 分类报告',
  quast: 'QUAST 组装报告',
  checkm: 'CheckM 评估报告'
};

const REPORT_STYLE_LABELS: Record<ReportStyle, string> = {
  standard: '标准报告',
  presentation: '汇报摘要',
  audit: '审阅明细'
};

const CHART_TYPE_LABELS: Record<ChartType, string> = {
  bar: '柱状图',
  line: '折线图',
  radar: '雷达图',
  cca_rda: 'CCA / RDA 排序图'
};

const CHART_PROTOCOL_TYPES = [
  'stacked_bar',
  'heatmap',
  'venn3',
  'cca_rda',
  'sankey',
  'krona',
  'lefse_cladogram',
  'lefse_lda',
  'network',
  'circos',
  'poster_grid',
  'asset'
];

const CHART_SECTION_OPTIONS = [
  { id: 'qc_host', label: '3.1 质控与宿主去除' },
  { id: 'taxonomy_annotation', label: '3.2 物种注释' },
  { id: 'taxonomy_visual', label: '3.3 物种可视化' },
  { id: 'function_annotation', label: '3.4 功能注释' },
  { id: 'function_visual', label: '3.5 功能可视化' },
  { id: 'ordination', label: '排序分析' },
  { id: 'overview-poster', label: '报告总览拼图' }
];

const CHART_SORT_OPTIONS = [
  { id: '', label: '默认' },
  { id: 'sample_id', label: '按样本名' },
  { id: 'total_desc', label: '总量降序' },
  { id: 'total_asc', label: '总量升序' },
  { id: 'row_label', label: '按行标签' },
  { id: 'row_total_desc', label: '行总量降序' }
];

const EMPTY_CONTENT: ReportContentOverrides = {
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

const DEFAULT_OUTPUT_OPTIONS: OutputOptions = {
  include_charts: true,
  include_overview: true,
  include_comparison: true,
  include_sample_sections: true,
  include_alerts: true,
  include_ordination: true,
  include_custom_charts: true
};

const OUTPUT_OPTION_LABELS: Record<keyof OutputOptions, string> = {
  include_charts: '图表概览',
  include_overview: '汇总概览',
  include_comparison: '样本对比表',
  include_sample_sections: '样本明细',
  include_alerts: '风险提示',
  include_ordination: '排序图相关',
  include_custom_charts: '扩展图表'
};

const FILE_STATUS_LABELS: Record<ProjectFileStatus['status'], string> = {
  parsed: '已解析',
  skipped: '已跳过',
  error: '错误'
};

const SAMPLE_FIELD_LABELS: Partial<Record<keyof SampleDraft, string>> = {
  fastpJson: 'fastp JSON（质控）',
  kraken2Report: 'Kraken2 报告（分类）',
  metabat2Tsv: 'MetaBAT2 TSV（分箱）',
  quastReport: 'QUAST 报告 / TSV（组装）',
  checkmTsv: 'CheckM TSV（完整性评估）',
  rawFiles: '原始文件',
  functionJson: '功能分析 JSON'
};

const CONTENT_FIELDS: Array<{ id: keyof ReportContentOverrides; label: string; hint: string }> = [
  { id: 'report_title', label: '报告标题', hint: '导出报告首页标题' },
  { id: 'overview_section', label: '项目总览', hint: '项目背景、样本组成和核心发现' },
  { id: 'project_flow_section', label: '项目流程', hint: '测序、质控、组装、分类、功能和报告生成说明' },
  { id: 'qc_host_intro', label: '3.1 质控与宿主去除', hint: 'fastp、过滤率、Q20/Q30、GC 等说明' },
  { id: 'taxonomy_annotation_intro', label: '3.2 物种注释', hint: 'Kraken2 分类率和优势分类单元说明' },
  { id: 'taxonomy_visual_intro', label: '3.3 物种可视化', hint: '堆叠图、Venn、Krona、Sankey、排序图说明' },
  { id: 'function_annotation_intro', label: '3.4 功能注释', hint: 'KEGG、eggNOG、CAZy、GO 等说明' },
  { id: 'function_visual_intro', label: '3.5 功能可视化', hint: '功能热图、相关性、网络、Circos 等说明' },
  { id: 'software_versions_section', label: '软件版本', hint: '软件、参数、数据库版本与可追溯信息' }
];

const CHART_PRESET = JSON.stringify(
  [
    {
      id: 'taxonomy-stack-phylum',
      type: 'stacked_bar',
      title: '门水平物种组成堆叠图',
      section: 'taxonomy_visual',
      data_source: 'taxonomy.abundance.phylum',
      caption: {
        summary: '展示不同样本中主要门水平分类单元的相对丰度。',
        interpretation: '用于观察组间优势菌群组成差异。'
      },
      data: {
        samples: ['S1', 'S2', 'S3'],
        series: [
          { label: 'Firmicutes', values: [36, 42, 31], color: '#2b8a7e' },
          { label: 'Bacteroidota', values: [28, 21, 34], color: '#4f6fb5' },
          { label: 'Proteobacteria', values: [12, 16, 10], color: '#b7791f' }
        ]
      }
    },
    {
      id: 'shared-taxa-venn',
      type: 'venn3',
      title: '共有与特有物种 Venn 图',
      section: 'taxonomy_visual',
      data: {
        groups: [
          { label: 'C', count: 167, color: '#2b8a7e' },
          { label: 'T1', count: 190, color: '#4f6fb5' },
          { label: 'T2', count: 273, color: '#b7791f' }
        ],
        intersections: { ab: 58, ac: 65, bc: 112, abc: 279 }
      }
    },
    {
      id: 'function-heatmap',
      type: 'correlation_heatmap',
      title: '功能与物种相关性热图',
      section: 'function_visual',
      data_source: 'function.species.correlation',
      data: {
        row_labels: ['Species A', 'Species B', 'Species C'],
        col_labels: ['KO001', 'KO002', 'KO003'],
        values: [
          [0.72, -0.18, 0.34],
          [-0.21, 0.81, 0.12],
          [0.15, 0.22, -0.64]
        ],
        marks: [['*', '', ''], ['', '**', ''], ['', '', '*']]
      }
    },
    {
      id: 'taxonomy-sankey',
      type: 'sankey',
      title: '分组到优势物种 Sankey 图',
      section: 'taxonomy_visual',
      data: {
        nodes: [
          { id: 'C', label: 'C', layer: 0, color: '#2b8a7e' },
          { id: 'T1', label: 'T1', layer: 0, color: '#4f6fb5' },
          { id: 'Bacteroides', label: 'Bacteroides', layer: 1, color: '#b7791f' }
        ],
        links: [
          { source: 'C', target: 'Bacteroides', value: 22 },
          { source: 'T1', target: 'Bacteroides', value: 36 }
        ]
      }
    }
  ],
  null,
  2
);

function createSample(id: string): SampleDraft {
  return {
    id,
    name: '',
    group: '',
    source: '',
    batch: '',
    treatment: '',
    timepoint: '',
    rawFiles: '',
    functionJson: '',
    fastpJson: '',
    kraken2Report: '',
    metabat2Tsv: '',
    quastReport: '',
    checkmTsv: ''
  };
}

function buildUrl(base: string, path: string): string {
  return `${base.replace(/\/$/, '')}${path}`;
}

function formatNumber(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '-';
  }
  if (typeof value === 'number') {
    return Number.isInteger(value) ? value.toLocaleString() : value.toFixed(3);
  }
  return String(value);
}

function formatPercent(value: unknown): string {
  if (typeof value !== 'number') {
    return '-';
  }
  return `${(value * 100).toFixed(1)}%`;
}

function parseJsonObject(text: string, label: string): Record<string, any> {
  if (!text.trim()) {
    return {};
  }
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${label} 必须是 JSON object`);
  }
  return parsed;
}

function parseJsonArray(text: string, label: string): Array<Record<string, any>> {
  if (!text.trim()) {
    return [];
  }
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed)) {
    throw new Error(`${label} 必须是 JSON array`);
  }
  return parsed;
}

function stringifyJson(value: unknown): string {
  return JSON.stringify(value ?? {}, null, 2);
}

function createChartProtocol(type = 'stacked_bar'): ChartProtocolDraft {
  const id = `chart-${Date.now()}`;
  return {
    id,
    type,
    title: '新建报告图表',
    section: 'taxonomy_visual',
    data_source: '',
    data: {},
    style: {
      colors: ['#2b8a7e', '#4f6fb5', '#b7791f'],
      sort_by: ''
    },
    caption: {
      summary: '',
      interpretation: '',
      evidence: []
    },
    include_in_report: true
  };
}

function parseRawFiles(text: string): Array<Record<string, any>> {
  return text
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .map(path => ({ path, file_type: path.endsWith('.gz') ? 'fastq.gz' : 'file' }));
}

function hasSampleInput(sample: SampleDraft): boolean {
  return Boolean(
    sample.name ||
      sample.group ||
      sample.rawFiles ||
      sample.functionJson ||
      sample.fastpJson ||
      sample.kraken2Report ||
      sample.metabat2Tsv ||
      sample.quastReport ||
      sample.checkmTsv
  );
}

function inferFileMapping(filename: string): { sampleId: string; field: keyof SampleDraft } | null {
  const lower = filename.toLowerCase();
  const suffixes: Array<[keyof SampleDraft, string]> = [
    ['fastpJson', '_fastp.json'],
    ['fastpJson', '.fastp.json'],
    ['fastpJson', '-fastp.json'],
    ['kraken2Report', '_kraken2.report'],
    ['kraken2Report', '.kraken2.report'],
    ['kraken2Report', '-kraken2.report'],
    ['kraken2Report', '_kraken2.txt'],
    ['metabat2Tsv', '_metabat2.tsv'],
    ['metabat2Tsv', '.metabat2.tsv'],
    ['quastReport', '_quast.tsv'],
    ['quastReport', '.quast.tsv'],
    ['quastReport', '_quast.txt'],
    ['checkmTsv', '_checkm.tsv'],
    ['checkmTsv', '.checkm.tsv']
  ];
  for (const [field, suffix] of suffixes) {
    if (lower.endsWith(suffix)) {
      return { sampleId: filename.slice(0, -suffix.length), field };
    }
  }
  return null;
}

function projectChartSeries(reportScope: ReportScope): Array<{ id: string; label: string }> {
  if (reportScope === 'fastp') {
    return [
      { id: 'q20_rate', label: 'Q20 对比图' },
      { id: 'q30_rate', label: 'Q30 对比图' },
      { id: 'gc_content', label: 'GC 对比图' }
    ];
  }
  if (reportScope === 'kraken2') {
    return [{ id: 'classified_rate', label: '分类率对比图' }];
  }
  if (reportScope === 'quast') {
    return [
      { id: 'n50', label: 'N50 对比图' },
      { id: 'total_length', label: '总长度对比图' },
      { id: 'contig_count', label: 'Contig 数量对比图' }
    ];
  }
  if (reportScope === 'checkm' || reportScope === 'metabat2') {
    return [
      { id: 'high_quality_bins', label: '高质量 Bin 对比图' },
      { id: 'average_completeness', label: '平均完整度对比图' },
      { id: 'average_contamination', label: '平均污染度对比图' }
    ];
  }
  return [
    { id: 'q30_rate', label: 'Q30 对比图' },
    { id: 'classified_rate', label: '分类率对比图' },
    { id: 'high_quality_bins', label: '高质量 Bin 对比图' }
  ];
}

function builtInChartOptions(reportScope: ReportScope, chartType: ChartType): ChartOption[] {
  if (chartType === 'radar') {
    return [{ id: `${reportScope}-radar`, label: '内置雷达图' }];
  }
  if (chartType === 'cca_rda') {
    return [{ id: `${reportScope}-cca-rda`, label: '内置 CCA / RDA 排序图' }];
  }
  return projectChartSeries(reportScope).map(item => ({
    id: `${reportScope}-${item.id}-${chartType}`,
    label: `内置 ${item.label}`
  }));
}

export function DashboardPanel(): JSX.Element {
  const [activeStage, setActiveStage] = useState<StageId>('project');
  const [backendUrl, setBackendUrl] = useState('http://127.0.0.1:8787');
  const [busy, setBusy] = useState('');
  const [, setLogs] = useState<string[]>([]);

  const [projectId, setProjectId] = useState('proj_001');
  const [projectName, setProjectName] = useState('宏基因组项目报告');
  const [projectClient, setProjectClient] = useState('');
  const [projectSubject, setProjectSubject] = useState('');
  const [sequencingPlatform, setSequencingPlatform] = useState('');
  const [readLength, setReadLength] = useState('');
  const [databaseVersions, setDatabaseVersions] = useState('{\n  "kraken2": "",\n  "checkm": "",\n  "quast": ""\n}');

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [currentProject, setCurrentProject] = useState<StoredProject | null>(null);
  const [samples, setSamples] = useState<SampleDraft[]>([createSample('S1')]);
  const [activeSampleId, setActiveSampleId] = useState('S1');
  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);
  const [fileStatuses, setFileStatuses] = useState<ProjectFileStatus[]>([]);

  const [parsedReport, setParsedReport] = useState<ReportPayload | null>(null);
  const [evaluatedReport, setEvaluatedReport] = useState<ReportPayload | null>(null);
  const [engineStatus, setEngineStatus] = useState<Record<string, any> | null>(null);

  const [ordinationJson, setOrdinationJson] = useState('');
  const [customChartsJson, setCustomChartsJson] = useState(CHART_PRESET);
  const [selectedChartId, setSelectedChartId] = useState('');
  const [selectedReportChartIds, setSelectedReportChartIds] = useState<string[]>([]);
  const [selectedProtocolId, setSelectedProtocolId] = useState('taxonomy-stack-phylum');
  const [protocolDataText, setProtocolDataText] = useState('{}');
  const [protocolEvidenceText, setProtocolEvidenceText] = useState('[]');
  const [chartSpecs, setChartSpecs] = useState<ChartSpecMeta[]>([]);
  const [chartSpecError, setChartSpecError] = useState('');
  const [builtInChartTypes, setBuiltInChartTypes] = useState<ChartType[]>(['bar', 'line', 'radar', 'cca_rda']);

  const [reportContent, setReportContent] = useState<ReportContentOverrides>(EMPTY_CONTENT);
  const [outputOptions, setOutputOptions] = useState<OutputOptions>(DEFAULT_OUTPUT_OPTIONS);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('md');
  const [chartType, setChartType] = useState<ChartType>('bar');
  const [reportScope, setReportScope] = useState<ReportScope>('project');
  const [reportStyle, setReportStyle] = useState<ReportStyle>('standard');
  const [lastExportPath, setLastExportPath] = useState('');

  const [compareBase, setCompareBase] = useState('');
  const [compareTarget, setCompareTarget] = useState('');
  const [exportComparison, setExportComparison] = useState<Record<string, any> | null>(null);

  const previewReport = evaluatedReport ?? parsedReport;
  const activeSample = samples.find(sample => sample.id === activeSampleId) ?? samples[0];
  const exports = currentProject?.exports ?? [];
  const comparisonRows = previewReport?.comparison?.rows ?? [];
  const evidenceRows = previewReport?.evidence ?? [];
  const analysisRuns = previewReport?.analysis_runs ?? [];
  const customCharts = useMemo(() => {
    try {
      return parseJsonArray(customChartsJson, 'custom_charts');
    } catch {
      return [];
    }
  }, [customChartsJson]);
  const selectedProtocol = useMemo(() => {
    return (customCharts as ChartProtocolDraft[]).find(chart => String(chart.id ?? chart.title) === selectedProtocolId) ?? (customCharts[0] as ChartProtocolDraft | undefined);
  }, [customCharts, selectedProtocolId]);
  const protocolColors = Array.isArray(selectedProtocol?.style?.colors)
    ? selectedProtocol?.style?.colors.join(', ')
    : String(selectedProtocol?.style?.colors ?? selectedProtocol?.style?.color_palette ?? '');

  const chartOptions = useMemo(() => {
    const builtIns = builtInChartTypes.flatMap(type => builtInChartOptions(reportScope, type));
    const custom = (previewReport?.custom_charts ?? customCharts).map(chart => ({
      id: String(chart.id ?? chart.title ?? chart.type),
      label: `扩展图表：${String(chart.title ?? chart.id ?? chart.type)}`
    }));
    return [...builtIns, ...custom];
  }, [builtInChartTypes, customCharts, previewReport, reportScope]);

  useEffect(() => {
    const nextIds = chartOptions.map(item => item.id);
    setSelectedReportChartIds(current => {
      const kept = current.filter(id => nextIds.includes(id));
      return kept.length ? kept : nextIds;
    });
    setSelectedChartId(current => (current && nextIds.includes(current) ? current : nextIds[0] ?? ''));
  }, [chartOptions]);

  useEffect(() => {
    setProtocolDataText(stringifyJson(selectedProtocol?.data ?? {}));
    setProtocolEvidenceText(stringifyJson(selectedProtocol?.caption?.evidence ?? []));
  }, [selectedProtocol]);

  const stageState = useMemo(() => {
    return {
      project: Boolean(currentProject),
      import: samples.some(hasSampleInput) || queuedFiles.length > 0 || fileStatuses.length > 0,
      parse: Boolean(parsedReport),
      rules: Boolean(evaluatedReport),
      charts: Boolean((previewReport?.custom_charts ?? []).length || customCharts.length || chartOptions.length),
      editor: Boolean(Object.values(reportContent).some(Boolean)),
      export: Boolean(lastExportPath || exports.length),
      history: Boolean(exports.length)
    };
  }, [chartOptions.length, currentProject, customCharts.length, evaluatedReport, exports.length, fileStatuses.length, lastExportPath, parsedReport, previewReport, queuedFiles.length, reportContent, samples]);

  const appendLog = (message: string) => {
    setLogs(current => [`${new Date().toLocaleTimeString('zh-CN', { hour12: false })} ${message}`, ...current].slice(0, 24));
  };

  const withBusy = async (label: string, task: () => Promise<void>) => {
    try {
      setBusy(label);
      await task();
    } catch (error) {
      appendLog(`${label}失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy('');
    }
  };

  const loadProjects = async () => {
    try {
      const result = await apiGet<{ projects: ProjectSummary[] }>(buildUrl(backendUrl, '/projects'));
      setProjects(result.projects ?? []);
    } catch (error) {
      appendLog(`加载项目列表失败：${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const loadProject = async (id: string) => {
    await withBusy('加载项目', async () => {
      const result = await apiGet<{ project: StoredProject }>(buildUrl(backendUrl, `/projects/${encodeURIComponent(id)}`));
      setCurrentProject(result.project);
      setProjectId(result.project.id);
      setProjectName(result.project.name ?? result.project.id);
      setFileStatuses((result.project.files ?? []) as ProjectFileStatus[]);
      if (result.project.latest_report) {
        setParsedReport(result.project.latest_report);
        setEvaluatedReport(null);
      }
      const projectExports = result.project.exports ?? [];
      setCompareBase(projectExports[projectExports.length - 2]?.id ?? projectExports[0]?.id ?? '');
      setCompareTarget(projectExports[projectExports.length - 1]?.id ?? projectExports[0]?.id ?? '');
      appendLog(`已加载项目：${result.project.id}`);
    });
  };

  useEffect(() => {
    void loadProjects();
  }, [backendUrl]);

  const createOrSaveProject = async () => {
    await withBusy('保存项目', async () => {
      const result = await apiPost<{ project: StoredProject }>(buildUrl(backendUrl, '/projects'), {
        id: projectId,
        name: projectName || projectId
      });
      setCurrentProject(result.project);
      setProjectId(result.project.id);
      setProjectName(result.project.name ?? result.project.id);
      await loadProjects();
      appendLog(`项目已保存：${result.project.id}`);
    });
  };

  const updateSample = (id: string, field: keyof SampleDraft, value: string) => {
    setSamples(current => current.map(sample => (sample.id === id ? { ...sample, [field]: value } : sample)));
  };

  const addSample = () => {
    const id = `S${samples.length + 1}`;
    setSamples(current => [...current, createSample(id)]);
    setActiveSampleId(id);
  };

  const removeSample = (id: string) => {
    if (samples.length === 1) {
      appendLog('至少保留一个样本录入区。');
      return;
    }
    const nextSamples = samples.filter(sample => sample.id !== id);
    setSamples(nextSamples);
    if (activeSampleId === id) {
      setActiveSampleId(nextSamples[0].id);
    }
  };

  const buildParsePayload = () => {
    const selectedSamples = samples.filter(hasSampleInput);
    if (!selectedSamples.length) {
      throw new Error('请至少填写一个样本或上传可解析文件。');
    }

    return {
      project_id: projectId,
      project_name: projectName,
      client: projectClient,
      subject: projectSubject,
      sequencing: {
        platform: sequencingPlatform,
        read_length: readLength,
        database_versions: parseJsonObject(databaseVersions, 'database_versions')
      },
      ordination: parseJsonObject(ordinationJson, 'ordination'),
      custom_charts: parseJsonArray(customChartsJson, 'custom_charts'),
      samples: selectedSamples.map(sample => ({
        sample_id: sample.id,
        sample_name: sample.name,
        group: sample.group,
        source: sample.source,
        batch: sample.batch,
        treatment: sample.treatment,
        timepoint: sample.timepoint,
        raw_files: parseRawFiles(sample.rawFiles),
        function: parseJsonObject(sample.functionJson, `${sample.id} function`),
        fastp: parseJsonObject(sample.fastpJson, `${sample.id} fastp`),
        kraken2_report: sample.kraken2Report,
        metabat2_tsv: sample.metabat2Tsv,
        quast_report: sample.quastReport,
        checkm_tsv: sample.checkmTsv
      }))
    };
  };

  const parseDrafts = async () => {
    await withBusy('解析数据', async () => {
      const report = await apiPost<ReportPayload>(buildUrl(backendUrl, '/parse'), buildParsePayload());
      setParsedReport(report);
      setEvaluatedReport(null);
      setActiveStage('parse');
      appendLog(`解析完成：${report.summary?.sample_count ?? 0} 个样本，${report.custom_charts?.length ?? 0} 张扩展图。`);
    });
  };

  const evaluateRules = async () => {
    if (!parsedReport) {
      appendLog('请先完成解析，再进行规则评估。');
      setActiveStage('parse');
      return;
    }
    await withBusy('规则评估', async () => {
      const report = await apiPost<ReportPayload>(buildUrl(backendUrl, '/rules/evaluate'), { report: parsedReport });
      setEvaluatedReport(report);
      setActiveStage('rules');
      appendLog(`规则评估完成：${report.summary?.alert_count ?? 0} 条提示，${report.evidence?.length ?? 0} 条证据。`);
    });
  };

  const chooseFiles = async (fileList: FileList | null) => {
    if (!fileList?.length) {
      return;
    }
    const nextMap = new Map(samples.map(sample => [sample.id, { ...sample }]));
    const accepted: File[] = [];
    const skipped: string[] = [];
    for (const file of Array.from(fileList)) {
      const mapped = inferFileMapping(file.name);
      if (!mapped) {
        skipped.push(file.name);
        continue;
      }
      const text = await file.text();
      const nextSample = nextMap.get(mapped.sampleId) ?? createSample(mapped.sampleId);
      if (mapped.field === 'fastpJson') {
        nextSample.fastpJson = JSON.stringify(JSON.parse(text), null, 2);
      } else {
        nextSample[mapped.field] = text;
      }
      nextMap.set(mapped.sampleId, nextSample);
      accepted.push(file);
    }
    setSamples(Array.from(nextMap.values()));
    setQueuedFiles(accepted);
    if (accepted.length) {
      appendLog(`本地识别 ${accepted.length} 个文件，跳过 ${skipped.length} 个文件。`);
    } else {
      appendLog(`未识别到可解析文件，跳过 ${skipped.length} 个文件。`);
    }
  };

  const uploadAndParseFiles = async () => {
    if (!queuedFiles.length) {
      appendLog('请先选择需要上传解析的文件。');
      return;
    }
    await withBusy('上传解析', async () => {
      const formData = new FormData();
      queuedFiles.forEach(file => formData.append('files', file));
      const result = await apiPostForm<{
        project: StoredProject;
        report: ReportPayload | null;
        files: ProjectFileStatus[];
        parsed_count: number;
        error_count: number;
        skipped_count: number;
      }>(buildUrl(backendUrl, `/projects/${encodeURIComponent(projectId)}/files`), formData);
      setCurrentProject(result.project);
      setFileStatuses(result.files ?? []);
      if (result.report) {
        setParsedReport(result.report);
        setEvaluatedReport(null);
      }
      await loadProjects();
      setActiveStage('parse');
      appendLog(`上传解析完成：成功 ${result.parsed_count}，错误 ${result.error_count}，跳过 ${result.skipped_count}。`);
    });
  };

  const checkPdfEngine = async () => {
    await withBusy('检查 PDF 引擎', async () => {
      const result = await apiGet<Record<string, any>>(buildUrl(backendUrl, '/report/engines'));
      setEngineStatus(result);
      appendLog(`PDF 引擎检查完成：${result?.pdf?.preferred ?? '未检测到可用引擎'}`);
    });
  };

  const reportOptionsPayload = () => ({
    ...outputOptions,
    built_in_chart_types: builtInChartTypes,
    selected_chart_ids: selectedReportChartIds
  });

  const reportWithCurrentChartProtocol = (report: ReportPayload): ReportPayload => {
    const nextReport = { ...report };
    if (ordinationJson.trim()) {
      nextReport.ordination = parseJsonObject(ordinationJson, 'ordination');
    }
    if (customChartsJson.trim()) {
      nextReport.custom_charts = parseJsonArray(customChartsJson, 'custom_charts');
    }
    return nextReport;
  };

  const writeChartProtocols = (nextCharts: ChartProtocolDraft[]) => {
    setCustomChartsJson(JSON.stringify(nextCharts, null, 2));
    if (nextCharts.length && !nextCharts.some(chart => String(chart.id ?? chart.title) === selectedProtocolId)) {
      setSelectedProtocolId(String(nextCharts[0].id ?? nextCharts[0].title));
    }
  };

  const updateSelectedProtocol = (updater: (chart: ChartProtocolDraft) => ChartProtocolDraft) => {
    const charts = customCharts as ChartProtocolDraft[];
    if (!selectedProtocol) {
      return;
    }
    const targetId = String(selectedProtocol.id ?? selectedProtocol.title);
    writeChartProtocols(charts.map(chart => (String(chart.id ?? chart.title) === targetId ? updater(chart) : chart)));
  };

  const updateSelectedProtocolField = (field: string, value: any) => {
    updateSelectedProtocol(chart => ({ ...chart, [field]: value }));
  };

  const updateSelectedProtocolCaption = (field: 'summary' | 'interpretation' | 'evidence', value: any) => {
    updateSelectedProtocol(chart => ({
      ...chart,
      caption: {
        ...(chart.caption ?? {}),
        [field]: value
      }
    }));
  };

  const updateSelectedProtocolStyle = (field: string, value: any) => {
    updateSelectedProtocol(chart => ({
      ...chart,
      style: {
        ...(chart.style ?? {}),
        [field]: value
      }
    }));
  };

  const addChartProtocol = (type = 'stacked_bar') => {
    const next = createChartProtocol(type);
    writeChartProtocols([...(customCharts as ChartProtocolDraft[]), next]);
    setSelectedProtocolId(String(next.id));
  };

  const removeSelectedProtocol = () => {
    if (!selectedProtocol) {
      return;
    }
    const targetId = String(selectedProtocol.id ?? selectedProtocol.title);
    writeChartProtocols((customCharts as ChartProtocolDraft[]).filter(chart => String(chart.id ?? chart.title) !== targetId));
  };

  const refreshChartSpecs = async () => {
    const baseReport = evaluatedReport ?? parsedReport;
    if (!baseReport) {
      appendLog('请先解析数据，再生成 ChartSpec 目录。');
      setActiveStage('parse');
      return;
    }
    await withBusy('生成图表目录', async () => {
      setChartSpecError('');
      const report = reportWithCurrentChartProtocol(baseReport);
      const result = await apiPost<{ charts: ChartSpecMeta[] }>(buildUrl(backendUrl, '/report/charts/specs'), {
        report,
        chart_type: chartType,
        report_scope: reportScope
      });
      setChartSpecs(result.charts ?? []);
      appendLog(`图表目录已生成：${result.charts?.length ?? 0} 个 ChartSpec。`);
    });
  };

  const exportReport = async () => {
    const report = (evaluatedReport ?? parsedReport) ? reportWithCurrentChartProtocol((evaluatedReport ?? parsedReport) as ReportPayload) : null;
    if (!report) {
      appendLog('请先解析数据，建议完成规则评估后再导出。');
      setActiveStage('parse');
      return;
    }
    await withBusy('导出报告', async () => {
      const result = await apiPost<{ path: string; format: string; export?: ProjectExportRecord }>(
        buildUrl(backendUrl, `/projects/${encodeURIComponent(projectId)}/report`),
        {
          report,
          fmt: exportFormat,
          chart_type: chartType,
          report_scope: reportScope,
          report_style: reportStyle,
          report_options: reportOptionsPayload(),
          report_content_overrides: reportContent
        }
      );
      setLastExportPath(result.path);
      await loadProjects();
      await loadProject(projectId);
      setActiveStage('history');
      appendLog(`报告已导出：${result.export?.id ?? exportFormat.toUpperCase()} -> ${result.path}`);
    });
  };

  const exportSingleChart = async () => {
    const report = (evaluatedReport ?? parsedReport) ? reportWithCurrentChartProtocol((evaluatedReport ?? parsedReport) as ReportPayload) : null;
    const chartId = selectedChartId || chartOptions[0]?.id;
    if (!report || !chartId) {
      appendLog('请先生成报告数据并选择可导出的图表。');
      return;
    }
    await withBusy('导出单图', async () => {
      const result = await apiPost<{ path: string; chart_id: string }>(buildUrl(backendUrl, '/report/chart/export'), {
        report,
        chart_id: chartId,
        chart_type: chartType,
        report_scope: reportScope
      });
      appendLog(`单图已导出：${result.chart_id} -> ${result.path}`);
    });
  };

  const compareExports = async () => {
    if (!compareBase || !compareTarget) {
      appendLog('请选择两个导出版本再比较。');
      return;
    }
    await withBusy('比较版本', async () => {
      const result = await apiGet<{ comparison: Record<string, any> }>(
        buildUrl(
          backendUrl,
          `/projects/${encodeURIComponent(projectId)}/exports/compare?base=${encodeURIComponent(compareBase)}&target=${encodeURIComponent(compareTarget)}`
        )
      );
      setExportComparison(result.comparison);
      appendLog(`版本比较完成：${compareBase} -> ${compareTarget}`);
    });
  };

  const renderProjectStage = () => (
    <div className="metagen-stage-grid">
      <section className="metagen-panel metagen-span-2">
        <div className="metagen-panel-head">
          <div>
            <p>项目背景</p>
            <h2>当前项目</h2>
          </div>
          <button className="metagen-button metagen-button--primary" onClick={createOrSaveProject}>保存项目</button>
        </div>
        <div className="metagen-form-grid">
          <label><span>项目编号</span><input value={projectId} onChange={event => setProjectId(event.target.value)} /></label>
          <label><span>项目名称</span><input value={projectName} onChange={event => setProjectName(event.target.value)} /></label>
          <label><span>客户</span><input value={projectClient} onChange={event => setProjectClient(event.target.value)} /></label>
          <label><span>课题</span><input value={projectSubject} onChange={event => setProjectSubject(event.target.value)} /></label>
          <label><span>测序平台</span><input value={sequencingPlatform} onChange={event => setSequencingPlatform(event.target.value)} /></label>
          <label><span>读长</span><input value={readLength} onChange={event => setReadLength(event.target.value)} /></label>
          <label className="metagen-wide"><span>数据库版本 JSON</span><textarea value={databaseVersions} onChange={event => setDatabaseVersions(event.target.value)} /></label>
        </div>
      </section>

      <section className="metagen-panel">
        <div className="metagen-panel-head">
          <div>
            <p>已保存项目</p>
            <h2>项目列表</h2>
          </div>
          <button className="metagen-button" onClick={() => void loadProjects()}>刷新</button>
        </div>
        <div className="metagen-list">
          {projects.length ? projects.map(project => (
            <button key={project.id} className={`metagen-list-tile ${project.id === projectId ? 'is-active' : ''}`} onClick={() => void loadProject(project.id)}>
              <strong>{project.name || project.id}</strong>
              <span>{project.id}</span>
              <small>{project.sample_count ?? '-'} 样本 · {project.export_count ?? 0} 次导出</small>
            </button>
          )) : <div className="metagen-empty">暂无已保存项目</div>}
        </div>
      </section>
    </div>
  );

  const renderImportStage = () => (
    <div className="metagen-stage-grid">
      <section className="metagen-panel">
        <div className="metagen-panel-head">
          <div>
            <p>样本</p>
            <h2>样本列表</h2>
          </div>
          <button className="metagen-button metagen-button--primary" onClick={addSample}>新增样本</button>
        </div>
        <div className="metagen-list">
          {samples.map(sample => (
            <button key={sample.id} className={`metagen-list-tile ${sample.id === activeSampleId ? 'is-active' : ''}`} onClick={() => setActiveSampleId(sample.id)}>
              <strong>{sample.name || sample.id}</strong>
              <span>{sample.group || '未分组'}</span>
              <small>{hasSampleInput(sample) ? '已填写输入' : '待填写输入'}</small>
            </button>
          ))}
        </div>
      </section>

      <section className="metagen-panel metagen-span-2">
        <div className="metagen-panel-head">
          <div>
            <p>手动输入</p>
            <h2>{activeSample?.id} 样本输入</h2>
          </div>
          <button className="metagen-button" onClick={() => removeSample(activeSample.id)}>移除样本</button>
        </div>
        <div className="metagen-form-grid">
          <label><span>样本编号</span><input value={activeSample.id} onChange={event => updateSample(activeSample.id, 'id', event.target.value)} /></label>
          <label><span>样本名称</span><input value={activeSample.name} onChange={event => updateSample(activeSample.id, 'name', event.target.value)} /></label>
          <label><span>分组</span><input value={activeSample.group} onChange={event => updateSample(activeSample.id, 'group', event.target.value)} /></label>
          <label><span>来源</span><input value={activeSample.source} onChange={event => updateSample(activeSample.id, 'source', event.target.value)} /></label>
          <label><span>批次</span><input value={activeSample.batch} onChange={event => updateSample(activeSample.id, 'batch', event.target.value)} /></label>
          <label><span>处理 / 时间点</span><input value={`${activeSample.treatment}${activeSample.timepoint ? ` / ${activeSample.timepoint}` : ''}`} onChange={event => updateSample(activeSample.id, 'treatment', event.target.value)} /></label>
          <label className="metagen-wide"><span>原始文件路径（每行一个）</span><textarea value={activeSample.rawFiles} onChange={event => updateSample(activeSample.id, 'rawFiles', event.target.value)} /></label>
          <label className="metagen-wide"><span>fastp JSON（质控）</span><textarea value={activeSample.fastpJson} onChange={event => updateSample(activeSample.id, 'fastpJson', event.target.value)} /></label>
          <label><span>Kraken2 报告（分类）</span><textarea value={activeSample.kraken2Report} onChange={event => updateSample(activeSample.id, 'kraken2Report', event.target.value)} /></label>
          <label><span>MetaBAT2 TSV（分箱）</span><textarea value={activeSample.metabat2Tsv} onChange={event => updateSample(activeSample.id, 'metabat2Tsv', event.target.value)} /></label>
          <label><span>QUAST 报告 / TSV（组装）</span><textarea value={activeSample.quastReport} onChange={event => updateSample(activeSample.id, 'quastReport', event.target.value)} /></label>
          <label><span>CheckM TSV（完整性评估）</span><textarea value={activeSample.checkmTsv} onChange={event => updateSample(activeSample.id, 'checkmTsv', event.target.value)} /></label>
          <label className="metagen-wide"><span>功能分析 JSON</span><textarea value={activeSample.functionJson} onChange={event => updateSample(activeSample.id, 'functionJson', event.target.value)} /></label>
        </div>
      </section>

      <section className="metagen-panel metagen-span-3">
        <div className="metagen-panel-head">
          <div>
            <p>批量导入</p>
            <h2>批量导入与后端上传</h2>
          </div>
          <div className="metagen-actions">
            <label className="metagen-button metagen-file-button">
              选择文件
              <input type="file" multiple accept=".json,.tsv,.txt,.report" onChange={event => void chooseFiles(event.currentTarget.files)} />
            </label>
            <button className="metagen-button metagen-button--primary" onClick={uploadAndParseFiles}>上传并解析</button>
          </div>
        </div>
        <div className="metagen-file-strip">
          <span>识别规则</span>
          <code>_fastp.json</code>
          <code>_kraken2.report</code>
          <code>_metabat2.tsv</code>
          <code>_quast.tsv</code>
          <code>_checkm.tsv</code>
        </div>
        <div className="metagen-table-wrap">
          <table className="metagen-table">
            <thead><tr><th>文件</th><th>状态</th><th>样本</th><th>类型</th><th>错误</th></tr></thead>
            <tbody>
              {fileStatuses.length ? fileStatuses.map(file => (
                <tr key={`${file.filename}-${file.status}`}>
                  <td>{file.filename}</td><td>{FILE_STATUS_LABELS[file.status] ?? file.status}</td><td>{file.sample_id ?? '-'}</td><td>{SAMPLE_FIELD_LABELS[file.field as keyof SampleDraft] ?? file.field ?? '-'}</td><td>{file.error ?? '-'}</td>
                </tr>
              )) : (
                <tr><td colSpan={5}>选择并上传文件后，这里会显示解析状态。</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );

  const renderParseStage = () => (
    <div className="metagen-stage-grid">
      <section className="metagen-panel metagen-span-3">
        <div className="metagen-panel-head">
          <div>
            <p>解析</p>
            <h2>解析与数据校验</h2>
          </div>
          <button className="metagen-button metagen-button--primary" onClick={parseDrafts}>解析数据</button>
        </div>
        <div className="metagen-kpi-grid">
          <div><span>样本数</span><strong>{previewReport?.summary?.sample_count ?? '-'}</strong></div>
          <div><span>平均 Q30</span><strong>{formatPercent(previewReport?.summary?.avg_q30_rate)}</strong></div>
          <div><span>平均分类率</span><strong>{formatPercent(previewReport?.summary?.avg_classified_rate)}</strong></div>
          <div><span>扩展图表</span><strong>{previewReport?.custom_charts?.length ?? customCharts.length}</strong></div>
        </div>
      </section>

      <section className="metagen-panel metagen-span-2">
        <div className="metagen-panel-head"><div><p>比较</p><h2>项目级比较表</h2></div></div>
        <div className="metagen-table-wrap">
          <table className="metagen-table">
            <thead><tr><th>样本</th><th>分组</th><th>Q30</th><th>分类率</th><th>高质量 Bin</th><th>N50</th></tr></thead>
            <tbody>
              {comparisonRows.length ? comparisonRows.map(row => (
                <tr key={String(row.sample_id)}>
                  <td>{row.sample_id}</td><td>{row.group ?? '-'}</td><td>{formatPercent(row.q30_rate)}</td><td>{formatPercent(row.classified_rate)}</td><td>{formatNumber(row.high_quality_bins)}</td><td>{formatNumber(row.n50)}</td>
                </tr>
              )) : <tr><td colSpan={6}>解析后显示多样本比较。</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="metagen-panel">
        <div className="metagen-panel-head"><div><p>运行检查</p><h2>分析运行记录</h2></div></div>
        <div className="metagen-list">
          {analysisRuns.length ? analysisRuns.slice(0, 8).map(run => (
            <div className="metagen-list-tile" key={String(run.run_id)}>
              <strong>{run.run_id}</strong>
              <span>{run.module === 'parse' ? '解析' : run.module ?? '解析'}</span>
              <small>{(run.input_file_checks ?? []).filter((item: Record<string, any>) => item.exists).map((item: Record<string, any>) => item.path).join(', ') || '暂无输入文件'}</small>
            </div>
          )) : <div className="metagen-empty">解析后生成输入文件检查与分析运行记录。</div>}
        </div>
      </section>

      <section className="metagen-panel metagen-span-3">
        <div className="metagen-panel-head"><div><p>数据载荷</p><h2>统一报告 JSON</h2></div></div>
        <pre className="metagen-code">{JSON.stringify(previewReport ?? {}, null, 2)}</pre>
      </section>
    </div>
  );

  const renderRulesStage = () => (
    <div className="metagen-stage-grid">
      <section className="metagen-panel metagen-span-3">
        <div className="metagen-panel-head">
          <div><p>规则</p><h2>质量规则评估</h2></div>
          <button className="metagen-button metagen-button--primary" onClick={evaluateRules}>规则评估</button>
        </div>
        <div className="metagen-kpi-grid">
          <div><span>提示总数</span><strong>{previewReport?.summary?.alert_count ?? '-'}</strong></div>
          <div><span>严重提示</span><strong>{previewReport?.summary?.severe_alert_count ?? '-'}</strong></div>
          <div><span>证据链</span><strong>{evidenceRows.length || '-'}</strong></div>
          <div><span>规则版本</span><strong>{previewReport?.rules_version ?? '-'}</strong></div>
        </div>
      </section>

      <section className="metagen-panel metagen-span-2">
        <div className="metagen-panel-head"><div><p>风险提示</p><h2>样本风险提示</h2></div></div>
        <div className="metagen-list">
          {(previewReport?.samples ?? []).flatMap(sample => (sample.alerts ?? []).map((alert: Record<string, any>, index: number) => ({ sample, alert, index }))).length ? (
            (previewReport?.samples ?? []).flatMap(sample => (sample.alerts ?? []).map((alert: Record<string, any>, index: number) => (
              <div className="metagen-alert" key={`${sample.sample_id}-${alert.code}-${index}`}>
                <strong>{sample.sample_id} · {alert.code}</strong>
                <span>{alert.problem ?? alert.message ?? '-'}</span>
                <small>{alert.recommendation ?? '-'}</small>
              </div>
            )))
          ) : <div className="metagen-empty">规则评估后显示风险提示。</div>}
        </div>
      </section>

      <section className="metagen-panel">
        <div className="metagen-panel-head"><div><p>证据链</p><h2>证据链</h2></div></div>
        <div className="metagen-list">
          {evidenceRows.length ? evidenceRows.slice(0, 10).map(item => (
            <div className="metagen-list-tile" key={String(item.evidence_id)}>
              <strong>{item.metric ?? item.rule_code}</strong>
              <span>{item.sample_id ?? '-'}</span>
              <small>数值 {formatNumber(item.value)} / 阈值 {formatNumber(item.threshold)}</small>
            </div>
          )) : <div className="metagen-empty">暂无证据链。</div>}
        </div>
      </section>
    </div>
  );

  const renderChartsStage = () => (
    <div className="metagen-stage-grid">
      <section className="metagen-panel">
        <div className="metagen-panel-head"><div><p>Built-in</p><h2>内置图表类型</h2></div></div>
        <div className="metagen-checks">
          {(Object.keys(CHART_TYPE_LABELS) as ChartType[]).map(type => (
            <label key={type} className="metagen-check">
              <input
                type="checkbox"
                checked={builtInChartTypes.includes(type)}
                onChange={event => setBuiltInChartTypes(current => event.target.checked ? [...current, type] : current.filter(item => item !== type))}
              />
              <span>{CHART_TYPE_LABELS[type]}</span>
            </label>
          ))}
        </div>
      </section>

      <section className="metagen-panel metagen-span-2">
        <div className="metagen-panel-head">
          <div><p>Chart Protocol</p><h2>图表协议库</h2></div>
          <div className="metagen-actions">
            <button className="metagen-button" onClick={() => addChartProtocol('stacked_bar')}>新建协议</button>
            <button className="metagen-button" onClick={() => setCustomChartsJson(CHART_PRESET)}>载入示例</button>
          </div>
        </div>
        <div className="metagen-protocol-list">
          {(customCharts as ChartProtocolDraft[]).length ? (customCharts as ChartProtocolDraft[]).map(chart => {
            const chartId = String(chart.id ?? chart.title);
            return (
              <button
                key={chartId}
                className={`metagen-protocol-tile ${chartId === String(selectedProtocol?.id ?? selectedProtocol?.title) ? 'is-active' : ''}`}
                onClick={() => setSelectedProtocolId(chartId)}
              >
                <strong>{chart.title ?? chartId}</strong>
                <span>{chart.type ?? 'asset'} · {chart.section ?? 'overview'}</span>
                <small>{chart.data_source || '未设置 data_source'}</small>
              </button>
            );
          }) : <div className="metagen-empty">暂无扩展图表协议。</div>}
        </div>
      </section>

      <section className="metagen-panel metagen-span-2">
        <div className="metagen-panel-head">
          <div><p>Protocol Editor</p><h2>协议字段编辑</h2></div>
          <button className="metagen-button" onClick={removeSelectedProtocol} disabled={!selectedProtocol}>移除当前协议</button>
        </div>
        {selectedProtocol ? (
          <div className="metagen-chart-editor-grid">
            <label className="metagen-field-only">
              <span>图表 ID</span>
              <input value={String(selectedProtocol.id ?? '')} onChange={event => updateSelectedProtocolField('id', event.target.value)} />
            </label>
            <label className="metagen-field-only">
              <span>图表类型</span>
              <select value={String(selectedProtocol.type ?? 'asset')} onChange={event => updateSelectedProtocolField('type', event.target.value)}>
                {CHART_PROTOCOL_TYPES.map(type => <option key={type} value={type}>{type}</option>)}
              </select>
            </label>
            <label className="metagen-field-only metagen-chart-editor-wide">
              <span>标题</span>
              <input value={String(selectedProtocol.title ?? '')} onChange={event => updateSelectedProtocolField('title', event.target.value)} />
            </label>
            <label className="metagen-field-only">
              <span>报告章节</span>
              <select value={String(selectedProtocol.section ?? selectedProtocol.section_key ?? 'taxonomy_visual')} onChange={event => updateSelectedProtocolField('section', event.target.value)}>
                {CHART_SECTION_OPTIONS.map(section => <option key={section.id} value={section.id}>{section.label}</option>)}
              </select>
            </label>
            <label className="metagen-field-only">
              <span>数据源</span>
              <input value={String(selectedProtocol.data_source ?? '')} placeholder="taxonomy.abundance.phylum" onChange={event => updateSelectedProtocolField('data_source', event.target.value)} />
            </label>
            <label className="metagen-field-only">
              <span>分组颜色</span>
              <input value={protocolColors} placeholder="#2b8a7e, #4f6fb5, #b7791f" onChange={event => updateSelectedProtocolStyle('colors', event.target.value.split(',').map(item => item.trim()).filter(Boolean))} />
            </label>
            <label className="metagen-field-only">
              <span>排序方式</span>
              <select value={String(selectedProtocol.style?.sort_by ?? '')} onChange={event => updateSelectedProtocolStyle('sort_by', event.target.value)}>
                {CHART_SORT_OPTIONS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </label>
            <label className="metagen-check metagen-chart-editor-wide">
              <input type="checkbox" checked={selectedProtocol.include_in_report !== false} onChange={event => updateSelectedProtocolField('include_in_report', event.target.checked)} />
              <span>纳入报告<small>关闭后后端仍可保留协议，但不进入报告图表列表。</small></span>
            </label>
            <label className="metagen-field-only metagen-chart-editor-wide">
              <span>图注摘要</span>
              <input value={String(selectedProtocol.caption?.summary ?? '')} onChange={event => updateSelectedProtocolCaption('summary', event.target.value)} />
            </label>
            <label className="metagen-field-only metagen-chart-editor-wide">
              <span>解释说明</span>
              <textarea value={String(selectedProtocol.caption?.interpretation ?? '')} onChange={event => updateSelectedProtocolCaption('interpretation', event.target.value)} />
            </label>
            <label className="metagen-field-only metagen-chart-editor-wide">
              <span>证据链 JSON</span>
              <textarea value={protocolEvidenceText} onChange={event => setProtocolEvidenceText(event.target.value)} onBlur={() => {
                try {
                  updateSelectedProtocolCaption('evidence', parseJsonArray(protocolEvidenceText, 'caption.evidence'));
                } catch {
                  appendLog('证据链 JSON 格式错误，已保留原值。');
                  setProtocolEvidenceText(stringifyJson(selectedProtocol?.caption?.evidence ?? []));
                }
              }} />
            </label>
            <label className="metagen-field-only metagen-chart-editor-wide">
              <span>数据载荷 JSON</span>
              <textarea value={protocolDataText} onChange={event => setProtocolDataText(event.target.value)} onBlur={() => {
                try {
                  updateSelectedProtocolField('data', parseJsonObject(protocolDataText, 'chart.data'));
                } catch {
                  appendLog('图表 data JSON 格式错误，已保留原值。');
                  setProtocolDataText(stringifyJson(selectedProtocol?.data ?? {}));
                }
              }} />
            </label>
          </div>
        ) : <div className="metagen-empty">选择或新建一个图表协议后开始编辑。</div>}
      </section>

      <section className="metagen-panel">
        <div className="metagen-panel-head"><div><p>单图</p><h2>单图导出</h2></div></div>
        <label className="metagen-field-only">
          <span>可导出图表</span>
          <select value={selectedChartId} onChange={event => setSelectedChartId(event.target.value)}>
            <option value="">自动选择第一张图</option>
            {chartOptions.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </label>
        <button className="metagen-button metagen-button--primary metagen-full" onClick={exportSingleChart}>导出选中图表</button>
      </section>

      <section className="metagen-panel metagen-span-3">
        <div className="metagen-panel-head">
          <div><p>ChartSpec</p><h2>后端真实图表目录</h2></div>
          <button className="metagen-button metagen-button--primary" onClick={refreshChartSpecs}>生成 ChartSpec 目录</button>
        </div>
        {chartSpecError ? <div className="metagen-empty">{chartSpecError}</div> : null}
        <div className="metagen-chart-spec-grid">
          {chartSpecs.length ? chartSpecs.map(spec => (
            <article key={spec.id} className="metagen-chart-spec-card">
              <div>
                <strong>{spec.title || spec.id}</strong>
                <span>{spec.id}</span>
              </div>
              <dl>
                <div><dt>type</dt><dd>{spec.type || '-'}</dd></div>
                <div><dt>section</dt><dd>{spec.section || spec.report_stage || '-'}</dd></div>
                <div><dt>data</dt><dd>{spec.data_source || '-'}</dd></div>
                <div><dt>export</dt><dd>{spec.export_extension || '-'}</dd></div>
              </dl>
              <p>{spec.caption?.summary || spec.description || '暂无图注摘要。'}</p>
            </article>
          )) : <div className="metagen-empty">点击生成后显示所有统一 ChartSpec，包括内置图、扩展图和 poster。</div>}
        </div>
      </section>

      <section className="metagen-panel metagen-span-3">
        <div className="metagen-panel-head">
          <div><p>报告图表</p><h2>报告内图表选择</h2></div>
          <div className="metagen-actions">
            <button className="metagen-button" onClick={() => setSelectedReportChartIds(chartOptions.map(option => option.id))}>全选</button>
            <button className="metagen-button" onClick={() => setSelectedReportChartIds([])}>清空</button>
          </div>
        </div>
        <div className="metagen-chart-pick-grid">
          {chartOptions.map(option => (
            <label key={option.id} className="metagen-check">
              <input
                type="checkbox"
                checked={selectedReportChartIds.includes(option.id)}
                onChange={event => {
                  setSelectedReportChartIds(current => {
                    const next = new Set(current);
                    if (event.target.checked) {
                      next.add(option.id);
                    } else {
                      next.delete(option.id);
                    }
                    return chartOptions.map(item => item.id).filter(id => next.has(id));
                  });
                }}
              />
              <span>{option.label}<small>{option.id}</small></span>
            </label>
          ))}
        </div>
      </section>

    </div>
  );

  const reportSamples = previewReport?.samples ?? [];
  const selectedReportCharts = chartOptions.filter(option => selectedReportChartIds.includes(option.id));
  const taxonomyPreviewCharts = selectedReportCharts.filter(option =>
    /taxonomy|kraken|classified|venn|krona|sankey|cca|rda|pcoa|stack|hierarchy/i.test(`${option.id} ${option.label}`)
  );
  const functionPreviewCharts = selectedReportCharts.filter(option =>
    /function|kegg|eggnog|cazy|go|network|circos|heatmap|correlation/i.test(`${option.id} ${option.label}`)
  );
  const alertItems = reportSamples.flatMap(sample =>
    (sample.alerts ?? []).map((alert: Record<string, any>, index: number) => ({ sample, alert, index }))
  );
  const databaseVersionRows = (() => {
    try {
      return Object.entries(parseJsonObject(databaseVersions, 'database_versions')).filter(([, value]) => value !== '');
    } catch {
      return [];
    }
  })();

  const renderReportText = (value: string, fallback: string) => (
    <p className="metagen-preview-text">{value.trim() || fallback}</p>
  );

  const renderChartList = (items: ChartOption[], emptyText: string) => (
    items.length ? (
      <div className="metagen-preview-chart-list">
        {items.slice(0, 10).map(option => (
          <div key={option.id}>
            <strong>{option.label}</strong>
            <span>{option.id}</span>
          </div>
        ))}
      </div>
    ) : (
      <p className="metagen-preview-text">{emptyText}</p>
    )
  );

  const renderEditorStage = () => (
    <div className="metagen-stage-grid">
      <section className="metagen-panel metagen-span-2">
        <div className="metagen-panel-head"><div><p>可编辑文案</p><h2>报告章节文案</h2></div></div>
        <div className="metagen-editor-list">
          {CONTENT_FIELDS.map(field => (
            <label key={field.id}>
              <span>{field.label}<small>{field.hint}</small></span>
              <textarea value={reportContent[field.id]} onChange={event => setReportContent(current => ({ ...current, [field.id]: event.target.value }))} />
            </label>
          ))}
        </div>
      </section>

      <section className="metagen-panel">
        <div className="metagen-panel-head"><div><p>模块</p><h2>报告模块</h2></div></div>
        <div className="metagen-checks">
          {(Object.keys(outputOptions) as Array<keyof OutputOptions>).map(key => (
            <label key={key} className="metagen-check">
              <input type="checkbox" checked={outputOptions[key]} onChange={event => setOutputOptions(current => ({ ...current, [key]: event.target.checked }))} />
               <span>{OUTPUT_OPTION_LABELS[key] ?? key}</span>
            </label>
          ))}
        </div>
      </section>

      <section className="metagen-panel metagen-span-3">
        <div className="metagen-panel-head"><div><p>预览</p><h2>报告预览</h2></div></div>
        <div className="metagen-report-preview">
          <h1>{reportContent.report_title || `${projectName} 分析报告`}</h1>
          <div className="metagen-preview-meta">
            <span>项目编号：{projectId}</span>
            <span>客户：{projectClient || '-'}</span>
            <span>课题：{projectSubject || '-'}</span>
            <span>测序：{sequencingPlatform || '-'} {readLength || ''}</span>
          </div>

          {outputOptions.include_overview ? <section>
            <h3>项目总览</h3>
            {renderReportText(reportContent.overview_section, `本报告共纳入 ${previewReport?.summary?.sample_count ?? samples.length} 个样本，覆盖质控、组装、物种分类、分箱评估、功能分析和图表化汇总。`)}
            <div className="metagen-preview-kpis">
              <div><span>样本数</span><strong>{previewReport?.summary?.sample_count ?? samples.length}</strong></div>
              <div><span>平均 Q30</span><strong>{formatPercent(previewReport?.summary?.avg_q30_rate)}</strong></div>
              <div><span>平均分类率</span><strong>{formatPercent(previewReport?.summary?.avg_classified_rate)}</strong></div>
              <div><span>风险提示</span><strong>{previewReport?.summary?.alert_count ?? 0}</strong></div>
            </div>
          </section> : null}

          <section>
            <h3>项目流程</h3>
            {renderReportText(reportContent.project_flow_section, '测序数据经质量控制后进入组装、物种分类、分箱质量评估和功能注释流程，最终汇总为可追溯报告。')}
          </section>

          <section>
            <h3>3.1 质控与宿主去除</h3>
            {renderReportText(reportContent.qc_host_intro, '本节汇总 fastp 质控结果、过滤率、Q20/Q30、GC 含量和宿主去除相关说明。')}
            {reportSamples.length ? (
              <div className="metagen-preview-sample-grid">
                {reportSamples.slice(0, 6).map(sample => {
                  const qc = sample.qc ?? sample.fastp ?? {};
                  return (
                    <article key={`qc-${sample.sample_id}`} className="metagen-preview-sample-card">
                      <strong>{sample.sample_id}</strong>
                      <span>Q30：{formatPercent(qc.q30_rate ?? sample.q30_rate)}</span>
                      <span>Q20：{formatPercent(qc.q20_rate ?? sample.q20_rate)}</span>
                      <span>GC：{formatPercent(qc.gc_content ?? sample.gc_content)}</span>
                    </article>
                  );
                })}
              </div>
            ) : <p className="metagen-preview-text">完成解析后，这里会显示每个样本的质控指标。</p>}
          </section>

          <section>
            <h3>3.2 物种注释</h3>
            {renderReportText(reportContent.taxonomy_annotation_intro, '本节汇总 Kraken2 分类率、优势分类单元和样本间物种组成差异。')}
            {reportSamples.length ? (
              <div className="metagen-preview-sample-grid">
                {reportSamples.slice(0, 6).map(sample => {
                  const taxonomy = sample.taxonomy ?? sample.kraken2 ?? {};
                  return (
                    <article key={`taxonomy-${sample.sample_id}`} className="metagen-preview-sample-card">
                      <strong>{sample.sample_id}</strong>
                      <span>分组：{sample.group ?? '-'}</span>
                      <span>分类率：{formatPercent(taxonomy.classified_rate ?? sample.classified_rate)}</span>
                      <span>优势类群：{taxonomy.top_taxon ?? taxonomy.dominant_taxon ?? '-'}</span>
                    </article>
                  );
                })}
              </div>
            ) : <p className="metagen-preview-text">完成解析后，这里会显示物种注释摘要。</p>}
          </section>

          {outputOptions.include_charts ? <section>
            <h3>3.3 物种可视化</h3>
            {renderReportText(reportContent.taxonomy_visual_intro, '本节纳入堆叠柱状图、Venn 图、Krona 风格层级图、Sankey 图、排序图等物种可视化组件。')}
            {renderChartList(taxonomyPreviewCharts.length ? taxonomyPreviewCharts : selectedReportCharts, '当前未选择纳入报告的物种相关图表。')}
          </section> : null}

          <section>
            <h3>3.4 功能注释</h3>
            {renderReportText(reportContent.function_annotation_intro, '本节汇总 KEGG、eggNOG、CAZy、GO 等功能注释结果和核心功能发现。')}
            {reportSamples.length ? (
              <div className="metagen-preview-sample-grid">
                {reportSamples.slice(0, 6).map(sample => {
                  const functional = sample.function ?? sample.functional ?? {};
                  return (
                    <article key={`function-${sample.sample_id}`} className="metagen-preview-sample-card">
                      <strong>{sample.sample_id}</strong>
                      <span>KEGG：{formatNumber(functional.kegg_count ?? functional.kegg ?? sample.kegg_count)}</span>
                      <span>eggNOG：{formatNumber(functional.eggnog_count ?? functional.eggnog ?? sample.eggnog_count)}</span>
                      <span>CAZy：{formatNumber(functional.cazy_count ?? functional.cazy ?? sample.cazy_count)}</span>
                    </article>
                  );
                })}
              </div>
            ) : <p className="metagen-preview-text">录入或解析功能注释数据后，这里会展示功能注释摘要。</p>}
          </section>

          {outputOptions.include_charts ? <section>
            <h3>3.5 功能可视化</h3>
            {renderReportText(reportContent.function_visual_intro, '本节纳入功能热图、相关性网络、Circos 图和多图组合 poster 等可视化组件。')}
            {renderChartList(functionPreviewCharts, '当前未选择功能相关图表；如需展示功能图，请在图表配置中选择或新增对应 ChartSpec。')}
          </section> : null}

          {outputOptions.include_comparison && comparisonRows.length ? (
            <section>
              <h3>样本对比</h3>
              <div className="metagen-table-wrap">
                <table className="metagen-table">
                  <thead><tr><th>样本</th><th>分组</th><th>Q30</th><th>分类率</th><th>HQ Bin</th><th>N50</th></tr></thead>
                  <tbody>
                    {comparisonRows.slice(0, 6).map(row => (
                      <tr key={String(row.sample_id)}>
                        <td>{row.sample_id}</td>
                        <td>{row.group ?? '-'}</td>
                        <td>{formatPercent(row.q30_rate)}</td>
                        <td>{formatPercent(row.classified_rate)}</td>
                        <td>{formatNumber(row.high_quality_bins)}</td>
                        <td>{formatNumber(row.n50)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {outputOptions.include_sample_sections && reportSamples.length ? (
            <section>
              <h3>样本明细</h3>
              <div className="metagen-preview-sample-grid">
                {reportSamples.slice(0, 8).map(sample => {
                  const assembly = sample.assembly ?? sample.quast ?? {};
                  const binning = sample.binning ?? sample.checkm ?? {};
                  return (
                    <article key={`detail-${sample.sample_id}`} className="metagen-preview-sample-card">
                      <strong>{sample.sample_id}</strong>
                      <span>分组：{sample.group ?? '-'}</span>
                      <span>N50：{formatNumber(assembly.n50 ?? sample.n50)}</span>
                      <span>HQ Bin：{formatNumber(binning.high_quality_bins ?? sample.high_quality_bins)}</span>
                    </article>
                  );
                })}
              </div>
            </section>
          ) : null}

          <section>
            <h3>软件与数据库版本</h3>
            {renderReportText(reportContent.software_versions_section, '本节记录分析软件、参数、数据库版本和可追溯信息。')}
            <div className="metagen-preview-version-grid">
              {analysisRuns.length ? analysisRuns.slice(0, 8).map((run, index) => (
                <div key={`${run.tool ?? 'tool'}-${index}`}>
                  <strong>{run.tool ?? run.name ?? 'analysis'}</strong>
                  <span>{run.version ?? run.command ?? '-'}</span>
                </div>
              )) : null}
              {databaseVersionRows.map(([name, value]) => (
                <div key={name}>
                  <strong>{name}</strong>
                  <span>{String(value)}</span>
                </div>
              ))}
              {!analysisRuns.length && !databaseVersionRows.length ? <p className="metagen-preview-text">填写数据库版本或完成解析后，这里会显示可追溯版本信息。</p> : null}
            </div>
          </section>

          {outputOptions.include_alerts && alertItems.length ? (
            <section>
              <h3>风险提示与建议</h3>
              <div className="metagen-preview-alerts">
                {alertItems.slice(0, 8).map(({ sample, alert, index }) => (
                  <div key={`${sample.sample_id}-${alert.code}-${index}`}>
                    <strong>{sample.sample_id} · {alert.code}</strong>
                    <p>{alert.problem ?? alert.message ?? '-'}</p>
                    <small>{alert.recommendation ?? '-'}</small>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      </section>
    </div>
  );

  const renderExportStage = () => (
    <div className="metagen-stage-grid">
      <section className="metagen-panel metagen-span-2">
        <div className="metagen-panel-head">
          <div><p>导出</p><h2>导出报告</h2></div>
          <button className="metagen-button metagen-button--primary" onClick={exportReport}>导出报告</button>
        </div>
        <div className="metagen-form-grid">
          <label><span>导出格式</span><select value={exportFormat} onChange={event => setExportFormat(event.target.value as ExportFormat)}><option value="md">Markdown（.md）</option><option value="html">HTML（网页）</option><option value="pdf">PDF（文档）</option></select></label>
          <label><span>主图类型</span><select value={chartType} onChange={event => setChartType(event.target.value as ChartType)}>{(Object.keys(CHART_TYPE_LABELS) as ChartType[]).map(type => <option key={type} value={type}>{CHART_TYPE_LABELS[type]}</option>)}</select></label>
          <label><span>报告范围</span><select value={reportScope} onChange={event => setReportScope(event.target.value as ReportScope)}>{(Object.keys(REPORT_SCOPE_LABELS) as ReportScope[]).map(scope => <option key={scope} value={scope}>{REPORT_SCOPE_LABELS[scope]}</option>)}</select></label>
          <label><span>报告样式</span><select value={reportStyle} onChange={event => setReportStyle(event.target.value as ReportStyle)}>{(Object.keys(REPORT_STYLE_LABELS) as ReportStyle[]).map(style => <option key={style} value={style}>{REPORT_STYLE_LABELS[style]}</option>)}</select></label>
        </div>
      </section>

      <section className="metagen-panel">
        <div className="metagen-panel-head"><div><p>PDF</p><h2>PDF 引擎</h2></div><button className="metagen-button" onClick={checkPdfEngine}>检查</button></div>
        <pre className="metagen-code metagen-code--small">{JSON.stringify(engineStatus ?? {}, null, 2)}</pre>
      </section>

      <section className="metagen-panel metagen-span-3">
        <div className="metagen-panel-head"><div><p>结果</p><h2>最近导出</h2></div></div>
        <div className="metagen-export-result">{lastExportPath || exports[exports.length - 1]?.path || '导出后这里会显示文件路径。'}</div>
      </section>
    </div>
  );

  const renderHistoryStage = () => {
    const summaryChanges = exportComparison?.summary_changes ?? {};
    return (
      <div className="metagen-stage-grid">
        <section className="metagen-panel metagen-span-2">
          <div className="metagen-panel-head"><div><p>版本</p><h2>导出版本</h2></div></div>
          <div className="metagen-list">
            {exports.length ? exports.map(item => (
              <div key={item.id} className="metagen-list-tile">
                <strong>{item.id} · {item.format.toUpperCase()}</strong>
                <span>{item.exported_at}</span>
                <small>{item.path}</small>
              </div>
            )) : <div className="metagen-empty">当前项目暂无导出历史。</div>}
          </div>
        </section>

        <section className="metagen-panel">
          <div className="metagen-panel-head"><div><p>比较</p><h2>版本比较</h2></div></div>
          <label className="metagen-field-only"><span>基准版本</span><select value={compareBase} onChange={event => setCompareBase(event.target.value)}><option value="">选择版本</option>{exports.map(item => <option key={item.id} value={item.id}>{item.id}</option>)}</select></label>
          <label className="metagen-field-only"><span>目标版本</span><select value={compareTarget} onChange={event => setCompareTarget(event.target.value)}><option value="">选择版本</option>{exports.map(item => <option key={item.id} value={item.id}>{item.id}</option>)}</select></label>
          <button className="metagen-button metagen-button--primary metagen-full" onClick={compareExports}>比较版本</button>
        </section>

        <section className="metagen-panel metagen-span-3">
          <div className="metagen-panel-head"><div><p>差异</p><h2>版本差异</h2></div></div>
          <div className="metagen-table-wrap">
            <table className="metagen-table">
              <thead><tr><th>指标</th><th>基准</th><th>目标</th><th>变化</th></tr></thead>
              <tbody>
                {Object.keys(summaryChanges).length ? Object.entries(summaryChanges).map(([key, value]) => {
                  const change = value as Record<string, any>;
                  return <tr key={key}><td>{key}</td><td>{formatNumber(change.base)}</td><td>{formatNumber(change.target)}</td><td>{formatNumber(change.delta)}</td></tr>;
                }) : <tr><td colSpan={4}>选择两个版本后显示摘要指标差异。</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  };

  const renderStage = () => {
    if (activeStage === 'project') return renderProjectStage();
    if (activeStage === 'import') return renderImportStage();
    if (activeStage === 'parse') return renderParseStage();
    if (activeStage === 'rules') return renderRulesStage();
    if (activeStage === 'charts') return renderChartsStage();
    if (activeStage === 'editor') return renderEditorStage();
    if (activeStage === 'export') return renderExportStage();
    return renderHistoryStage();
  };

  return (
    <div className="metagen-flow-shell">
      <aside className="metagen-flow-sidebar">
        <div className="metagen-brand">
          <span>MR</span>
          <div>
            <strong>宏基因组报告</strong>
            <small>项目工作流</small>
          </div>
        </div>
        <nav className="metagen-step-nav">
          {STAGES.map(stage => (
            <button key={stage.id} className={`${activeStage === stage.id ? 'is-active' : ''} ${stageState[stage.id] ? 'is-done' : ''}`} onClick={() => setActiveStage(stage.id)}>
              <span>{stage.number}</span>
              <strong>{stage.title}</strong>
              <small>{stage.brief}</small>
            </button>
          ))}
        </nav>
      </aside>

      <main className="metagen-flow-main">
        <header className="metagen-topbar">
          <div>
            <p>宏基因组项目报告工作台 vNext</p>
            <h1>{STAGES.find(stage => stage.id === activeStage)?.title}</h1>
          </div>
          <div className="metagen-topbar-controls">
            <label><span>后端地址</span><input value={backendUrl} onChange={event => setBackendUrl(event.target.value)} /></label>
            <label><span>当前项目</span><input value={projectId} onChange={event => setProjectId(event.target.value)} /></label>
            <button className="metagen-button" onClick={checkPdfEngine}>检查 PDF</button>
          </div>
        </header>

        <section className="metagen-status-row">
          <div><span>解析</span><strong>{parsedReport ? '完成' : '待执行'}</strong></div>
          <div><span>规则</span><strong>{evaluatedReport ? '完成' : '待执行'}</strong></div>
          <div><span>格式</span><strong>{exportFormat.toUpperCase()}</strong></div>
          <div><span>范围</span><strong>{REPORT_SCOPE_LABELS[reportScope]}</strong></div>
          <div><span>状态</span><strong>{busy || '空闲'}</strong></div>
        </section>

        {renderStage()}
      </main>
    </div>
  );
}
