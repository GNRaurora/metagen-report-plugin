import React, { useMemo, useState } from 'react';
import { apiGet, apiPost } from '../api';

type Json = Record<string, any>;

function pretty(x: unknown): string {
  try {
    return JSON.stringify(x, null, 2);
  } catch {
    return String(x);
  }
}

export function DashboardPanel() {
  const [backendBase, setBackendBase] = useState('http://127.0.0.1:8787');
  const [projectId, setProjectId] = useState('proj_001');
  const [sampleId, setSampleId] = useState('S1');
  const [format, setFormat] = useState<'md' | 'html' | 'pdf'>('md');

  const [fastpText, setFastpText] = useState('{\n  "summary": {\n    "before_filtering": { "total_reads": 12000000 },\n    "after_filtering": { "total_reads": 11000000, "q20_rate": 0.982, "q30_rate": 0.89, "gc_content": 0.47 }\n  }\n}');
  const [metabatText, setMetabatText] = useState('bin_id\tcompleteness\tcontamination\nbin.1\t92\t3\nbin.2\t75\t8');
  const [krakenText, setKrakenText] = useState('14.50\t1000\t1000\tG\t1234\tBacteroides\n10.20\t700\t700\tG\t5678\tPrevotella\n62.30\t4300\t4300\tU\t0\tunclassified');

  const [parsed, setParsed] = useState<Json | null>(null);
  const [evaluated, setEvaluated] = useState<Json | null>(null);
  const [engineInfo, setEngineInfo] = useState<Json | null>(null);
  const [log, setLog] = useState('Ready.');

  const parseBody = useMemo(() => {
    let fastp: Json = {};
    try {
      fastp = JSON.parse(fastpText);
    } catch {
      fastp = {};
    }
    return {
      project_id: projectId,
      sample_id: sampleId,
      fastp,
      metabat2_tsv: metabatText,
      kraken2_report: krakenText
    };
  }, [projectId, sampleId, fastpText, metabatText, krakenText]);

  const onCheckEngines = async () => {
    try {
      const data = await apiGet<Json>(`${backendBase}/report/engines`);
      setEngineInfo(data);
      setLog('Fetched engine status.');
    } catch (e) {
      setLog(`Engine check failed: ${String(e)}`);
    }
  };

  const onParse = async () => {
    try {
      const data = await apiPost<Json>(`${backendBase}/parse`, parseBody);
      setParsed(data);
      setLog('Parse done.');
    } catch (e) {
      setLog(`Parse failed: ${String(e)}`);
    }
  };

  const onEvaluate = async () => {
    if (!parsed) {
      setLog('Please parse first.');
      return;
    }
    try {
      const data = await apiPost<Json>(`${backendBase}/rules/evaluate`, { report: parsed });
      setEvaluated(data);
      setLog('Rule evaluation done.');
    } catch (e) {
      setLog(`Evaluation failed: ${String(e)}`);
    }
  };

  const onExport = async () => {
    const report = evaluated ?? parsed;
    if (!report) {
      setLog('Please parse/evaluate before export.');
      return;
    }
    try {
      const data = await apiPost<Json>(`${backendBase}/report/export`, { report, fmt: format });
      setLog(`Export done: ${data.path}`);
    } catch (e) {
      setLog(`Export failed: ${String(e)}`);
    }
  };

  return (
    <div className="metagen-report-root">
      <div className="metagen-toolbar">
        <input value={backendBase} onChange={e => setBackendBase(e.target.value)} placeholder="Backend base URL" />
        <input value={projectId} onChange={e => setProjectId(e.target.value)} placeholder="Project ID" />
        <input value={sampleId} onChange={e => setSampleId(e.target.value)} placeholder="Sample ID" />
        <select value={format} onChange={e => setFormat(e.target.value as 'md' | 'html' | 'pdf')}>
          <option value="md">md</option>
          <option value="html">html</option>
          <option value="pdf">pdf</option>
        </select>
        <button onClick={onCheckEngines}>Check PDF Engines</button>
        <button onClick={onParse}>Parse</button>
        <button onClick={onEvaluate}>Rules Evaluate</button>
        <button onClick={onExport}>Export</button>
      </div>

      <div className="metagen-grid">
        <div className="metagen-card">
          <h3>fastp JSON</h3>
          <textarea rows={12} value={fastpText} onChange={e => setFastpText(e.target.value)} />
        </div>

        <div className="metagen-card">
          <h3>MetaBAT2 TSV</h3>
          <textarea rows={12} value={metabatText} onChange={e => setMetabatText(e.target.value)} />
        </div>

        <div className="metagen-card">
          <h3>Kraken2 Report</h3>
          <textarea rows={12} value={krakenText} onChange={e => setKrakenText(e.target.value)} />
        </div>

        <div className="metagen-card">
          <h3>Engine Status</h3>
          <div className="metagen-output">{pretty(engineInfo)}</div>
        </div>
      </div>

      <div className="metagen-card metagen-output">
        <strong>Log:</strong> {log}
      </div>
      <div className="metagen-card metagen-output">
        <strong>Parsed / Evaluated Preview:</strong>
        {pretty(evaluated ?? parsed)}
      </div>
    </div>
  );
}
