import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useMemo, useState } from 'react';
import { apiGet, apiPost, apiPostForm } from '../api';
const STAGES = [
    { id: 'project', number: '01', title: '项目中心', brief: '创建、加载、管理当前项目' },
    { id: 'import', number: '02', title: '数据导入', brief: '手动录入或批量上传样本文件' },
    { id: 'parse', number: '03', title: '解析校验', brief: '生成统一报告数据与比较表' },
    { id: 'rules', number: '04', title: '规则评估', brief: '生成风险提示、解释和证据链' },
    { id: 'charts', number: '05', title: '图表配置', brief: '内置图、自定义图和单图导出' },
    { id: 'editor', number: '06', title: '报告编辑', brief: '编辑章节文案与报告模块' },
    { id: 'export', number: '07', title: '导出发布', brief: '导出 Markdown / HTML / PDF' },
    { id: 'history', number: '08', title: '历史版本', brief: '查看导出记录并比较版本' }
];
const REPORT_SCOPE_LABELS = {
    project: '综合项目报告',
    fastp: 'fastp 质控报告',
    metabat2: 'MetaBAT2 分箱报告',
    kraken2: 'Kraken2 分类报告',
    quast: 'QUAST 组装报告',
    checkm: 'CheckM 评估报告'
};
const REPORT_STYLE_LABELS = {
    standard: '标准报告',
    presentation: '汇报摘要',
    audit: '审阅明细'
};
const CHART_TYPE_LABELS = {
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
const EMPTY_CONTENT = {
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
const DEFAULT_OUTPUT_OPTIONS = {
    include_charts: true,
    include_overview: true,
    include_comparison: true,
    include_sample_sections: true,
    include_alerts: true,
    include_ordination: true,
    include_custom_charts: true
};
const OUTPUT_OPTION_LABELS = {
    include_charts: '图表概览',
    include_overview: '汇总概览',
    include_comparison: '样本对比表',
    include_sample_sections: '样本明细',
    include_alerts: '风险提示',
    include_ordination: '排序图相关',
    include_custom_charts: '扩展图表'
};
const FILE_STATUS_LABELS = {
    parsed: '已解析',
    skipped: '已跳过',
    error: '错误'
};
const SAMPLE_FIELD_LABELS = {
    fastpJson: 'fastp JSON（质控）',
    kraken2Report: 'Kraken2 报告（分类）',
    metabat2Tsv: 'MetaBAT2 TSV（分箱）',
    quastReport: 'QUAST 报告 / TSV（组装）',
    checkmTsv: 'CheckM TSV（完整性评估）',
    rawFiles: '原始文件',
    functionJson: '功能分析 JSON'
};
const CONTENT_FIELDS = [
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
const CHART_PRESET = JSON.stringify([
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
], null, 2);
function createSample(id) {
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
function buildUrl(base, path) {
    return `${base.replace(/\/$/, '')}${path}`;
}
function formatNumber(value) {
    if (value === null || value === undefined || value === '') {
        return '-';
    }
    if (typeof value === 'number') {
        return Number.isInteger(value) ? value.toLocaleString() : value.toFixed(3);
    }
    return String(value);
}
function formatPercent(value) {
    if (typeof value !== 'number') {
        return '-';
    }
    return `${(value * 100).toFixed(1)}%`;
}
function parseJsonObject(text, label) {
    if (!text.trim()) {
        return {};
    }
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(`${label} 必须是 JSON object`);
    }
    return parsed;
}
function parseJsonArray(text, label) {
    if (!text.trim()) {
        return [];
    }
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) {
        throw new Error(`${label} 必须是 JSON array`);
    }
    return parsed;
}
function stringifyJson(value) {
    return JSON.stringify(value !== null && value !== void 0 ? value : {}, null, 2);
}
function createChartProtocol(type = 'stacked_bar') {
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
function parseRawFiles(text) {
    return text
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean)
        .map(path => ({ path, file_type: path.endsWith('.gz') ? 'fastq.gz' : 'file' }));
}
function hasSampleInput(sample) {
    return Boolean(sample.name ||
        sample.group ||
        sample.rawFiles ||
        sample.functionJson ||
        sample.fastpJson ||
        sample.kraken2Report ||
        sample.metabat2Tsv ||
        sample.quastReport ||
        sample.checkmTsv);
}
function inferFileMapping(filename) {
    const lower = filename.toLowerCase();
    const suffixes = [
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
function projectChartSeries(reportScope) {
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
function builtInChartOptions(reportScope, chartType) {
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
export function DashboardPanel() {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p;
    const [activeStage, setActiveStage] = useState('project');
    const [backendUrl, setBackendUrl] = useState('http://127.0.0.1:8787');
    const [busy, setBusy] = useState('');
    const [, setLogs] = useState([]);
    const [projectId, setProjectId] = useState('proj_001');
    const [projectName, setProjectName] = useState('宏基因组项目报告');
    const [projectClient, setProjectClient] = useState('');
    const [projectSubject, setProjectSubject] = useState('');
    const [sequencingPlatform, setSequencingPlatform] = useState('');
    const [readLength, setReadLength] = useState('');
    const [databaseVersions, setDatabaseVersions] = useState('{\n  "kraken2": "",\n  "checkm": "",\n  "quast": ""\n}');
    const [projects, setProjects] = useState([]);
    const [currentProject, setCurrentProject] = useState(null);
    const [samples, setSamples] = useState([createSample('S1')]);
    const [activeSampleId, setActiveSampleId] = useState('S1');
    const [queuedFiles, setQueuedFiles] = useState([]);
    const [fileStatuses, setFileStatuses] = useState([]);
    const [parsedReport, setParsedReport] = useState(null);
    const [evaluatedReport, setEvaluatedReport] = useState(null);
    const [engineStatus, setEngineStatus] = useState(null);
    const [ordinationJson, setOrdinationJson] = useState('');
    const [customChartsJson, setCustomChartsJson] = useState(CHART_PRESET);
    const [selectedChartId, setSelectedChartId] = useState('');
    const [selectedReportChartIds, setSelectedReportChartIds] = useState([]);
    const [selectedProtocolId, setSelectedProtocolId] = useState('taxonomy-stack-phylum');
    const [protocolDataText, setProtocolDataText] = useState('{}');
    const [protocolEvidenceText, setProtocolEvidenceText] = useState('[]');
    const [chartSpecs, setChartSpecs] = useState([]);
    const [chartSpecError, setChartSpecError] = useState('');
    const [builtInChartTypes, setBuiltInChartTypes] = useState(['bar', 'line', 'radar', 'cca_rda']);
    const [reportContent, setReportContent] = useState(EMPTY_CONTENT);
    const [outputOptions, setOutputOptions] = useState(DEFAULT_OUTPUT_OPTIONS);
    const [exportFormat, setExportFormat] = useState('md');
    const [chartType, setChartType] = useState('bar');
    const [reportScope, setReportScope] = useState('project');
    const [reportStyle, setReportStyle] = useState('standard');
    const [lastExportPath, setLastExportPath] = useState('');
    const [compareBase, setCompareBase] = useState('');
    const [compareTarget, setCompareTarget] = useState('');
    const [exportComparison, setExportComparison] = useState(null);
    const previewReport = evaluatedReport !== null && evaluatedReport !== void 0 ? evaluatedReport : parsedReport;
    const activeSample = (_a = samples.find(sample => sample.id === activeSampleId)) !== null && _a !== void 0 ? _a : samples[0];
    const exports = (_b = currentProject === null || currentProject === void 0 ? void 0 : currentProject.exports) !== null && _b !== void 0 ? _b : [];
    const comparisonRows = (_d = (_c = previewReport === null || previewReport === void 0 ? void 0 : previewReport.comparison) === null || _c === void 0 ? void 0 : _c.rows) !== null && _d !== void 0 ? _d : [];
    const evidenceRows = (_e = previewReport === null || previewReport === void 0 ? void 0 : previewReport.evidence) !== null && _e !== void 0 ? _e : [];
    const analysisRuns = (_f = previewReport === null || previewReport === void 0 ? void 0 : previewReport.analysis_runs) !== null && _f !== void 0 ? _f : [];
    const customCharts = useMemo(() => {
        try {
            return parseJsonArray(customChartsJson, 'custom_charts');
        }
        catch {
            return [];
        }
    }, [customChartsJson]);
    const selectedProtocol = useMemo(() => {
        var _a;
        return (_a = customCharts.find(chart => { var _a; return String((_a = chart.id) !== null && _a !== void 0 ? _a : chart.title) === selectedProtocolId; })) !== null && _a !== void 0 ? _a : customCharts[0];
    }, [customCharts, selectedProtocolId]);
    const protocolColors = Array.isArray((_g = selectedProtocol === null || selectedProtocol === void 0 ? void 0 : selectedProtocol.style) === null || _g === void 0 ? void 0 : _g.colors)
        ? (_h = selectedProtocol === null || selectedProtocol === void 0 ? void 0 : selectedProtocol.style) === null || _h === void 0 ? void 0 : _h.colors.join(', ')
        : String((_m = (_k = (_j = selectedProtocol === null || selectedProtocol === void 0 ? void 0 : selectedProtocol.style) === null || _j === void 0 ? void 0 : _j.colors) !== null && _k !== void 0 ? _k : (_l = selectedProtocol === null || selectedProtocol === void 0 ? void 0 : selectedProtocol.style) === null || _l === void 0 ? void 0 : _l.color_palette) !== null && _m !== void 0 ? _m : '');
    const chartOptions = useMemo(() => {
        var _a;
        const builtIns = builtInChartTypes.flatMap(type => builtInChartOptions(reportScope, type));
        const custom = ((_a = previewReport === null || previewReport === void 0 ? void 0 : previewReport.custom_charts) !== null && _a !== void 0 ? _a : customCharts).map(chart => {
            var _a, _b, _c, _d;
            return ({
                id: String((_b = (_a = chart.id) !== null && _a !== void 0 ? _a : chart.title) !== null && _b !== void 0 ? _b : chart.type),
                label: `扩展图表：${String((_d = (_c = chart.title) !== null && _c !== void 0 ? _c : chart.id) !== null && _d !== void 0 ? _d : chart.type)}`
            });
        });
        return [...builtIns, ...custom];
    }, [builtInChartTypes, customCharts, previewReport, reportScope]);
    useEffect(() => {
        const nextIds = chartOptions.map(item => item.id);
        setSelectedReportChartIds(current => {
            const kept = current.filter(id => nextIds.includes(id));
            return kept.length ? kept : nextIds;
        });
        setSelectedChartId(current => { var _a; return (current && nextIds.includes(current) ? current : (_a = nextIds[0]) !== null && _a !== void 0 ? _a : ''); });
    }, [chartOptions]);
    useEffect(() => {
        var _a, _b, _c;
        setProtocolDataText(stringifyJson((_a = selectedProtocol === null || selectedProtocol === void 0 ? void 0 : selectedProtocol.data) !== null && _a !== void 0 ? _a : {}));
        setProtocolEvidenceText(stringifyJson((_c = (_b = selectedProtocol === null || selectedProtocol === void 0 ? void 0 : selectedProtocol.caption) === null || _b === void 0 ? void 0 : _b.evidence) !== null && _c !== void 0 ? _c : []));
    }, [selectedProtocol]);
    const stageState = useMemo(() => {
        var _a;
        return {
            project: Boolean(currentProject),
            import: samples.some(hasSampleInput) || queuedFiles.length > 0 || fileStatuses.length > 0,
            parse: Boolean(parsedReport),
            rules: Boolean(evaluatedReport),
            charts: Boolean(((_a = previewReport === null || previewReport === void 0 ? void 0 : previewReport.custom_charts) !== null && _a !== void 0 ? _a : []).length || customCharts.length || chartOptions.length),
            editor: Boolean(Object.values(reportContent).some(Boolean)),
            export: Boolean(lastExportPath || exports.length),
            history: Boolean(exports.length)
        };
    }, [chartOptions.length, currentProject, customCharts.length, evaluatedReport, exports.length, fileStatuses.length, lastExportPath, parsedReport, previewReport, queuedFiles.length, reportContent, samples]);
    const appendLog = (message) => {
        setLogs(current => [`${new Date().toLocaleTimeString('zh-CN', { hour12: false })} ${message}`, ...current].slice(0, 24));
    };
    const withBusy = async (label, task) => {
        try {
            setBusy(label);
            await task();
        }
        catch (error) {
            appendLog(`${label}失败：${error instanceof Error ? error.message : String(error)}`);
        }
        finally {
            setBusy('');
        }
    };
    const loadProjects = async () => {
        var _a;
        try {
            const result = await apiGet(buildUrl(backendUrl, '/projects'));
            setProjects((_a = result.projects) !== null && _a !== void 0 ? _a : []);
        }
        catch (error) {
            appendLog(`加载项目列表失败：${error instanceof Error ? error.message : String(error)}`);
        }
    };
    const loadProject = async (id) => {
        await withBusy('加载项目', async () => {
            var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l;
            const result = await apiGet(buildUrl(backendUrl, `/projects/${encodeURIComponent(id)}`));
            setCurrentProject(result.project);
            setProjectId(result.project.id);
            setProjectName((_a = result.project.name) !== null && _a !== void 0 ? _a : result.project.id);
            setFileStatuses(((_b = result.project.files) !== null && _b !== void 0 ? _b : []));
            if (result.project.latest_report) {
                setParsedReport(result.project.latest_report);
                setEvaluatedReport(null);
            }
            const projectExports = (_c = result.project.exports) !== null && _c !== void 0 ? _c : [];
            setCompareBase((_g = (_e = (_d = projectExports[projectExports.length - 2]) === null || _d === void 0 ? void 0 : _d.id) !== null && _e !== void 0 ? _e : (_f = projectExports[0]) === null || _f === void 0 ? void 0 : _f.id) !== null && _g !== void 0 ? _g : '');
            setCompareTarget((_l = (_j = (_h = projectExports[projectExports.length - 1]) === null || _h === void 0 ? void 0 : _h.id) !== null && _j !== void 0 ? _j : (_k = projectExports[0]) === null || _k === void 0 ? void 0 : _k.id) !== null && _l !== void 0 ? _l : '');
            appendLog(`已加载项目：${result.project.id}`);
        });
    };
    useEffect(() => {
        void loadProjects();
    }, [backendUrl]);
    const createOrSaveProject = async () => {
        await withBusy('保存项目', async () => {
            var _a;
            const result = await apiPost(buildUrl(backendUrl, '/projects'), {
                id: projectId,
                name: projectName || projectId
            });
            setCurrentProject(result.project);
            setProjectId(result.project.id);
            setProjectName((_a = result.project.name) !== null && _a !== void 0 ? _a : result.project.id);
            await loadProjects();
            appendLog(`项目已保存：${result.project.id}`);
        });
    };
    const updateSample = (id, field, value) => {
        setSamples(current => current.map(sample => (sample.id === id ? { ...sample, [field]: value } : sample)));
    };
    const addSample = () => {
        const id = `S${samples.length + 1}`;
        setSamples(current => [...current, createSample(id)]);
        setActiveSampleId(id);
    };
    const removeSample = (id) => {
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
            var _a, _b, _c, _d;
            const report = await apiPost(buildUrl(backendUrl, '/parse'), buildParsePayload());
            setParsedReport(report);
            setEvaluatedReport(null);
            setActiveStage('parse');
            appendLog(`解析完成：${(_b = (_a = report.summary) === null || _a === void 0 ? void 0 : _a.sample_count) !== null && _b !== void 0 ? _b : 0} 个样本，${(_d = (_c = report.custom_charts) === null || _c === void 0 ? void 0 : _c.length) !== null && _d !== void 0 ? _d : 0} 张扩展图。`);
        });
    };
    const evaluateRules = async () => {
        if (!parsedReport) {
            appendLog('请先完成解析，再进行规则评估。');
            setActiveStage('parse');
            return;
        }
        await withBusy('规则评估', async () => {
            var _a, _b, _c, _d;
            const report = await apiPost(buildUrl(backendUrl, '/rules/evaluate'), { report: parsedReport });
            setEvaluatedReport(report);
            setActiveStage('rules');
            appendLog(`规则评估完成：${(_b = (_a = report.summary) === null || _a === void 0 ? void 0 : _a.alert_count) !== null && _b !== void 0 ? _b : 0} 条提示，${(_d = (_c = report.evidence) === null || _c === void 0 ? void 0 : _c.length) !== null && _d !== void 0 ? _d : 0} 条证据。`);
        });
    };
    const chooseFiles = async (fileList) => {
        var _a;
        if (!(fileList === null || fileList === void 0 ? void 0 : fileList.length)) {
            return;
        }
        const nextMap = new Map(samples.map(sample => [sample.id, { ...sample }]));
        const accepted = [];
        const skipped = [];
        for (const file of Array.from(fileList)) {
            const mapped = inferFileMapping(file.name);
            if (!mapped) {
                skipped.push(file.name);
                continue;
            }
            const text = await file.text();
            const nextSample = (_a = nextMap.get(mapped.sampleId)) !== null && _a !== void 0 ? _a : createSample(mapped.sampleId);
            if (mapped.field === 'fastpJson') {
                nextSample.fastpJson = JSON.stringify(JSON.parse(text), null, 2);
            }
            else {
                nextSample[mapped.field] = text;
            }
            nextMap.set(mapped.sampleId, nextSample);
            accepted.push(file);
        }
        setSamples(Array.from(nextMap.values()));
        setQueuedFiles(accepted);
        if (accepted.length) {
            appendLog(`本地识别 ${accepted.length} 个文件，跳过 ${skipped.length} 个文件。`);
        }
        else {
            appendLog(`未识别到可解析文件，跳过 ${skipped.length} 个文件。`);
        }
    };
    const uploadAndParseFiles = async () => {
        if (!queuedFiles.length) {
            appendLog('请先选择需要上传解析的文件。');
            return;
        }
        await withBusy('上传解析', async () => {
            var _a;
            const formData = new FormData();
            queuedFiles.forEach(file => formData.append('files', file));
            const result = await apiPostForm(buildUrl(backendUrl, `/projects/${encodeURIComponent(projectId)}/files`), formData);
            setCurrentProject(result.project);
            setFileStatuses((_a = result.files) !== null && _a !== void 0 ? _a : []);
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
            var _a, _b;
            const result = await apiGet(buildUrl(backendUrl, '/report/engines'));
            setEngineStatus(result);
            appendLog(`PDF 引擎检查完成：${(_b = (_a = result === null || result === void 0 ? void 0 : result.pdf) === null || _a === void 0 ? void 0 : _a.preferred) !== null && _b !== void 0 ? _b : '未检测到可用引擎'}`);
        });
    };
    const reportOptionsPayload = () => ({
        ...outputOptions,
        built_in_chart_types: builtInChartTypes,
        selected_chart_ids: selectedReportChartIds
    });
    const reportWithCurrentChartProtocol = (report) => {
        const nextReport = { ...report };
        if (ordinationJson.trim()) {
            nextReport.ordination = parseJsonObject(ordinationJson, 'ordination');
        }
        if (customChartsJson.trim()) {
            nextReport.custom_charts = parseJsonArray(customChartsJson, 'custom_charts');
        }
        return nextReport;
    };
    const writeChartProtocols = (nextCharts) => {
        var _a;
        setCustomChartsJson(JSON.stringify(nextCharts, null, 2));
        if (nextCharts.length && !nextCharts.some(chart => { var _a; return String((_a = chart.id) !== null && _a !== void 0 ? _a : chart.title) === selectedProtocolId; })) {
            setSelectedProtocolId(String((_a = nextCharts[0].id) !== null && _a !== void 0 ? _a : nextCharts[0].title));
        }
    };
    const updateSelectedProtocol = (updater) => {
        var _a;
        const charts = customCharts;
        if (!selectedProtocol) {
            return;
        }
        const targetId = String((_a = selectedProtocol.id) !== null && _a !== void 0 ? _a : selectedProtocol.title);
        writeChartProtocols(charts.map(chart => { var _a; return (String((_a = chart.id) !== null && _a !== void 0 ? _a : chart.title) === targetId ? updater(chart) : chart); }));
    };
    const updateSelectedProtocolField = (field, value) => {
        updateSelectedProtocol(chart => ({ ...chart, [field]: value }));
    };
    const updateSelectedProtocolCaption = (field, value) => {
        updateSelectedProtocol(chart => {
            var _a;
            return ({
                ...chart,
                caption: {
                    ...((_a = chart.caption) !== null && _a !== void 0 ? _a : {}),
                    [field]: value
                }
            });
        });
    };
    const updateSelectedProtocolStyle = (field, value) => {
        updateSelectedProtocol(chart => {
            var _a;
            return ({
                ...chart,
                style: {
                    ...((_a = chart.style) !== null && _a !== void 0 ? _a : {}),
                    [field]: value
                }
            });
        });
    };
    const addChartProtocol = (type = 'stacked_bar') => {
        const next = createChartProtocol(type);
        writeChartProtocols([...customCharts, next]);
        setSelectedProtocolId(String(next.id));
    };
    const removeSelectedProtocol = () => {
        var _a;
        if (!selectedProtocol) {
            return;
        }
        const targetId = String((_a = selectedProtocol.id) !== null && _a !== void 0 ? _a : selectedProtocol.title);
        writeChartProtocols(customCharts.filter(chart => { var _a; return String((_a = chart.id) !== null && _a !== void 0 ? _a : chart.title) !== targetId; }));
    };
    const refreshChartSpecs = async () => {
        const baseReport = evaluatedReport !== null && evaluatedReport !== void 0 ? evaluatedReport : parsedReport;
        if (!baseReport) {
            appendLog('请先解析数据，再生成 ChartSpec 目录。');
            setActiveStage('parse');
            return;
        }
        await withBusy('生成图表目录', async () => {
            var _a, _b, _c;
            setChartSpecError('');
            const report = reportWithCurrentChartProtocol(baseReport);
            const result = await apiPost(buildUrl(backendUrl, '/report/charts/specs'), {
                report,
                chart_type: chartType,
                report_scope: reportScope
            });
            setChartSpecs((_a = result.charts) !== null && _a !== void 0 ? _a : []);
            appendLog(`图表目录已生成：${(_c = (_b = result.charts) === null || _b === void 0 ? void 0 : _b.length) !== null && _c !== void 0 ? _c : 0} 个 ChartSpec。`);
        });
    };
    const exportReport = async () => {
        const report = (evaluatedReport !== null && evaluatedReport !== void 0 ? evaluatedReport : parsedReport) ? reportWithCurrentChartProtocol((evaluatedReport !== null && evaluatedReport !== void 0 ? evaluatedReport : parsedReport)) : null;
        if (!report) {
            appendLog('请先解析数据，建议完成规则评估后再导出。');
            setActiveStage('parse');
            return;
        }
        await withBusy('导出报告', async () => {
            var _a, _b;
            const result = await apiPost(buildUrl(backendUrl, `/projects/${encodeURIComponent(projectId)}/report`), {
                report,
                fmt: exportFormat,
                chart_type: chartType,
                report_scope: reportScope,
                report_style: reportStyle,
                report_options: reportOptionsPayload(),
                report_content_overrides: reportContent
            });
            setLastExportPath(result.path);
            await loadProjects();
            await loadProject(projectId);
            setActiveStage('history');
            appendLog(`报告已导出：${(_b = (_a = result.export) === null || _a === void 0 ? void 0 : _a.id) !== null && _b !== void 0 ? _b : exportFormat.toUpperCase()} -> ${result.path}`);
        });
    };
    const exportSingleChart = async () => {
        var _a;
        const report = (evaluatedReport !== null && evaluatedReport !== void 0 ? evaluatedReport : parsedReport) ? reportWithCurrentChartProtocol((evaluatedReport !== null && evaluatedReport !== void 0 ? evaluatedReport : parsedReport)) : null;
        const chartId = selectedChartId || ((_a = chartOptions[0]) === null || _a === void 0 ? void 0 : _a.id);
        if (!report || !chartId) {
            appendLog('请先生成报告数据并选择可导出的图表。');
            return;
        }
        await withBusy('导出单图', async () => {
            const result = await apiPost(buildUrl(backendUrl, '/report/chart/export'), {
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
            const result = await apiGet(buildUrl(backendUrl, `/projects/${encodeURIComponent(projectId)}/exports/compare?base=${encodeURIComponent(compareBase)}&target=${encodeURIComponent(compareTarget)}`));
            setExportComparison(result.comparison);
            appendLog(`版本比较完成：${compareBase} -> ${compareTarget}`);
        });
    };
    const renderProjectStage = () => (_jsxs("div", { className: "metagen-stage-grid", children: [_jsxs("section", { className: "metagen-panel metagen-span-2", children: [_jsxs("div", { className: "metagen-panel-head", children: [_jsxs("div", { children: [_jsx("p", { children: "\u9879\u76EE\u80CC\u666F" }), _jsx("h2", { children: "\u5F53\u524D\u9879\u76EE" })] }), _jsx("button", { className: "metagen-button metagen-button--primary", onClick: createOrSaveProject, children: "\u4FDD\u5B58\u9879\u76EE" })] }), _jsxs("div", { className: "metagen-form-grid", children: [_jsxs("label", { children: [_jsx("span", { children: "\u9879\u76EE\u7F16\u53F7" }), _jsx("input", { value: projectId, onChange: event => setProjectId(event.target.value) })] }), _jsxs("label", { children: [_jsx("span", { children: "\u9879\u76EE\u540D\u79F0" }), _jsx("input", { value: projectName, onChange: event => setProjectName(event.target.value) })] }), _jsxs("label", { children: [_jsx("span", { children: "\u5BA2\u6237" }), _jsx("input", { value: projectClient, onChange: event => setProjectClient(event.target.value) })] }), _jsxs("label", { children: [_jsx("span", { children: "\u8BFE\u9898" }), _jsx("input", { value: projectSubject, onChange: event => setProjectSubject(event.target.value) })] }), _jsxs("label", { children: [_jsx("span", { children: "\u6D4B\u5E8F\u5E73\u53F0" }), _jsx("input", { value: sequencingPlatform, onChange: event => setSequencingPlatform(event.target.value) })] }), _jsxs("label", { children: [_jsx("span", { children: "\u8BFB\u957F" }), _jsx("input", { value: readLength, onChange: event => setReadLength(event.target.value) })] }), _jsxs("label", { className: "metagen-wide", children: [_jsx("span", { children: "\u6570\u636E\u5E93\u7248\u672C JSON" }), _jsx("textarea", { value: databaseVersions, onChange: event => setDatabaseVersions(event.target.value) })] })] })] }), _jsxs("section", { className: "metagen-panel", children: [_jsxs("div", { className: "metagen-panel-head", children: [_jsxs("div", { children: [_jsx("p", { children: "\u5DF2\u4FDD\u5B58\u9879\u76EE" }), _jsx("h2", { children: "\u9879\u76EE\u5217\u8868" })] }), _jsx("button", { className: "metagen-button", onClick: () => void loadProjects(), children: "\u5237\u65B0" })] }), _jsx("div", { className: "metagen-list", children: projects.length ? projects.map(project => {
                            var _a, _b;
                            return (_jsxs("button", { className: `metagen-list-tile ${project.id === projectId ? 'is-active' : ''}`, onClick: () => void loadProject(project.id), children: [_jsx("strong", { children: project.name || project.id }), _jsx("span", { children: project.id }), _jsxs("small", { children: [(_a = project.sample_count) !== null && _a !== void 0 ? _a : '-', " \u6837\u672C \u00B7 ", (_b = project.export_count) !== null && _b !== void 0 ? _b : 0, " \u6B21\u5BFC\u51FA"] })] }, project.id));
                        }) : _jsx("div", { className: "metagen-empty", children: "\u6682\u65E0\u5DF2\u4FDD\u5B58\u9879\u76EE" }) })] })] }));
    const renderImportStage = () => (_jsxs("div", { className: "metagen-stage-grid", children: [_jsxs("section", { className: "metagen-panel", children: [_jsxs("div", { className: "metagen-panel-head", children: [_jsxs("div", { children: [_jsx("p", { children: "\u6837\u672C" }), _jsx("h2", { children: "\u6837\u672C\u5217\u8868" })] }), _jsx("button", { className: "metagen-button metagen-button--primary", onClick: addSample, children: "\u65B0\u589E\u6837\u672C" })] }), _jsx("div", { className: "metagen-list", children: samples.map(sample => (_jsxs("button", { className: `metagen-list-tile ${sample.id === activeSampleId ? 'is-active' : ''}`, onClick: () => setActiveSampleId(sample.id), children: [_jsx("strong", { children: sample.name || sample.id }), _jsx("span", { children: sample.group || '未分组' }), _jsx("small", { children: hasSampleInput(sample) ? '已填写输入' : '待填写输入' })] }, sample.id))) })] }), _jsxs("section", { className: "metagen-panel metagen-span-2", children: [_jsxs("div", { className: "metagen-panel-head", children: [_jsxs("div", { children: [_jsx("p", { children: "\u624B\u52A8\u8F93\u5165" }), _jsxs("h2", { children: [activeSample === null || activeSample === void 0 ? void 0 : activeSample.id, " \u6837\u672C\u8F93\u5165"] })] }), _jsx("button", { className: "metagen-button", onClick: () => removeSample(activeSample.id), children: "\u79FB\u9664\u6837\u672C" })] }), _jsxs("div", { className: "metagen-form-grid", children: [_jsxs("label", { children: [_jsx("span", { children: "\u6837\u672C\u7F16\u53F7" }), _jsx("input", { value: activeSample.id, onChange: event => updateSample(activeSample.id, 'id', event.target.value) })] }), _jsxs("label", { children: [_jsx("span", { children: "\u6837\u672C\u540D\u79F0" }), _jsx("input", { value: activeSample.name, onChange: event => updateSample(activeSample.id, 'name', event.target.value) })] }), _jsxs("label", { children: [_jsx("span", { children: "\u5206\u7EC4" }), _jsx("input", { value: activeSample.group, onChange: event => updateSample(activeSample.id, 'group', event.target.value) })] }), _jsxs("label", { children: [_jsx("span", { children: "\u6765\u6E90" }), _jsx("input", { value: activeSample.source, onChange: event => updateSample(activeSample.id, 'source', event.target.value) })] }), _jsxs("label", { children: [_jsx("span", { children: "\u6279\u6B21" }), _jsx("input", { value: activeSample.batch, onChange: event => updateSample(activeSample.id, 'batch', event.target.value) })] }), _jsxs("label", { children: [_jsx("span", { children: "\u5904\u7406 / \u65F6\u95F4\u70B9" }), _jsx("input", { value: `${activeSample.treatment}${activeSample.timepoint ? ` / ${activeSample.timepoint}` : ''}`, onChange: event => updateSample(activeSample.id, 'treatment', event.target.value) })] }), _jsxs("label", { className: "metagen-wide", children: [_jsx("span", { children: "\u539F\u59CB\u6587\u4EF6\u8DEF\u5F84\uFF08\u6BCF\u884C\u4E00\u4E2A\uFF09" }), _jsx("textarea", { value: activeSample.rawFiles, onChange: event => updateSample(activeSample.id, 'rawFiles', event.target.value) })] }), _jsxs("label", { className: "metagen-wide", children: [_jsx("span", { children: "fastp JSON\uFF08\u8D28\u63A7\uFF09" }), _jsx("textarea", { value: activeSample.fastpJson, onChange: event => updateSample(activeSample.id, 'fastpJson', event.target.value) })] }), _jsxs("label", { children: [_jsx("span", { children: "Kraken2 \u62A5\u544A\uFF08\u5206\u7C7B\uFF09" }), _jsx("textarea", { value: activeSample.kraken2Report, onChange: event => updateSample(activeSample.id, 'kraken2Report', event.target.value) })] }), _jsxs("label", { children: [_jsx("span", { children: "MetaBAT2 TSV\uFF08\u5206\u7BB1\uFF09" }), _jsx("textarea", { value: activeSample.metabat2Tsv, onChange: event => updateSample(activeSample.id, 'metabat2Tsv', event.target.value) })] }), _jsxs("label", { children: [_jsx("span", { children: "QUAST \u62A5\u544A / TSV\uFF08\u7EC4\u88C5\uFF09" }), _jsx("textarea", { value: activeSample.quastReport, onChange: event => updateSample(activeSample.id, 'quastReport', event.target.value) })] }), _jsxs("label", { children: [_jsx("span", { children: "CheckM TSV\uFF08\u5B8C\u6574\u6027\u8BC4\u4F30\uFF09" }), _jsx("textarea", { value: activeSample.checkmTsv, onChange: event => updateSample(activeSample.id, 'checkmTsv', event.target.value) })] }), _jsxs("label", { className: "metagen-wide", children: [_jsx("span", { children: "\u529F\u80FD\u5206\u6790 JSON" }), _jsx("textarea", { value: activeSample.functionJson, onChange: event => updateSample(activeSample.id, 'functionJson', event.target.value) })] })] })] }), _jsxs("section", { className: "metagen-panel metagen-span-3", children: [_jsxs("div", { className: "metagen-panel-head", children: [_jsxs("div", { children: [_jsx("p", { children: "\u6279\u91CF\u5BFC\u5165" }), _jsx("h2", { children: "\u6279\u91CF\u5BFC\u5165\u4E0E\u540E\u7AEF\u4E0A\u4F20" })] }), _jsxs("div", { className: "metagen-actions", children: [_jsxs("label", { className: "metagen-button metagen-file-button", children: ["\u9009\u62E9\u6587\u4EF6", _jsx("input", { type: "file", multiple: true, accept: ".json,.tsv,.txt,.report", onChange: event => void chooseFiles(event.currentTarget.files) })] }), _jsx("button", { className: "metagen-button metagen-button--primary", onClick: uploadAndParseFiles, children: "\u4E0A\u4F20\u5E76\u89E3\u6790" })] })] }), _jsxs("div", { className: "metagen-file-strip", children: [_jsx("span", { children: "\u8BC6\u522B\u89C4\u5219" }), _jsx("code", { children: "_fastp.json" }), _jsx("code", { children: "_kraken2.report" }), _jsx("code", { children: "_metabat2.tsv" }), _jsx("code", { children: "_quast.tsv" }), _jsx("code", { children: "_checkm.tsv" })] }), _jsx("div", { className: "metagen-table-wrap", children: _jsxs("table", { className: "metagen-table", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "\u6587\u4EF6" }), _jsx("th", { children: "\u72B6\u6001" }), _jsx("th", { children: "\u6837\u672C" }), _jsx("th", { children: "\u7C7B\u578B" }), _jsx("th", { children: "\u9519\u8BEF" })] }) }), _jsx("tbody", { children: fileStatuses.length ? fileStatuses.map(file => {
                                        var _a, _b, _c, _d, _e;
                                        return (_jsxs("tr", { children: [_jsx("td", { children: file.filename }), _jsx("td", { children: (_a = FILE_STATUS_LABELS[file.status]) !== null && _a !== void 0 ? _a : file.status }), _jsx("td", { children: (_b = file.sample_id) !== null && _b !== void 0 ? _b : '-' }), _jsx("td", { children: (_d = (_c = SAMPLE_FIELD_LABELS[file.field]) !== null && _c !== void 0 ? _c : file.field) !== null && _d !== void 0 ? _d : '-' }), _jsx("td", { children: (_e = file.error) !== null && _e !== void 0 ? _e : '-' })] }, `${file.filename}-${file.status}`));
                                    }) : (_jsx("tr", { children: _jsx("td", { colSpan: 5, children: "\u9009\u62E9\u5E76\u4E0A\u4F20\u6587\u4EF6\u540E\uFF0C\u8FD9\u91CC\u4F1A\u663E\u793A\u89E3\u6790\u72B6\u6001\u3002" }) })) })] }) })] })] }));
    const renderParseStage = () => {
        var _a, _b, _c, _d, _e, _f;
        return (_jsxs("div", { className: "metagen-stage-grid", children: [_jsxs("section", { className: "metagen-panel metagen-span-3", children: [_jsxs("div", { className: "metagen-panel-head", children: [_jsxs("div", { children: [_jsx("p", { children: "\u89E3\u6790" }), _jsx("h2", { children: "\u89E3\u6790\u4E0E\u6570\u636E\u6821\u9A8C" })] }), _jsx("button", { className: "metagen-button metagen-button--primary", onClick: parseDrafts, children: "\u89E3\u6790\u6570\u636E" })] }), _jsxs("div", { className: "metagen-kpi-grid", children: [_jsxs("div", { children: [_jsx("span", { children: "\u6837\u672C\u6570" }), _jsx("strong", { children: (_b = (_a = previewReport === null || previewReport === void 0 ? void 0 : previewReport.summary) === null || _a === void 0 ? void 0 : _a.sample_count) !== null && _b !== void 0 ? _b : '-' })] }), _jsxs("div", { children: [_jsx("span", { children: "\u5E73\u5747 Q30" }), _jsx("strong", { children: formatPercent((_c = previewReport === null || previewReport === void 0 ? void 0 : previewReport.summary) === null || _c === void 0 ? void 0 : _c.avg_q30_rate) })] }), _jsxs("div", { children: [_jsx("span", { children: "\u5E73\u5747\u5206\u7C7B\u7387" }), _jsx("strong", { children: formatPercent((_d = previewReport === null || previewReport === void 0 ? void 0 : previewReport.summary) === null || _d === void 0 ? void 0 : _d.avg_classified_rate) })] }), _jsxs("div", { children: [_jsx("span", { children: "\u6269\u5C55\u56FE\u8868" }), _jsx("strong", { children: (_f = (_e = previewReport === null || previewReport === void 0 ? void 0 : previewReport.custom_charts) === null || _e === void 0 ? void 0 : _e.length) !== null && _f !== void 0 ? _f : customCharts.length })] })] })] }), _jsxs("section", { className: "metagen-panel metagen-span-2", children: [_jsx("div", { className: "metagen-panel-head", children: _jsxs("div", { children: [_jsx("p", { children: "\u6BD4\u8F83" }), _jsx("h2", { children: "\u9879\u76EE\u7EA7\u6BD4\u8F83\u8868" })] }) }), _jsx("div", { className: "metagen-table-wrap", children: _jsxs("table", { className: "metagen-table", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "\u6837\u672C" }), _jsx("th", { children: "\u5206\u7EC4" }), _jsx("th", { children: "Q30" }), _jsx("th", { children: "\u5206\u7C7B\u7387" }), _jsx("th", { children: "\u9AD8\u8D28\u91CF Bin" }), _jsx("th", { children: "N50" })] }) }), _jsx("tbody", { children: comparisonRows.length ? comparisonRows.map(row => {
                                            var _a;
                                            return (_jsxs("tr", { children: [_jsx("td", { children: row.sample_id }), _jsx("td", { children: (_a = row.group) !== null && _a !== void 0 ? _a : '-' }), _jsx("td", { children: formatPercent(row.q30_rate) }), _jsx("td", { children: formatPercent(row.classified_rate) }), _jsx("td", { children: formatNumber(row.high_quality_bins) }), _jsx("td", { children: formatNumber(row.n50) })] }, String(row.sample_id)));
                                        }) : _jsx("tr", { children: _jsx("td", { colSpan: 6, children: "\u89E3\u6790\u540E\u663E\u793A\u591A\u6837\u672C\u6BD4\u8F83\u3002" }) }) })] }) })] }), _jsxs("section", { className: "metagen-panel", children: [_jsx("div", { className: "metagen-panel-head", children: _jsxs("div", { children: [_jsx("p", { children: "\u8FD0\u884C\u68C0\u67E5" }), _jsx("h2", { children: "\u5206\u6790\u8FD0\u884C\u8BB0\u5F55" })] }) }), _jsx("div", { className: "metagen-list", children: analysisRuns.length ? analysisRuns.slice(0, 8).map(run => {
                                var _a, _b;
                                return (_jsxs("div", { className: "metagen-list-tile", children: [_jsx("strong", { children: run.run_id }), _jsx("span", { children: run.module === 'parse' ? '解析' : (_a = run.module) !== null && _a !== void 0 ? _a : '解析' }), _jsx("small", { children: ((_b = run.input_file_checks) !== null && _b !== void 0 ? _b : []).filter((item) => item.exists).map((item) => item.path).join(', ') || '暂无输入文件' })] }, String(run.run_id)));
                            }) : _jsx("div", { className: "metagen-empty", children: "\u89E3\u6790\u540E\u751F\u6210\u8F93\u5165\u6587\u4EF6\u68C0\u67E5\u4E0E\u5206\u6790\u8FD0\u884C\u8BB0\u5F55\u3002" }) })] }), _jsxs("section", { className: "metagen-panel metagen-span-3", children: [_jsx("div", { className: "metagen-panel-head", children: _jsxs("div", { children: [_jsx("p", { children: "\u6570\u636E\u8F7D\u8377" }), _jsx("h2", { children: "\u7EDF\u4E00\u62A5\u544A JSON" })] }) }), _jsx("pre", { className: "metagen-code", children: JSON.stringify(previewReport !== null && previewReport !== void 0 ? previewReport : {}, null, 2) })] })] }));
    };
    const renderRulesStage = () => {
        var _a, _b, _c, _d, _e, _f, _g;
        return (_jsxs("div", { className: "metagen-stage-grid", children: [_jsxs("section", { className: "metagen-panel metagen-span-3", children: [_jsxs("div", { className: "metagen-panel-head", children: [_jsxs("div", { children: [_jsx("p", { children: "\u89C4\u5219" }), _jsx("h2", { children: "\u8D28\u91CF\u89C4\u5219\u8BC4\u4F30" })] }), _jsx("button", { className: "metagen-button metagen-button--primary", onClick: evaluateRules, children: "\u89C4\u5219\u8BC4\u4F30" })] }), _jsxs("div", { className: "metagen-kpi-grid", children: [_jsxs("div", { children: [_jsx("span", { children: "\u63D0\u793A\u603B\u6570" }), _jsx("strong", { children: (_b = (_a = previewReport === null || previewReport === void 0 ? void 0 : previewReport.summary) === null || _a === void 0 ? void 0 : _a.alert_count) !== null && _b !== void 0 ? _b : '-' })] }), _jsxs("div", { children: [_jsx("span", { children: "\u4E25\u91CD\u63D0\u793A" }), _jsx("strong", { children: (_d = (_c = previewReport === null || previewReport === void 0 ? void 0 : previewReport.summary) === null || _c === void 0 ? void 0 : _c.severe_alert_count) !== null && _d !== void 0 ? _d : '-' })] }), _jsxs("div", { children: [_jsx("span", { children: "\u8BC1\u636E\u94FE" }), _jsx("strong", { children: evidenceRows.length || '-' })] }), _jsxs("div", { children: [_jsx("span", { children: "\u89C4\u5219\u7248\u672C" }), _jsx("strong", { children: (_e = previewReport === null || previewReport === void 0 ? void 0 : previewReport.rules_version) !== null && _e !== void 0 ? _e : '-' })] })] })] }), _jsxs("section", { className: "metagen-panel metagen-span-2", children: [_jsx("div", { className: "metagen-panel-head", children: _jsxs("div", { children: [_jsx("p", { children: "\u98CE\u9669\u63D0\u793A" }), _jsx("h2", { children: "\u6837\u672C\u98CE\u9669\u63D0\u793A" })] }) }), _jsx("div", { className: "metagen-list", children: ((_f = previewReport === null || previewReport === void 0 ? void 0 : previewReport.samples) !== null && _f !== void 0 ? _f : []).flatMap(sample => { var _a; return ((_a = sample.alerts) !== null && _a !== void 0 ? _a : []).map((alert, index) => ({ sample, alert, index })); }).length ? (((_g = previewReport === null || previewReport === void 0 ? void 0 : previewReport.samples) !== null && _g !== void 0 ? _g : []).flatMap(sample => {
                                var _a;
                                return ((_a = sample.alerts) !== null && _a !== void 0 ? _a : []).map((alert, index) => {
                                    var _a, _b, _c;
                                    return (_jsxs("div", { className: "metagen-alert", children: [_jsxs("strong", { children: [sample.sample_id, " \u00B7 ", alert.code] }), _jsx("span", { children: (_b = (_a = alert.problem) !== null && _a !== void 0 ? _a : alert.message) !== null && _b !== void 0 ? _b : '-' }), _jsx("small", { children: (_c = alert.recommendation) !== null && _c !== void 0 ? _c : '-' })] }, `${sample.sample_id}-${alert.code}-${index}`));
                                });
                            })) : _jsx("div", { className: "metagen-empty", children: "\u89C4\u5219\u8BC4\u4F30\u540E\u663E\u793A\u98CE\u9669\u63D0\u793A\u3002" }) })] }), _jsxs("section", { className: "metagen-panel", children: [_jsx("div", { className: "metagen-panel-head", children: _jsxs("div", { children: [_jsx("p", { children: "\u8BC1\u636E\u94FE" }), _jsx("h2", { children: "\u8BC1\u636E\u94FE" })] }) }), _jsx("div", { className: "metagen-list", children: evidenceRows.length ? evidenceRows.slice(0, 10).map(item => {
                                var _a, _b;
                                return (_jsxs("div", { className: "metagen-list-tile", children: [_jsx("strong", { children: (_a = item.metric) !== null && _a !== void 0 ? _a : item.rule_code }), _jsx("span", { children: (_b = item.sample_id) !== null && _b !== void 0 ? _b : '-' }), _jsxs("small", { children: ["\u6570\u503C ", formatNumber(item.value), " / \u9608\u503C ", formatNumber(item.threshold)] })] }, String(item.evidence_id)));
                            }) : _jsx("div", { className: "metagen-empty", children: "\u6682\u65E0\u8BC1\u636E\u94FE\u3002" }) })] })] }));
    };
    const renderChartsStage = () => {
        var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m;
        return (_jsxs("div", { className: "metagen-stage-grid", children: [_jsxs("section", { className: "metagen-panel", children: [_jsx("div", { className: "metagen-panel-head", children: _jsxs("div", { children: [_jsx("p", { children: "Built-in" }), _jsx("h2", { children: "\u5185\u7F6E\u56FE\u8868\u7C7B\u578B" })] }) }), _jsx("div", { className: "metagen-checks", children: Object.keys(CHART_TYPE_LABELS).map(type => (_jsxs("label", { className: "metagen-check", children: [_jsx("input", { type: "checkbox", checked: builtInChartTypes.includes(type), onChange: event => setBuiltInChartTypes(current => event.target.checked ? [...current, type] : current.filter(item => item !== type)) }), _jsx("span", { children: CHART_TYPE_LABELS[type] })] }, type))) })] }), _jsxs("section", { className: "metagen-panel metagen-span-2", children: [_jsxs("div", { className: "metagen-panel-head", children: [_jsxs("div", { children: [_jsx("p", { children: "Chart Protocol" }), _jsx("h2", { children: "\u56FE\u8868\u534F\u8BAE\u5E93" })] }), _jsxs("div", { className: "metagen-actions", children: [_jsx("button", { className: "metagen-button", onClick: () => addChartProtocol('stacked_bar'), children: "\u65B0\u5EFA\u534F\u8BAE" }), _jsx("button", { className: "metagen-button", onClick: () => setCustomChartsJson(CHART_PRESET), children: "\u8F7D\u5165\u793A\u4F8B" })] })] }), _jsx("div", { className: "metagen-protocol-list", children: customCharts.length ? customCharts.map(chart => {
                                var _a, _b, _c, _d, _e;
                                const chartId = String((_a = chart.id) !== null && _a !== void 0 ? _a : chart.title);
                                return (_jsxs("button", { className: `metagen-protocol-tile ${chartId === String((_b = selectedProtocol === null || selectedProtocol === void 0 ? void 0 : selectedProtocol.id) !== null && _b !== void 0 ? _b : selectedProtocol === null || selectedProtocol === void 0 ? void 0 : selectedProtocol.title) ? 'is-active' : ''}`, onClick: () => setSelectedProtocolId(chartId), children: [_jsx("strong", { children: (_c = chart.title) !== null && _c !== void 0 ? _c : chartId }), _jsxs("span", { children: [(_d = chart.type) !== null && _d !== void 0 ? _d : 'asset', " \u00B7 ", (_e = chart.section) !== null && _e !== void 0 ? _e : 'overview'] }), _jsx("small", { children: chart.data_source || '未设置 data_source' })] }, chartId));
                            }) : _jsx("div", { className: "metagen-empty", children: "\u6682\u65E0\u6269\u5C55\u56FE\u8868\u534F\u8BAE\u3002" }) })] }), _jsxs("section", { className: "metagen-panel metagen-span-2", children: [_jsxs("div", { className: "metagen-panel-head", children: [_jsxs("div", { children: [_jsx("p", { children: "Protocol Editor" }), _jsx("h2", { children: "\u534F\u8BAE\u5B57\u6BB5\u7F16\u8F91" })] }), _jsx("button", { className: "metagen-button", onClick: removeSelectedProtocol, disabled: !selectedProtocol, children: "\u79FB\u9664\u5F53\u524D\u534F\u8BAE" })] }), selectedProtocol ? (_jsxs("div", { className: "metagen-chart-editor-grid", children: [_jsxs("label", { className: "metagen-field-only", children: [_jsx("span", { children: "\u56FE\u8868 ID" }), _jsx("input", { value: String((_a = selectedProtocol.id) !== null && _a !== void 0 ? _a : ''), onChange: event => updateSelectedProtocolField('id', event.target.value) })] }), _jsxs("label", { className: "metagen-field-only", children: [_jsx("span", { children: "\u56FE\u8868\u7C7B\u578B" }), _jsx("select", { value: String((_b = selectedProtocol.type) !== null && _b !== void 0 ? _b : 'asset'), onChange: event => updateSelectedProtocolField('type', event.target.value), children: CHART_PROTOCOL_TYPES.map(type => _jsx("option", { value: type, children: type }, type)) })] }), _jsxs("label", { className: "metagen-field-only metagen-chart-editor-wide", children: [_jsx("span", { children: "\u6807\u9898" }), _jsx("input", { value: String((_c = selectedProtocol.title) !== null && _c !== void 0 ? _c : ''), onChange: event => updateSelectedProtocolField('title', event.target.value) })] }), _jsxs("label", { className: "metagen-field-only", children: [_jsx("span", { children: "\u62A5\u544A\u7AE0\u8282" }), _jsx("select", { value: String((_e = (_d = selectedProtocol.section) !== null && _d !== void 0 ? _d : selectedProtocol.section_key) !== null && _e !== void 0 ? _e : 'taxonomy_visual'), onChange: event => updateSelectedProtocolField('section', event.target.value), children: CHART_SECTION_OPTIONS.map(section => _jsx("option", { value: section.id, children: section.label }, section.id)) })] }), _jsxs("label", { className: "metagen-field-only", children: [_jsx("span", { children: "\u6570\u636E\u6E90" }), _jsx("input", { value: String((_f = selectedProtocol.data_source) !== null && _f !== void 0 ? _f : ''), placeholder: "taxonomy.abundance.phylum", onChange: event => updateSelectedProtocolField('data_source', event.target.value) })] }), _jsxs("label", { className: "metagen-field-only", children: [_jsx("span", { children: "\u5206\u7EC4\u989C\u8272" }), _jsx("input", { value: protocolColors, placeholder: "#2b8a7e, #4f6fb5, #b7791f", onChange: event => updateSelectedProtocolStyle('colors', event.target.value.split(',').map(item => item.trim()).filter(Boolean)) })] }), _jsxs("label", { className: "metagen-field-only", children: [_jsx("span", { children: "\u6392\u5E8F\u65B9\u5F0F" }), _jsx("select", { value: String((_h = (_g = selectedProtocol.style) === null || _g === void 0 ? void 0 : _g.sort_by) !== null && _h !== void 0 ? _h : ''), onChange: event => updateSelectedProtocolStyle('sort_by', event.target.value), children: CHART_SORT_OPTIONS.map(option => _jsx("option", { value: option.id, children: option.label }, option.id)) })] }), _jsxs("label", { className: "metagen-check metagen-chart-editor-wide", children: [_jsx("input", { type: "checkbox", checked: selectedProtocol.include_in_report !== false, onChange: event => updateSelectedProtocolField('include_in_report', event.target.checked) }), _jsxs("span", { children: ["\u7EB3\u5165\u62A5\u544A", _jsx("small", { children: "\u5173\u95ED\u540E\u540E\u7AEF\u4ECD\u53EF\u4FDD\u7559\u534F\u8BAE\uFF0C\u4F46\u4E0D\u8FDB\u5165\u62A5\u544A\u56FE\u8868\u5217\u8868\u3002" })] })] }), _jsxs("label", { className: "metagen-field-only metagen-chart-editor-wide", children: [_jsx("span", { children: "\u56FE\u6CE8\u6458\u8981" }), _jsx("input", { value: String((_k = (_j = selectedProtocol.caption) === null || _j === void 0 ? void 0 : _j.summary) !== null && _k !== void 0 ? _k : ''), onChange: event => updateSelectedProtocolCaption('summary', event.target.value) })] }), _jsxs("label", { className: "metagen-field-only metagen-chart-editor-wide", children: [_jsx("span", { children: "\u89E3\u91CA\u8BF4\u660E" }), _jsx("textarea", { value: String((_m = (_l = selectedProtocol.caption) === null || _l === void 0 ? void 0 : _l.interpretation) !== null && _m !== void 0 ? _m : ''), onChange: event => updateSelectedProtocolCaption('interpretation', event.target.value) })] }), _jsxs("label", { className: "metagen-field-only metagen-chart-editor-wide", children: [_jsx("span", { children: "\u8BC1\u636E\u94FE JSON" }), _jsx("textarea", { value: protocolEvidenceText, onChange: event => setProtocolEvidenceText(event.target.value), onBlur: () => {
                                                var _a, _b;
                                                try {
                                                    updateSelectedProtocolCaption('evidence', parseJsonArray(protocolEvidenceText, 'caption.evidence'));
                                                }
                                                catch {
                                                    appendLog('证据链 JSON 格式错误，已保留原值。');
                                                    setProtocolEvidenceText(stringifyJson((_b = (_a = selectedProtocol === null || selectedProtocol === void 0 ? void 0 : selectedProtocol.caption) === null || _a === void 0 ? void 0 : _a.evidence) !== null && _b !== void 0 ? _b : []));
                                                }
                                            } })] }), _jsxs("label", { className: "metagen-field-only metagen-chart-editor-wide", children: [_jsx("span", { children: "\u6570\u636E\u8F7D\u8377 JSON" }), _jsx("textarea", { value: protocolDataText, onChange: event => setProtocolDataText(event.target.value), onBlur: () => {
                                                var _a;
                                                try {
                                                    updateSelectedProtocolField('data', parseJsonObject(protocolDataText, 'chart.data'));
                                                }
                                                catch {
                                                    appendLog('图表 data JSON 格式错误，已保留原值。');
                                                    setProtocolDataText(stringifyJson((_a = selectedProtocol === null || selectedProtocol === void 0 ? void 0 : selectedProtocol.data) !== null && _a !== void 0 ? _a : {}));
                                                }
                                            } })] })] })) : _jsx("div", { className: "metagen-empty", children: "\u9009\u62E9\u6216\u65B0\u5EFA\u4E00\u4E2A\u56FE\u8868\u534F\u8BAE\u540E\u5F00\u59CB\u7F16\u8F91\u3002" })] }), _jsxs("section", { className: "metagen-panel", children: [_jsx("div", { className: "metagen-panel-head", children: _jsxs("div", { children: [_jsx("p", { children: "\u5355\u56FE" }), _jsx("h2", { children: "\u5355\u56FE\u5BFC\u51FA" })] }) }), _jsxs("label", { className: "metagen-field-only", children: [_jsx("span", { children: "\u53EF\u5BFC\u51FA\u56FE\u8868" }), _jsxs("select", { value: selectedChartId, onChange: event => setSelectedChartId(event.target.value), children: [_jsx("option", { value: "", children: "\u81EA\u52A8\u9009\u62E9\u7B2C\u4E00\u5F20\u56FE" }), chartOptions.map(option => _jsx("option", { value: option.id, children: option.label }, option.id))] })] }), _jsx("button", { className: "metagen-button metagen-button--primary metagen-full", onClick: exportSingleChart, children: "\u5BFC\u51FA\u9009\u4E2D\u56FE\u8868" })] }), _jsxs("section", { className: "metagen-panel metagen-span-3", children: [_jsxs("div", { className: "metagen-panel-head", children: [_jsxs("div", { children: [_jsx("p", { children: "ChartSpec" }), _jsx("h2", { children: "\u540E\u7AEF\u771F\u5B9E\u56FE\u8868\u76EE\u5F55" })] }), _jsx("button", { className: "metagen-button metagen-button--primary", onClick: refreshChartSpecs, children: "\u751F\u6210 ChartSpec \u76EE\u5F55" })] }), chartSpecError ? _jsx("div", { className: "metagen-empty", children: chartSpecError }) : null, _jsx("div", { className: "metagen-chart-spec-grid", children: chartSpecs.length ? chartSpecs.map(spec => {
                                var _a;
                                return (_jsxs("article", { className: "metagen-chart-spec-card", children: [_jsxs("div", { children: [_jsx("strong", { children: spec.title || spec.id }), _jsx("span", { children: spec.id })] }), _jsxs("dl", { children: [_jsxs("div", { children: [_jsx("dt", { children: "type" }), _jsx("dd", { children: spec.type || '-' })] }), _jsxs("div", { children: [_jsx("dt", { children: "section" }), _jsx("dd", { children: spec.section || spec.report_stage || '-' })] }), _jsxs("div", { children: [_jsx("dt", { children: "data" }), _jsx("dd", { children: spec.data_source || '-' })] }), _jsxs("div", { children: [_jsx("dt", { children: "export" }), _jsx("dd", { children: spec.export_extension || '-' })] })] }), _jsx("p", { children: ((_a = spec.caption) === null || _a === void 0 ? void 0 : _a.summary) || spec.description || '暂无图注摘要。' })] }, spec.id));
                            }) : _jsx("div", { className: "metagen-empty", children: "\u70B9\u51FB\u751F\u6210\u540E\u663E\u793A\u6240\u6709\u7EDF\u4E00 ChartSpec\uFF0C\u5305\u62EC\u5185\u7F6E\u56FE\u3001\u6269\u5C55\u56FE\u548C poster\u3002" }) })] }), _jsxs("section", { className: "metagen-panel metagen-span-3", children: [_jsxs("div", { className: "metagen-panel-head", children: [_jsxs("div", { children: [_jsx("p", { children: "\u62A5\u544A\u56FE\u8868" }), _jsx("h2", { children: "\u62A5\u544A\u5185\u56FE\u8868\u9009\u62E9" })] }), _jsxs("div", { className: "metagen-actions", children: [_jsx("button", { className: "metagen-button", onClick: () => setSelectedReportChartIds(chartOptions.map(option => option.id)), children: "\u5168\u9009" }), _jsx("button", { className: "metagen-button", onClick: () => setSelectedReportChartIds([]), children: "\u6E05\u7A7A" })] })] }), _jsx("div", { className: "metagen-chart-pick-grid", children: chartOptions.map(option => (_jsxs("label", { className: "metagen-check", children: [_jsx("input", { type: "checkbox", checked: selectedReportChartIds.includes(option.id), onChange: event => {
                                            setSelectedReportChartIds(current => {
                                                const next = new Set(current);
                                                if (event.target.checked) {
                                                    next.add(option.id);
                                                }
                                                else {
                                                    next.delete(option.id);
                                                }
                                                return chartOptions.map(item => item.id).filter(id => next.has(id));
                                            });
                                        } }), _jsxs("span", { children: [option.label, _jsx("small", { children: option.id })] })] }, option.id))) })] })] }));
    };
    const reportSamples = (_o = previewReport === null || previewReport === void 0 ? void 0 : previewReport.samples) !== null && _o !== void 0 ? _o : [];
    const selectedReportCharts = chartOptions.filter(option => selectedReportChartIds.includes(option.id));
    const taxonomyPreviewCharts = selectedReportCharts.filter(option => /taxonomy|kraken|classified|venn|krona|sankey|cca|rda|pcoa|stack|hierarchy/i.test(`${option.id} ${option.label}`));
    const functionPreviewCharts = selectedReportCharts.filter(option => /function|kegg|eggnog|cazy|go|network|circos|heatmap|correlation/i.test(`${option.id} ${option.label}`));
    const alertItems = reportSamples.flatMap(sample => { var _a; return ((_a = sample.alerts) !== null && _a !== void 0 ? _a : []).map((alert, index) => ({ sample, alert, index })); });
    const databaseVersionRows = (() => {
        try {
            return Object.entries(parseJsonObject(databaseVersions, 'database_versions')).filter(([, value]) => value !== '');
        }
        catch {
            return [];
        }
    })();
    const renderReportText = (value, fallback) => (_jsx("p", { className: "metagen-preview-text", children: value.trim() || fallback }));
    const renderChartList = (items, emptyText) => (items.length ? (_jsx("div", { className: "metagen-preview-chart-list", children: items.slice(0, 10).map(option => (_jsxs("div", { children: [_jsx("strong", { children: option.label }), _jsx("span", { children: option.id })] }, option.id))) })) : (_jsx("p", { className: "metagen-preview-text", children: emptyText })));
    const renderEditorStage = () => {
        var _a, _b, _c, _d, _e, _f, _g, _h;
        return (_jsxs("div", { className: "metagen-stage-grid", children: [_jsxs("section", { className: "metagen-panel metagen-span-2", children: [_jsx("div", { className: "metagen-panel-head", children: _jsxs("div", { children: [_jsx("p", { children: "\u53EF\u7F16\u8F91\u6587\u6848" }), _jsx("h2", { children: "\u62A5\u544A\u7AE0\u8282\u6587\u6848" })] }) }), _jsx("div", { className: "metagen-editor-list", children: CONTENT_FIELDS.map(field => (_jsxs("label", { children: [_jsxs("span", { children: [field.label, _jsx("small", { children: field.hint })] }), _jsx("textarea", { value: reportContent[field.id], onChange: event => setReportContent(current => ({ ...current, [field.id]: event.target.value })) })] }, field.id))) })] }), _jsxs("section", { className: "metagen-panel", children: [_jsx("div", { className: "metagen-panel-head", children: _jsxs("div", { children: [_jsx("p", { children: "\u6A21\u5757" }), _jsx("h2", { children: "\u62A5\u544A\u6A21\u5757" })] }) }), _jsx("div", { className: "metagen-checks", children: Object.keys(outputOptions).map(key => {
                                var _a;
                                return (_jsxs("label", { className: "metagen-check", children: [_jsx("input", { type: "checkbox", checked: outputOptions[key], onChange: event => setOutputOptions(current => ({ ...current, [key]: event.target.checked })) }), _jsx("span", { children: (_a = OUTPUT_OPTION_LABELS[key]) !== null && _a !== void 0 ? _a : key })] }, key));
                            }) })] }), _jsxs("section", { className: "metagen-panel metagen-span-3", children: [_jsx("div", { className: "metagen-panel-head", children: _jsxs("div", { children: [_jsx("p", { children: "\u9884\u89C8" }), _jsx("h2", { children: "\u62A5\u544A\u9884\u89C8" })] }) }), _jsxs("div", { className: "metagen-report-preview", children: [_jsx("h1", { children: reportContent.report_title || `${projectName} 分析报告` }), _jsxs("div", { className: "metagen-preview-meta", children: [_jsxs("span", { children: ["\u9879\u76EE\u7F16\u53F7\uFF1A", projectId] }), _jsxs("span", { children: ["\u5BA2\u6237\uFF1A", projectClient || '-'] }), _jsxs("span", { children: ["\u8BFE\u9898\uFF1A", projectSubject || '-'] }), _jsxs("span", { children: ["\u6D4B\u5E8F\uFF1A", sequencingPlatform || '-', " ", readLength || ''] })] }), outputOptions.include_overview ? _jsxs("section", { children: [_jsx("h3", { children: "\u9879\u76EE\u603B\u89C8" }), renderReportText(reportContent.overview_section, `本报告共纳入 ${(_b = (_a = previewReport === null || previewReport === void 0 ? void 0 : previewReport.summary) === null || _a === void 0 ? void 0 : _a.sample_count) !== null && _b !== void 0 ? _b : samples.length} 个样本，覆盖质控、组装、物种分类、分箱评估、功能分析和图表化汇总。`), _jsxs("div", { className: "metagen-preview-kpis", children: [_jsxs("div", { children: [_jsx("span", { children: "\u6837\u672C\u6570" }), _jsx("strong", { children: (_d = (_c = previewReport === null || previewReport === void 0 ? void 0 : previewReport.summary) === null || _c === void 0 ? void 0 : _c.sample_count) !== null && _d !== void 0 ? _d : samples.length })] }), _jsxs("div", { children: [_jsx("span", { children: "\u5E73\u5747 Q30" }), _jsx("strong", { children: formatPercent((_e = previewReport === null || previewReport === void 0 ? void 0 : previewReport.summary) === null || _e === void 0 ? void 0 : _e.avg_q30_rate) })] }), _jsxs("div", { children: [_jsx("span", { children: "\u5E73\u5747\u5206\u7C7B\u7387" }), _jsx("strong", { children: formatPercent((_f = previewReport === null || previewReport === void 0 ? void 0 : previewReport.summary) === null || _f === void 0 ? void 0 : _f.avg_classified_rate) })] }), _jsxs("div", { children: [_jsx("span", { children: "\u98CE\u9669\u63D0\u793A" }), _jsx("strong", { children: (_h = (_g = previewReport === null || previewReport === void 0 ? void 0 : previewReport.summary) === null || _g === void 0 ? void 0 : _g.alert_count) !== null && _h !== void 0 ? _h : 0 })] })] })] }) : null, _jsxs("section", { children: [_jsx("h3", { children: "\u9879\u76EE\u6D41\u7A0B" }), renderReportText(reportContent.project_flow_section, '测序数据经质量控制后进入组装、物种分类、分箱质量评估和功能注释流程，最终汇总为可追溯报告。')] }), _jsxs("section", { children: [_jsx("h3", { children: "3.1 \u8D28\u63A7\u4E0E\u5BBF\u4E3B\u53BB\u9664" }), renderReportText(reportContent.qc_host_intro, '本节汇总 fastp 质控结果、过滤率、Q20/Q30、GC 含量和宿主去除相关说明。'), reportSamples.length ? (_jsx("div", { className: "metagen-preview-sample-grid", children: reportSamples.slice(0, 6).map(sample => {
                                                var _a, _b, _c, _d, _e;
                                                const qc = (_b = (_a = sample.qc) !== null && _a !== void 0 ? _a : sample.fastp) !== null && _b !== void 0 ? _b : {};
                                                return (_jsxs("article", { className: "metagen-preview-sample-card", children: [_jsx("strong", { children: sample.sample_id }), _jsxs("span", { children: ["Q30\uFF1A", formatPercent((_c = qc.q30_rate) !== null && _c !== void 0 ? _c : sample.q30_rate)] }), _jsxs("span", { children: ["Q20\uFF1A", formatPercent((_d = qc.q20_rate) !== null && _d !== void 0 ? _d : sample.q20_rate)] }), _jsxs("span", { children: ["GC\uFF1A", formatPercent((_e = qc.gc_content) !== null && _e !== void 0 ? _e : sample.gc_content)] })] }, `qc-${sample.sample_id}`));
                                            }) })) : _jsx("p", { className: "metagen-preview-text", children: "\u5B8C\u6210\u89E3\u6790\u540E\uFF0C\u8FD9\u91CC\u4F1A\u663E\u793A\u6BCF\u4E2A\u6837\u672C\u7684\u8D28\u63A7\u6307\u6807\u3002" })] }), _jsxs("section", { children: [_jsx("h3", { children: "3.2 \u7269\u79CD\u6CE8\u91CA" }), renderReportText(reportContent.taxonomy_annotation_intro, '本节汇总 Kraken2 分类率、优势分类单元和样本间物种组成差异。'), reportSamples.length ? (_jsx("div", { className: "metagen-preview-sample-grid", children: reportSamples.slice(0, 6).map(sample => {
                                                var _a, _b, _c, _d, _e, _f;
                                                const taxonomy = (_b = (_a = sample.taxonomy) !== null && _a !== void 0 ? _a : sample.kraken2) !== null && _b !== void 0 ? _b : {};
                                                return (_jsxs("article", { className: "metagen-preview-sample-card", children: [_jsx("strong", { children: sample.sample_id }), _jsxs("span", { children: ["\u5206\u7EC4\uFF1A", (_c = sample.group) !== null && _c !== void 0 ? _c : '-'] }), _jsxs("span", { children: ["\u5206\u7C7B\u7387\uFF1A", formatPercent((_d = taxonomy.classified_rate) !== null && _d !== void 0 ? _d : sample.classified_rate)] }), _jsxs("span", { children: ["\u4F18\u52BF\u7C7B\u7FA4\uFF1A", (_f = (_e = taxonomy.top_taxon) !== null && _e !== void 0 ? _e : taxonomy.dominant_taxon) !== null && _f !== void 0 ? _f : '-'] })] }, `taxonomy-${sample.sample_id}`));
                                            }) })) : _jsx("p", { className: "metagen-preview-text", children: "\u5B8C\u6210\u89E3\u6790\u540E\uFF0C\u8FD9\u91CC\u4F1A\u663E\u793A\u7269\u79CD\u6CE8\u91CA\u6458\u8981\u3002" })] }), outputOptions.include_charts ? _jsxs("section", { children: [_jsx("h3", { children: "3.3 \u7269\u79CD\u53EF\u89C6\u5316" }), renderReportText(reportContent.taxonomy_visual_intro, '本节纳入堆叠柱状图、Venn 图、Krona 风格层级图、Sankey 图、排序图等物种可视化组件。'), renderChartList(taxonomyPreviewCharts.length ? taxonomyPreviewCharts : selectedReportCharts, '当前未选择纳入报告的物种相关图表。')] }) : null, _jsxs("section", { children: [_jsx("h3", { children: "3.4 \u529F\u80FD\u6CE8\u91CA" }), renderReportText(reportContent.function_annotation_intro, '本节汇总 KEGG、eggNOG、CAZy、GO 等功能注释结果和核心功能发现。'), reportSamples.length ? (_jsx("div", { className: "metagen-preview-sample-grid", children: reportSamples.slice(0, 6).map(sample => {
                                                var _a, _b, _c, _d, _e, _f, _g, _h;
                                                const functional = (_b = (_a = sample.function) !== null && _a !== void 0 ? _a : sample.functional) !== null && _b !== void 0 ? _b : {};
                                                return (_jsxs("article", { className: "metagen-preview-sample-card", children: [_jsx("strong", { children: sample.sample_id }), _jsxs("span", { children: ["KEGG\uFF1A", formatNumber((_d = (_c = functional.kegg_count) !== null && _c !== void 0 ? _c : functional.kegg) !== null && _d !== void 0 ? _d : sample.kegg_count)] }), _jsxs("span", { children: ["eggNOG\uFF1A", formatNumber((_f = (_e = functional.eggnog_count) !== null && _e !== void 0 ? _e : functional.eggnog) !== null && _f !== void 0 ? _f : sample.eggnog_count)] }), _jsxs("span", { children: ["CAZy\uFF1A", formatNumber((_h = (_g = functional.cazy_count) !== null && _g !== void 0 ? _g : functional.cazy) !== null && _h !== void 0 ? _h : sample.cazy_count)] })] }, `function-${sample.sample_id}`));
                                            }) })) : _jsx("p", { className: "metagen-preview-text", children: "\u5F55\u5165\u6216\u89E3\u6790\u529F\u80FD\u6CE8\u91CA\u6570\u636E\u540E\uFF0C\u8FD9\u91CC\u4F1A\u5C55\u793A\u529F\u80FD\u6CE8\u91CA\u6458\u8981\u3002" })] }), outputOptions.include_charts ? _jsxs("section", { children: [_jsx("h3", { children: "3.5 \u529F\u80FD\u53EF\u89C6\u5316" }), renderReportText(reportContent.function_visual_intro, '本节纳入功能热图、相关性网络、Circos 图和多图组合 poster 等可视化组件。'), renderChartList(functionPreviewCharts, '当前未选择功能相关图表；如需展示功能图，请在图表配置中选择或新增对应 ChartSpec。')] }) : null, outputOptions.include_comparison && comparisonRows.length ? (_jsxs("section", { children: [_jsx("h3", { children: "\u6837\u672C\u5BF9\u6BD4" }), _jsx("div", { className: "metagen-table-wrap", children: _jsxs("table", { className: "metagen-table", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "\u6837\u672C" }), _jsx("th", { children: "\u5206\u7EC4" }), _jsx("th", { children: "Q30" }), _jsx("th", { children: "\u5206\u7C7B\u7387" }), _jsx("th", { children: "HQ Bin" }), _jsx("th", { children: "N50" })] }) }), _jsx("tbody", { children: comparisonRows.slice(0, 6).map(row => {
                                                            var _a;
                                                            return (_jsxs("tr", { children: [_jsx("td", { children: row.sample_id }), _jsx("td", { children: (_a = row.group) !== null && _a !== void 0 ? _a : '-' }), _jsx("td", { children: formatPercent(row.q30_rate) }), _jsx("td", { children: formatPercent(row.classified_rate) }), _jsx("td", { children: formatNumber(row.high_quality_bins) }), _jsx("td", { children: formatNumber(row.n50) })] }, String(row.sample_id)));
                                                        }) })] }) })] })) : null, outputOptions.include_sample_sections && reportSamples.length ? (_jsxs("section", { children: [_jsx("h3", { children: "\u6837\u672C\u660E\u7EC6" }), _jsx("div", { className: "metagen-preview-sample-grid", children: reportSamples.slice(0, 8).map(sample => {
                                                var _a, _b, _c, _d, _e, _f, _g;
                                                const assembly = (_b = (_a = sample.assembly) !== null && _a !== void 0 ? _a : sample.quast) !== null && _b !== void 0 ? _b : {};
                                                const binning = (_d = (_c = sample.binning) !== null && _c !== void 0 ? _c : sample.checkm) !== null && _d !== void 0 ? _d : {};
                                                return (_jsxs("article", { className: "metagen-preview-sample-card", children: [_jsx("strong", { children: sample.sample_id }), _jsxs("span", { children: ["\u5206\u7EC4\uFF1A", (_e = sample.group) !== null && _e !== void 0 ? _e : '-'] }), _jsxs("span", { children: ["N50\uFF1A", formatNumber((_f = assembly.n50) !== null && _f !== void 0 ? _f : sample.n50)] }), _jsxs("span", { children: ["HQ Bin\uFF1A", formatNumber((_g = binning.high_quality_bins) !== null && _g !== void 0 ? _g : sample.high_quality_bins)] })] }, `detail-${sample.sample_id}`));
                                            }) })] })) : null, _jsxs("section", { children: [_jsx("h3", { children: "\u8F6F\u4EF6\u4E0E\u6570\u636E\u5E93\u7248\u672C" }), renderReportText(reportContent.software_versions_section, '本节记录分析软件、参数、数据库版本和可追溯信息。'), _jsxs("div", { className: "metagen-preview-version-grid", children: [analysisRuns.length ? analysisRuns.slice(0, 8).map((run, index) => {
                                                    var _a, _b, _c, _d, _e;
                                                    return (_jsxs("div", { children: [_jsx("strong", { children: (_b = (_a = run.tool) !== null && _a !== void 0 ? _a : run.name) !== null && _b !== void 0 ? _b : 'analysis' }), _jsx("span", { children: (_d = (_c = run.version) !== null && _c !== void 0 ? _c : run.command) !== null && _d !== void 0 ? _d : '-' })] }, `${(_e = run.tool) !== null && _e !== void 0 ? _e : 'tool'}-${index}`));
                                                }) : null, databaseVersionRows.map(([name, value]) => (_jsxs("div", { children: [_jsx("strong", { children: name }), _jsx("span", { children: String(value) })] }, name))), !analysisRuns.length && !databaseVersionRows.length ? _jsx("p", { className: "metagen-preview-text", children: "\u586B\u5199\u6570\u636E\u5E93\u7248\u672C\u6216\u5B8C\u6210\u89E3\u6790\u540E\uFF0C\u8FD9\u91CC\u4F1A\u663E\u793A\u53EF\u8FFD\u6EAF\u7248\u672C\u4FE1\u606F\u3002" }) : null] })] }), outputOptions.include_alerts && alertItems.length ? (_jsxs("section", { children: [_jsx("h3", { children: "\u98CE\u9669\u63D0\u793A\u4E0E\u5EFA\u8BAE" }), _jsx("div", { className: "metagen-preview-alerts", children: alertItems.slice(0, 8).map(({ sample, alert, index }) => {
                                                var _a, _b, _c;
                                                return (_jsxs("div", { children: [_jsxs("strong", { children: [sample.sample_id, " \u00B7 ", alert.code] }), _jsx("p", { children: (_b = (_a = alert.problem) !== null && _a !== void 0 ? _a : alert.message) !== null && _b !== void 0 ? _b : '-' }), _jsx("small", { children: (_c = alert.recommendation) !== null && _c !== void 0 ? _c : '-' })] }, `${sample.sample_id}-${alert.code}-${index}`));
                                            }) })] })) : null] })] })] }));
    };
    const renderExportStage = () => {
        var _a;
        return (_jsxs("div", { className: "metagen-stage-grid", children: [_jsxs("section", { className: "metagen-panel metagen-span-2", children: [_jsxs("div", { className: "metagen-panel-head", children: [_jsxs("div", { children: [_jsx("p", { children: "\u5BFC\u51FA" }), _jsx("h2", { children: "\u5BFC\u51FA\u62A5\u544A" })] }), _jsx("button", { className: "metagen-button metagen-button--primary", onClick: exportReport, children: "\u5BFC\u51FA\u62A5\u544A" })] }), _jsxs("div", { className: "metagen-form-grid", children: [_jsxs("label", { children: [_jsx("span", { children: "\u5BFC\u51FA\u683C\u5F0F" }), _jsxs("select", { value: exportFormat, onChange: event => setExportFormat(event.target.value), children: [_jsx("option", { value: "md", children: "Markdown\uFF08.md\uFF09" }), _jsx("option", { value: "html", children: "HTML\uFF08\u7F51\u9875\uFF09" }), _jsx("option", { value: "pdf", children: "PDF\uFF08\u6587\u6863\uFF09" })] })] }), _jsxs("label", { children: [_jsx("span", { children: "\u4E3B\u56FE\u7C7B\u578B" }), _jsx("select", { value: chartType, onChange: event => setChartType(event.target.value), children: Object.keys(CHART_TYPE_LABELS).map(type => _jsx("option", { value: type, children: CHART_TYPE_LABELS[type] }, type)) })] }), _jsxs("label", { children: [_jsx("span", { children: "\u62A5\u544A\u8303\u56F4" }), _jsx("select", { value: reportScope, onChange: event => setReportScope(event.target.value), children: Object.keys(REPORT_SCOPE_LABELS).map(scope => _jsx("option", { value: scope, children: REPORT_SCOPE_LABELS[scope] }, scope)) })] }), _jsxs("label", { children: [_jsx("span", { children: "\u62A5\u544A\u6837\u5F0F" }), _jsx("select", { value: reportStyle, onChange: event => setReportStyle(event.target.value), children: Object.keys(REPORT_STYLE_LABELS).map(style => _jsx("option", { value: style, children: REPORT_STYLE_LABELS[style] }, style)) })] })] })] }), _jsxs("section", { className: "metagen-panel", children: [_jsxs("div", { className: "metagen-panel-head", children: [_jsxs("div", { children: [_jsx("p", { children: "PDF" }), _jsx("h2", { children: "PDF \u5F15\u64CE" })] }), _jsx("button", { className: "metagen-button", onClick: checkPdfEngine, children: "\u68C0\u67E5" })] }), _jsx("pre", { className: "metagen-code metagen-code--small", children: JSON.stringify(engineStatus !== null && engineStatus !== void 0 ? engineStatus : {}, null, 2) })] }), _jsxs("section", { className: "metagen-panel metagen-span-3", children: [_jsx("div", { className: "metagen-panel-head", children: _jsxs("div", { children: [_jsx("p", { children: "\u7ED3\u679C" }), _jsx("h2", { children: "\u6700\u8FD1\u5BFC\u51FA" })] }) }), _jsx("div", { className: "metagen-export-result", children: lastExportPath || ((_a = exports[exports.length - 1]) === null || _a === void 0 ? void 0 : _a.path) || '导出后这里会显示文件路径。' })] })] }));
    };
    const renderHistoryStage = () => {
        var _a;
        const summaryChanges = (_a = exportComparison === null || exportComparison === void 0 ? void 0 : exportComparison.summary_changes) !== null && _a !== void 0 ? _a : {};
        return (_jsxs("div", { className: "metagen-stage-grid", children: [_jsxs("section", { className: "metagen-panel metagen-span-2", children: [_jsx("div", { className: "metagen-panel-head", children: _jsxs("div", { children: [_jsx("p", { children: "\u7248\u672C" }), _jsx("h2", { children: "\u5BFC\u51FA\u7248\u672C" })] }) }), _jsx("div", { className: "metagen-list", children: exports.length ? exports.map(item => (_jsxs("div", { className: "metagen-list-tile", children: [_jsxs("strong", { children: [item.id, " \u00B7 ", item.format.toUpperCase()] }), _jsx("span", { children: item.exported_at }), _jsx("small", { children: item.path })] }, item.id))) : _jsx("div", { className: "metagen-empty", children: "\u5F53\u524D\u9879\u76EE\u6682\u65E0\u5BFC\u51FA\u5386\u53F2\u3002" }) })] }), _jsxs("section", { className: "metagen-panel", children: [_jsx("div", { className: "metagen-panel-head", children: _jsxs("div", { children: [_jsx("p", { children: "\u6BD4\u8F83" }), _jsx("h2", { children: "\u7248\u672C\u6BD4\u8F83" })] }) }), _jsxs("label", { className: "metagen-field-only", children: [_jsx("span", { children: "\u57FA\u51C6\u7248\u672C" }), _jsxs("select", { value: compareBase, onChange: event => setCompareBase(event.target.value), children: [_jsx("option", { value: "", children: "\u9009\u62E9\u7248\u672C" }), exports.map(item => _jsx("option", { value: item.id, children: item.id }, item.id))] })] }), _jsxs("label", { className: "metagen-field-only", children: [_jsx("span", { children: "\u76EE\u6807\u7248\u672C" }), _jsxs("select", { value: compareTarget, onChange: event => setCompareTarget(event.target.value), children: [_jsx("option", { value: "", children: "\u9009\u62E9\u7248\u672C" }), exports.map(item => _jsx("option", { value: item.id, children: item.id }, item.id))] })] }), _jsx("button", { className: "metagen-button metagen-button--primary metagen-full", onClick: compareExports, children: "\u6BD4\u8F83\u7248\u672C" })] }), _jsxs("section", { className: "metagen-panel metagen-span-3", children: [_jsx("div", { className: "metagen-panel-head", children: _jsxs("div", { children: [_jsx("p", { children: "\u5DEE\u5F02" }), _jsx("h2", { children: "\u7248\u672C\u5DEE\u5F02" })] }) }), _jsx("div", { className: "metagen-table-wrap", children: _jsxs("table", { className: "metagen-table", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "\u6307\u6807" }), _jsx("th", { children: "\u57FA\u51C6" }), _jsx("th", { children: "\u76EE\u6807" }), _jsx("th", { children: "\u53D8\u5316" })] }) }), _jsx("tbody", { children: Object.keys(summaryChanges).length ? Object.entries(summaryChanges).map(([key, value]) => {
                                            const change = value;
                                            return _jsxs("tr", { children: [_jsx("td", { children: key }), _jsx("td", { children: formatNumber(change.base) }), _jsx("td", { children: formatNumber(change.target) }), _jsx("td", { children: formatNumber(change.delta) })] }, key);
                                        }) : _jsx("tr", { children: _jsx("td", { colSpan: 4, children: "\u9009\u62E9\u4E24\u4E2A\u7248\u672C\u540E\u663E\u793A\u6458\u8981\u6307\u6807\u5DEE\u5F02\u3002" }) }) })] }) })] })] }));
    };
    const renderStage = () => {
        if (activeStage === 'project')
            return renderProjectStage();
        if (activeStage === 'import')
            return renderImportStage();
        if (activeStage === 'parse')
            return renderParseStage();
        if (activeStage === 'rules')
            return renderRulesStage();
        if (activeStage === 'charts')
            return renderChartsStage();
        if (activeStage === 'editor')
            return renderEditorStage();
        if (activeStage === 'export')
            return renderExportStage();
        return renderHistoryStage();
    };
    return (_jsxs("div", { className: "metagen-flow-shell", children: [_jsxs("aside", { className: "metagen-flow-sidebar", children: [_jsxs("div", { className: "metagen-brand", children: [_jsx("span", { children: "MR" }), _jsxs("div", { children: [_jsx("strong", { children: "\u5B8F\u57FA\u56E0\u7EC4\u62A5\u544A" }), _jsx("small", { children: "\u9879\u76EE\u5DE5\u4F5C\u6D41" })] })] }), _jsx("nav", { className: "metagen-step-nav", children: STAGES.map(stage => (_jsxs("button", { className: `${activeStage === stage.id ? 'is-active' : ''} ${stageState[stage.id] ? 'is-done' : ''}`, onClick: () => setActiveStage(stage.id), children: [_jsx("span", { children: stage.number }), _jsx("strong", { children: stage.title }), _jsx("small", { children: stage.brief })] }, stage.id))) })] }), _jsxs("main", { className: "metagen-flow-main", children: [_jsxs("header", { className: "metagen-topbar", children: [_jsxs("div", { children: [_jsx("p", { children: "\u5B8F\u57FA\u56E0\u7EC4\u9879\u76EE\u62A5\u544A\u5DE5\u4F5C\u53F0 vNext" }), _jsx("h1", { children: (_p = STAGES.find(stage => stage.id === activeStage)) === null || _p === void 0 ? void 0 : _p.title })] }), _jsxs("div", { className: "metagen-topbar-controls", children: [_jsxs("label", { children: [_jsx("span", { children: "\u540E\u7AEF\u5730\u5740" }), _jsx("input", { value: backendUrl, onChange: event => setBackendUrl(event.target.value) })] }), _jsxs("label", { children: [_jsx("span", { children: "\u5F53\u524D\u9879\u76EE" }), _jsx("input", { value: projectId, onChange: event => setProjectId(event.target.value) })] }), _jsx("button", { className: "metagen-button", onClick: checkPdfEngine, children: "\u68C0\u67E5 PDF" })] })] }), _jsxs("section", { className: "metagen-status-row", children: [_jsxs("div", { children: [_jsx("span", { children: "\u89E3\u6790" }), _jsx("strong", { children: parsedReport ? '完成' : '待执行' })] }), _jsxs("div", { children: [_jsx("span", { children: "\u89C4\u5219" }), _jsx("strong", { children: evaluatedReport ? '完成' : '待执行' })] }), _jsxs("div", { children: [_jsx("span", { children: "\u683C\u5F0F" }), _jsx("strong", { children: exportFormat.toUpperCase() })] }), _jsxs("div", { children: [_jsx("span", { children: "\u8303\u56F4" }), _jsx("strong", { children: REPORT_SCOPE_LABELS[reportScope] })] }), _jsxs("div", { children: [_jsx("span", { children: "\u72B6\u6001" }), _jsx("strong", { children: busy || '空闲' })] })] }), renderStage()] })] }));
}
