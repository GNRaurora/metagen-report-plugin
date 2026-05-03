import shutil
import unittest
from io import BytesIO
from pathlib import Path

from fastapi.testclient import TestClient
from starlette.datastructures import UploadFile as StarletteUploadFile

from apps.backend.main import app
from apps.backend.api.routes_parse import ParseRequest, SampleInput, _is_upload_file, parse_payload
from apps.backend.api.routes_rules import RulesRequest, evaluate
from apps.backend.core.parser_kraken2 import parse_kraken2_report
from apps.backend.core.report_builder import build_chart_specs, build_html, build_markdown, export_chart


ROOT = Path(__file__).resolve().parents[1]
TEMPLATE = ROOT / "apps" / "backend" / "templates" / "report_template.md.j2"
PROJECTS_DIR = ROOT / "output" / "projects"


class BackendRegressionTests(unittest.TestCase):
    def test_upload_file_detection_accepts_starlette_uploads(self) -> None:
        upload = StarletteUploadFile(filename="S1_fastp.json", file=BytesIO(b"{}"))

        self.assertTrue(_is_upload_file(upload))

    def test_empty_parse_payload_does_not_create_fake_alerts(self) -> None:
        parsed = parse_payload(ParseRequest())
        evaluated = evaluate(RulesRequest(report=parsed))
        sample = evaluated["samples"][0]

        self.assertIsNone(sample["qc"]["q30_rate"])
        self.assertIsNone(sample["assembly"]["n50"])
        self.assertIsNone(sample["taxonomy"]["classified_rate"])
        self.assertEqual(sample["alerts"], [])
        self.assertEqual(evaluated["summary"]["alert_count"], 0)

    def test_rules_evaluation_adds_structured_interpretation(self) -> None:
        parsed = parse_payload(
            ParseRequest(
                fastp={
                    "summary": {
                        "after_filtering": {
                            "q30_rate": 0.82,
                            "gc_content": 0.72,
                        }
                    }
                },
                kraken2_report="20.00\t20\t20\tU\t0\tunclassified",
                quast_report="N50\t8000\nTotal length\t100000",
                checkm_tsv="Bin Id\tCompleteness\tContamination\nbin.1\t80\t7",
            )
        )

        evaluated = evaluate(RulesRequest(report=parsed))
        sample = evaluated["samples"][0]

        self.assertGreaterEqual(evaluated["summary"]["alert_count"], 5)
        self.assertIn("interpretation", evaluated)
        self.assertIn("quality_judgement", sample)
        self.assertTrue(evaluated["interpretation"]["recommendations"])
        for alert in sample["alerts"]:
            self.assertIn("problem", alert)
            self.assertIn("evidence", alert)
            self.assertIn("impact", alert)
            self.assertIn("recommendation", alert)
            self.assertNotIn("Taxonomic classification rate is low", alert["problem"])
            self.assertTrue(alert["recommendation"].startswith("建议"))

    def test_parse_payload_exports_unified_report_schema_fields(self) -> None:
        parsed = parse_payload(
            ParseRequest(
                project_id="proj_deep",
                project_name="Deep model project",
                client="Client A",
                subject="Gut microbiome",
                sequencing={
                    "platform": "NovaSeq 6000",
                    "read_length": "PE150",
                    "database_versions": {"kraken2": "2026.01"},
                },
                samples=[
                    SampleInput(
                        sample_id="S1",
                        sample_name="Control 1",
                        group="control",
                        batch="B1",
                        source="feces",
                        raw_files=[{"path": "S1_R1.fastq.gz", "file_type": "fastq"}],
                    ),
                    SampleInput(sample_id="S2", group="treated", batch="B2", timepoint="D7"),
                ],
            )
        )

        self.assertEqual(parsed["schema_version"], "2.0")
        self.assertEqual(parsed["project"]["project_name"], "Deep model project")
        self.assertEqual(parsed["project"]["client"], "Client A")
        self.assertEqual(parsed["project"]["sequencing"]["platform"], "NovaSeq 6000")
        self.assertEqual(parsed["samples"][0]["sample_name"], "Control 1")
        self.assertEqual(parsed["samples"][0]["raw_files"][0]["path"], "S1_R1.fastq.gz")
        self.assertIn("function", parsed["samples"][0])
        self.assertEqual(parsed["project"]["experimental_design"]["batches"], ["B1", "B2"])
        self.assertEqual(len(parsed["project"]["experimental_design"]["groups"]), 2)
        self.assertEqual(parsed["comparison"]["rows"][0]["group"], "control")
        self.assertEqual(parsed["analysis_runs"][0]["run_id"], "S1-parse")

    def test_report_json_schema_endpoint_exposes_contract(self) -> None:
        client = TestClient(app)
        response = client.get("/schema/report")

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["schema_version"], "2.0")
        self.assertEqual(payload["schema"]["title"], "ProjectReport")
        self.assertIn("Project", payload["schema"].get("$defs", {}))
        self.assertIn("Evidence", payload["schema"].get("$defs", {}))

    def test_rules_evaluation_adds_traceable_evidence(self) -> None:
        parsed = parse_payload(
            ParseRequest(
                samples=[
                    SampleInput(
                        sample_id="S1",
                        fastp={
                            "summary": {
                                "after_filtering": {
                                    "q30_rate": 0.81,
                                    "gc_content": 0.47,
                                }
                            }
                        },
                    )
                ]
            )
        )
        evaluated = evaluate(RulesRequest(report=parsed))

        self.assertGreaterEqual(len(evaluated["evidence"]), 1)
        self.assertEqual(evaluated["samples"][0]["alerts"][0]["evidence_id"], evaluated["evidence"][0]["evidence_id"])
        self.assertEqual(evaluated["evidence"][0]["sample_id"], "S1")
        self.assertEqual(evaluated["evidence"][0]["rule_code"], "QC_Q30_LOW")

    def test_kraken2_classified_rate_uses_unclassified_row(self) -> None:
        report_text = "\n".join(
            [
                "100.00\t100\t0\tR\t1\troot",
                "80.00\t80\t0\tD\t2\tBacteria",
                "50.00\t50\t50\tG\t3\tBacteroides",
                "20.00\t20\t20\tU\t0\tunclassified",
            ]
        )

        parsed = parse_kraken2_report(report_text)

        self.assertEqual(parsed["classified_rate"], 0.8)
        self.assertEqual(parsed["top_taxa"][0]["name"], "Bacteria")

    def test_kraken2_classified_rate_falls_back_without_unclassified_row(self) -> None:
        report_text = "\n".join(
            [
                "72.50\t725\t0\tR\t1\troot",
                "50.00\t500\t500\tG\t3\tBacteroides",
                "22.50\t225\t225\tG\t4\tPrevotella",
            ]
        )

        parsed = parse_kraken2_report(report_text)

        self.assertEqual(parsed["classified_rate"], 0.725)
        self.assertEqual(parsed["top_taxa"][0]["name"], "Bacteroides")

    def test_fastp_parser_tolerates_human_formatted_numbers(self) -> None:
        parsed = parse_payload(
            ParseRequest(
                fastp={
                    "summary": {
                        "before_filtering": {"total_reads": "12,000,000 reads"},
                        "after_filtering": {
                            "total_reads": "11,000,000",
                            "q20_rate": "98.2%",
                            "q30_rate": "91",
                            "gc_content": "47%",
                        },
                    },
                    "duplication": {"rate": "12%"},
                    "adapter_cutting": {"adapter_trimmed_reads": "1,200"},
                }
            )
        )
        qc = parsed["samples"][0]["qc"]

        self.assertEqual(qc["raw_reads"], 12000000)
        self.assertEqual(qc["clean_reads"], 11000000)
        self.assertAlmostEqual(qc["q20_rate"], 0.982)
        self.assertAlmostEqual(qc["q30_rate"], 0.91)
        self.assertAlmostEqual(qc["gc_content"], 0.47)
        self.assertAlmostEqual(qc["duplication_rate"], 0.12)
        self.assertEqual(qc["adapter_trimmed_reads"], 1200)

    def test_parse_payload_builds_project_comparison_for_multiple_samples(self) -> None:
        parsed = parse_payload(
            ParseRequest(
                project_id="proj_multi",
                samples=[
                    SampleInput(
                        sample_id="S1",
                        fastp={
                            "summary": {
                                "before_filtering": {"total_reads": 12000000},
                                "after_filtering": {
                                    "total_reads": 11000000,
                                    "q20_rate": 0.982,
                                    "q30_rate": 0.91,
                                    "gc_content": 0.47,
                                },
                            }
                        },
                        kraken2_report="\n".join(
                            [
                                "12.50\t1000\t1000\tG\t1234\tBacteroides",
                                "15.00\t1200\t1200\tG\t5678\tPrevotella",
                                "40.00\t4300\t4300\tU\t0\tunclassified",
                            ]
                        ),
                        quast_report="\n".join(
                            [
                                "# contigs\tTotal length\tN50\tLargest contig",
                                "120\t2500000\t50000\t180000",
                            ]
                        ),
                        checkm_tsv="\n".join(
                            [
                                "Bin Id\tCompleteness\tContamination",
                                "bin.1\t92\t3",
                                "bin.2\t75\t8",
                            ]
                        ),
                    ),
                    SampleInput(
                        sample_id="S2",
                        fastp={
                            "summary": {
                                "before_filtering": {"total_reads": 10000000},
                                "after_filtering": {
                                    "total_reads": 9300000,
                                    "q20_rate": 0.95,
                                    "q30_rate": 0.86,
                                    "gc_content": 0.44,
                                },
                            }
                        },
                        kraken2_report="\n".join(
                            [
                                "10.00\t900\t900\tG\t2234\tFaecalibacterium",
                                "25.00\t2100\t2100\tU\t0\tunclassified",
                            ]
                        ),
                        quast_report="N50\t42000\nTotal length\t2100000\n# contigs\t160",
                        checkm_tsv="\n".join(
                            [
                                "Bin Id\tCompleteness\tContamination",
                                "bin.1\t89\t4",
                                "bin.2\t62\t7",
                            ]
                        ),
                    ),
                ],
            )
        )

        self.assertEqual(parsed["summary"]["sample_count"], 2)
        self.assertAlmostEqual(parsed["summary"]["avg_q30_rate"], 0.885)
        self.assertAlmostEqual(parsed["summary"]["avg_classified_rate"], 0.675)
        self.assertEqual(parsed["summary"]["best_q30_sample_id"], "S1")
        self.assertEqual(parsed["samples"][0]["assembly"]["n50"], 50000)
        self.assertEqual(parsed["samples"][0]["binning"]["high_quality_bins"], 1)
        self.assertAlmostEqual(parsed["samples"][0]["binning"]["average_completeness"], 83.5)
        self.assertEqual(len(parsed["comparison"]["rows"]), 2)

    def test_parse_payload_preserves_extended_chart_payloads(self) -> None:
        parsed = parse_payload(
            ParseRequest(
                ordination={
                    "method": "RDA",
                    "axes": [
                        {"label": "RDA1", "explained": 59.44},
                        {"label": "RDA2", "explained": 15.5},
                    ],
                    "samples": [
                        {"sample_id": "C1", "group": "C", "x": -4.8, "y": 1.2},
                        {"sample_id": "T1", "group": "T1", "x": 4.1, "y": -1.4},
                    ],
                },
                custom_charts=[
                    {
                        "id": "venn-demo",
                        "type": "venn3",
                        "title": "Shared taxa",
                        "data": {
                            "groups": [
                                {"label": "C", "count": 167, "color": "#4fd1c5"},
                                {"label": "T1", "count": 190, "color": "#64d85c"},
                                {"label": "T2", "count": 273, "color": "#ec4899"},
                            ],
                            "intersections": {"ab": 58, "ac": 65, "bc": 1126, "abc": 2795},
                        },
                    }
                ],
            )
        )

        self.assertEqual(parsed["ordination"]["method"], "RDA")
        self.assertEqual(parsed["ordination"]["samples"][0]["sample_id"], "C1")
        self.assertEqual(parsed["custom_charts"][0]["id"], "venn-demo")

    def test_markdown_report_renders_missing_metrics_in_chinese(self) -> None:
        parsed = parse_payload(ParseRequest())
        markdown = build_markdown(parsed, str(TEMPLATE))

        self.assertIn("未提供", markdown)
        self.assertIn("综合项目报告", markdown)
        self.assertIn("图表类型：柱状图", markdown)

    def test_markdown_report_includes_project_level_charts(self) -> None:
        parsed = parse_payload(
            ParseRequest(
                samples=[
                    SampleInput(
                        sample_id="S1",
                        fastp={
                            "summary": {
                                "before_filtering": {"total_reads": 12000000},
                                "after_filtering": {
                                    "total_reads": 11000000,
                                    "q20_rate": 0.982,
                                    "q30_rate": 0.89,
                                    "gc_content": 0.47,
                                },
                            }
                        },
                        kraken2_report="\n".join(
                            [
                                "14.50\t1000\t1000\tG\t1234\tBacteroides",
                                "62.30\t4300\t4300\tU\t0\tunclassified",
                            ]
                        ),
                        checkm_tsv="Bin Id\tCompleteness\tContamination\nbin.1\t92\t3",
                    ),
                    SampleInput(
                        sample_id="S2",
                        fastp={
                            "summary": {
                                "before_filtering": {"total_reads": 9000000},
                                "after_filtering": {
                                    "total_reads": 8600000,
                                    "q20_rate": 0.972,
                                    "q30_rate": 0.83,
                                    "gc_content": 0.43,
                                },
                            }
                        },
                        kraken2_report="\n".join(
                            [
                                "11.10\t800\t800\tG\t5678\tPrevotella",
                                "48.00\t3900\t3900\tU\t0\tunclassified",
                            ]
                        ),
                        checkm_tsv="Bin Id\tCompleteness\tContamination\nbin.1\t78\t4",
                    ),
                ]
            )
        )
        markdown = build_markdown(parsed, str(TEMPLATE), chart_type="radar")

        self.assertIn("## 三 结果文件夹解读", markdown)
        self.assertIn("### 3.1 序列质控和去宿主", markdown)
        self.assertIn("### 3.3 物种可视化", markdown)
        self.assertIn("图表类型：雷达图", markdown)
        self.assertIn("report-chart--radar", markdown)
        self.assertIn("<svg", markdown)

    def test_markdown_report_can_generate_all_primary_chart_types(self) -> None:
        parsed = parse_payload(
            ParseRequest(
                samples=[
                    SampleInput(
                        sample_id="S1",
                        fastp={
                            "summary": {
                                "before_filtering": {"total_reads": 12000000},
                                "after_filtering": {
                                    "total_reads": 11000000,
                                    "q20_rate": 0.982,
                                    "q30_rate": 0.89,
                                    "gc_content": 0.47,
                                },
                            }
                        },
                        kraken2_report="14.50\t1000\t1000\tG\t1234\tBacteroides\n62.30\t4300\t4300\tU\t0\tunclassified",
                        checkm_tsv="Bin Id\tCompleteness\tContamination\nbin.1\t92\t3",
                    ),
                    SampleInput(
                        sample_id="S2",
                        fastp={
                            "summary": {
                                "before_filtering": {"total_reads": 9000000},
                                "after_filtering": {
                                    "total_reads": 8600000,
                                    "q20_rate": 0.972,
                                    "q30_rate": 0.83,
                                    "gc_content": 0.43,
                                },
                            }
                        },
                        kraken2_report="11.10\t800\t800\tG\t5678\tPrevotella\n48.00\t3900\t3900\tU\t0\tunclassified",
                        checkm_tsv="Bin Id\tCompleteness\tContamination\nbin.1\t78\t4",
                    ),
                ],
                ordination={
                    "method": "RDA",
                    "axes": [
                        {"label": "RDA1", "explained": 59.44},
                        {"label": "RDA2", "explained": 15.5},
                    ],
                    "samples": [
                        {"sample_id": "S1", "group": "A", "x": -4.8, "y": 1.2},
                        {"sample_id": "S2", "group": "B", "x": 4.1, "y": -1.4},
                    ],
                },
            )
        )

        markdown = build_markdown(
            parsed,
            str(TEMPLATE),
            chart_type="bar",
            report_options={"built_in_chart_types": ["bar", "line", "radar", "cca_rda"]},
        )

        self.assertIn("report-chart--bar", markdown)
        self.assertIn("report-chart--line", markdown)
        self.assertIn("report-chart--radar", markdown)
        self.assertIn("report-chart--cca-rda", markdown)

    def test_markdown_report_supports_cca_rda_and_custom_charts(self) -> None:
        parsed = parse_payload(
            ParseRequest(
                ordination={
                    "method": "RDA",
                    "permutation_p": 0.005,
                    "axes": [
                        {"label": "RDA1", "explained": 59.44},
                        {"label": "RDA2", "explained": 15.5},
                    ],
                    "samples": [
                        {"sample_id": "C1", "group": "C", "x": -4.8, "y": 1.2},
                        {"sample_id": "T1", "group": "T1", "x": 4.1, "y": -1.4},
                        {"sample_id": "T2", "group": "T2", "x": 4.2, "y": -10.4},
                    ],
                    "env_factors": [
                        {"label": "EnvFac1", "x": 7.0, "y": -2.8},
                        {"label": "EnvFac4", "x": -3.4, "y": 7.2},
                    ],
                },
                custom_charts=[
                    {
                        "id": "shared-venn",
                        "type": "venn3",
                        "title": "共现物种韦恩图",
                        "data": {
                            "groups": [
                                {"label": "C", "count": 167, "color": "#4fd1c5"},
                                {"label": "T1", "count": 190, "color": "#64d85c"},
                                {"label": "T2", "count": 273, "color": "#ec4899"},
                            ],
                            "intersections": {"ab": 58, "ac": 65, "bc": 1126, "abc": 2795},
                        },
                    }
                ],
            )
        )

        markdown = build_markdown(parsed, str(TEMPLATE), chart_type="cca_rda")

        self.assertIn("CCA/RDA", markdown)
        self.assertIn("report-chart--cca-rda", markdown)
        self.assertIn("Permutation test", markdown)
        self.assertIn("EnvFac1", markdown)
        self.assertIn("RDA1: 59.44%", markdown)
        self.assertIn("shared-venn", markdown)
        self.assertIn("图表说明：", markdown)

    def test_markdown_report_respects_export_options(self) -> None:
        parsed = parse_payload(
            ParseRequest(
                ordination={
                    "method": "RDA",
                    "axes": [
                        {"label": "RDA1", "explained": 59.44},
                        {"label": "RDA2", "explained": 15.5},
                    ],
                    "samples": [
                        {"sample_id": "C1", "group": "C", "x": -4.8, "y": 1.2},
                        {"sample_id": "T1", "group": "T1", "x": 4.1, "y": -1.4},
                    ],
                },
                custom_charts=[
                    {
                        "id": "shared-venn",
                        "type": "venn3",
                        "title": "Shared taxa",
                        "data": {
                            "groups": [
                                {"label": "C", "count": 167, "color": "#4fd1c5"},
                                {"label": "T1", "count": 190, "color": "#64d85c"},
                                {"label": "T2", "count": 273, "color": "#ec4899"},
                            ],
                            "intersections": {"ab": 58, "ac": 65, "bc": 1126, "abc": 2795},
                        },
                    }
                ],
            )
        )

        markdown = build_markdown(
            parsed,
            str(TEMPLATE),
            chart_type="cca_rda",
            report_style="presentation",
            report_options={
                "include_charts": True,
                "include_overview": False,
                "include_comparison": False,
                "include_sample_sections": False,
                "selected_chart_ids": ["shared-venn"],
            },
        )

        self.assertIn("生成样式：汇报摘要", markdown)
        self.assertIn("### 3.3 物种可视化", markdown)
        self.assertIn("shared-venn", markdown)
        self.assertNotIn("report-chart--cca-rda", markdown)
        self.assertNotIn("## 图表概览", markdown)
        self.assertNotIn("## 汇总概览", markdown)
        self.assertNotIn("## 样本对比表", markdown)
        self.assertNotIn("## 样本明细", markdown)

    def test_fastp_scope_report_focuses_on_qc(self) -> None:
        parsed = parse_payload(
            ParseRequest(
                samples=[
                    SampleInput(
                        sample_id="S1",
                        fastp={
                            "summary": {
                                "before_filtering": {"total_reads": 12000000},
                                "after_filtering": {
                                    "total_reads": 11000000,
                                    "q20_rate": 0.982,
                                    "q30_rate": 0.89,
                                    "gc_content": 0.47,
                                },
                            },
                            "duplication": {"rate": 0.12},
                        }
                    )
                ]
            )
        )

        markdown = build_markdown(parsed, str(TEMPLATE), chart_type="bar", report_scope="fastp")

        self.assertIn("fastp 质控报告", markdown)
        self.assertIn("Q20", markdown)
        self.assertIn("Q30", markdown)
        self.assertNotIn("Kraken2 分类结果", markdown)

    def test_kraken2_scope_report_focuses_on_taxonomy(self) -> None:
        parsed = parse_payload(
            ParseRequest(
                samples=[
                    SampleInput(
                        sample_id="S1",
                        kraken2_report="\n".join(
                            [
                                "14.50\t1000\t1000\tG\t1234\tBacteroides",
                                "10.20\t700\t700\tG\t5678\tPrevotella",
                                "62.30\t4300\t4300\tU\t0\tunclassified",
                            ]
                        ),
                    )
                ]
            )
        )

        markdown = build_markdown(parsed, str(TEMPLATE), chart_type="line", report_scope="kraken2")

        self.assertIn("Kraken2 分类报告", markdown)
        self.assertIn("分类率", markdown)
        self.assertIn("优势分类单元", markdown)
        self.assertNotIn("QUAST 组装结果", markdown)

    def test_markdown_report_supports_native_advanced_chart_types(self) -> None:
        parsed = parse_payload(
            ParseRequest(
                custom_charts=[
                    {
                        "id": "krona-native",
                        "type": "krona",
                        "title": "Krona 风格层级圈图",
                        "data": {
                            "center_label": "root",
                            "tree": {
                                "label": "root",
                                "children": [
                                    {"label": "Bacteria", "value": 68, "color": "#cf6d6d"},
                                    {"label": "Archaea", "value": 4, "color": "#87d68b"},
                                ],
                            },
                        },
                    },
                    {
                        "id": "species-sankey-native",
                        "type": "sankey",
                        "title": "物种分布桑基图",
                        "data": {
                            "nodes": [
                                {"id": "root", "label": "Bacteria", "layer": 0, "color": "#756fb5"},
                                {"id": "p1", "label": "Proteobacteria", "layer": 1, "color": "#c9df7a"},
                                {"id": "g1", "label": "Paracoccus", "layer": 2, "color": "#c96b6b"},
                            ],
                            "links": [
                                {"source": "root", "target": "p1", "value": 20, "color": "#756fb5"},
                                {"source": "p1", "target": "g1", "value": 12, "color": "#c9df7a"},
                            ],
                        },
                    },
                    {
                        "id": "lefse-cladogram-native",
                        "type": "lefse_cladogram",
                        "title": "LEfSe cladogram",
                        "data": {
                            "tree": {
                                "label": "Root",
                                "children": [
                                    {"label": "c__Bacteroidia", "group": "T2", "color": "#ec4899"},
                                    {"label": "c__Gammaproteobacteria", "group": "T1", "color": "#22c55e"},
                                ],
                            },
                        },
                    },
                    {
                        "id": "lefse-lda-native",
                        "type": "lefse_lda",
                        "title": "LEfSe LDA 柱图",
                        "data": {
                            "items": [
                                {"label": "g__Bacteroides", "score": 4.8, "group": "C", "color": "#ef4444"},
                                {"label": "g__Pseudomonas", "score": 5.4, "group": "T1", "color": "#22c55e"},
                            ]
                        },
                    },
                    {
                        "id": "circos-native",
                        "type": "circos",
                        "title": "Circos 关系图",
                        "data": {
                            "segments": [
                                {"id": "C", "label": "C", "value": 8, "color": "#756fb5"},
                                {"id": "T1", "label": "T1", "value": 6, "color": "#22c55e"},
                            ],
                            "links": [{"source": "C", "target": "T1", "value": 4, "color": "#4f46e5"}],
                        },
                    },
                    {
                        "id": "sparcc-network-native",
                        "type": "network",
                        "title": "SparCC 网络分析",
                        "data": {
                            "nodes": [
                                {"id": "n1", "label": "Species A", "group": "Species", "color": "#f59e0b", "x": -0.4, "y": 0.4},
                                {"id": "n2", "label": "Module B", "group": "Module", "color": "#38bdf8", "x": 0.5, "y": -0.2},
                            ],
                            "edges": [{"source": "n1", "target": "n2", "weight": 3, "color": "#fb923c"}],
                        },
                    },
                ]
            )
        )

        markdown = build_markdown(parsed, str(TEMPLATE), chart_type="bar")

        self.assertIn("report-chart--krona", markdown)
        self.assertIn("report-chart--sankey", markdown)
        self.assertIn("report-chart--cladogram", markdown)
        self.assertIn("report-chart--lefse-lda", markdown)
        self.assertIn("report-chart--circos", markdown)
        self.assertIn("report-chart--network", markdown)

    def test_reference_report_maps_charts_to_expected_stages(self) -> None:
        parsed = parse_payload(
            ParseRequest(
                custom_charts=[
                    {
                        "id": "shared-venn",
                        "type": "venn3",
                        "title": "共有核心物种韦恩图",
                        "data": {
                            "groups": [
                                {"label": "C", "count": 120, "color": "#63d4d0"},
                                {"label": "T1", "count": 110, "color": "#78df74"},
                                {"label": "T2", "count": 98, "color": "#eb58b6"},
                            ],
                            "intersections": {"ab": 18, "ac": 12, "bc": 16, "abc": 40},
                        },
                    },
                    {
                        "id": "function-corr",
                        "type": "correlation_heatmap",
                        "title": "功能与物种相关性热图",
                        "data": {
                            "row_labels": ["Actinobacteria", "Firmicutes"],
                            "col_labels": ["KO1", "KO2"],
                            "values": [[0.75, -0.22], [0.18, 0.84]],
                            "marks": [["*", ""], ["", "**"]],
                        },
                    },
                ]
            )
        )

        markdown = build_markdown(parsed, str(TEMPLATE), chart_type="bar")

        self.assertIn("对应环节：3.3 物种可视化", markdown)
        self.assertIn("对应环节：3.5 功能可视化", markdown)
        self.assertLess(markdown.index("### 3.3 物种可视化"), markdown.index("shared-venn"))
        self.assertLess(markdown.index("### 3.5 功能可视化"), markdown.index("function-corr"))

    def test_html_report_uses_sidebar_reference_layout(self) -> None:
        parsed = parse_payload(ParseRequest())
        html = build_html(parsed, str(TEMPLATE), chart_type="bar")

        self.assertIn('class="report-layout"', html)
        self.assertIn('class="report-sidebar"', html)
        self.assertIn("隐藏目录", html)
        self.assertIn("report-nav-link", html)
        self.assertIn('id="report-sidebar-state"', html)
        self.assertIn(".report-sidebar-state:checked", html)
        self.assertIn("IntersectionObserver", html)
        self.assertIn("data-target-id", html)
        self.assertIn("三 结果文件夹解读", html)
        self.assertIn("3.1 序列质控和去宿主", html)
        self.assertNotIn("五 参考文献", html)
        self.assertIn("overflow-y: auto", html)
        self.assertIn("sidebarState.checked = !sidebarState.checked", html)

    def test_markdown_supports_report_content_overrides(self) -> None:
        parsed = parse_payload(ParseRequest())
        markdown = build_markdown(
            parsed,
            str(TEMPLATE),
            chart_type="bar",
            report_content_overrides={
                "report_title": "自定义报告标题",
                "overview_section": "- 这里是人工修改后的概述",
                "taxonomy_visual_intro": "- 这里是人工修改后的物种可视化说明",
            },
        )

        self.assertIn("# 自定义报告标题", markdown)
        self.assertIn("- 这里是人工修改后的概述", markdown)
        self.assertIn("- 这里是人工修改后的物种可视化说明", markdown)

    def test_export_chart_writes_single_svg_asset(self) -> None:
        parsed = parse_payload(
            ParseRequest(
                custom_charts=[
                    {
                        "id": "stack-demo",
                        "type": "stacked_bar",
                        "title": "门水平堆叠图",
                        "data": {
                            "samples": ["C1", "C2", "T1"],
                            "y_label": "Sequence Number Percent(%)",
                            "legend_title": "Species",
                            "series": [
                                {"label": "Kingdom", "color": "#69c3ad", "values": [1, 1, 1]},
                                {"label": "Phylum", "color": "#ff8b5a", "values": [1, 1, 1]},
                                {"label": "Class", "color": "#8898c5", "values": [1, 0.98, 1]},
                            ],
                        },
                    }
                ]
            )
        )

        temp_dir = ROOT / "tmp" / "test-chart-export"
        if temp_dir.exists():
            shutil.rmtree(temp_dir)
        temp_dir.mkdir(parents=True, exist_ok=True)

        path = export_chart(parsed, str(temp_dir), chart_id="stack-demo")
        output = Path(path)
        self.assertTrue(output.exists())
        self.assertEqual(output.suffix, ".svg")
        self.assertIn("<svg", output.read_text(encoding="utf-8"))

    def test_chart_protocol_metadata_controls_rendering(self) -> None:
        parsed = parse_payload(
            ParseRequest(
                custom_charts=[
                    {
                        "id": "taxonomy-stack-phylum",
                        "type": "stacked_bar",
                        "title": "Phylum stack",
                        "section": "taxonomy_visual",
                        "data_source": "taxonomy.abundance.phylum",
                        "style": {"colors": ["#111111", "#222222"], "sort_by": "sample_id"},
                        "caption": {
                            "summary": "Protocol summary",
                            "interpretation": "Protocol interpretation",
                            "evidence": [{"metric": "taxonomy.abundance.phylum"}],
                        },
                        "data": {
                            "samples": ["B", "A"],
                            "series": [
                                {"label": "P1", "values": [2, 1]},
                                {"label": "P2", "values": [3, 4]},
                            ],
                        },
                    },
                    {
                        "id": "hidden-chart",
                        "type": "venn3",
                        "include_in_report": False,
                        "data": {"groups": []},
                    },
                ],
            )
        )

        specs = build_chart_specs(parsed)
        target = next(item for item in specs if item.chart_id == "taxonomy-stack-phylum")
        self.assertEqual(target.section_key, "taxonomy_visual")
        self.assertEqual(target.data_source, "taxonomy.abundance.phylum")
        self.assertEqual(target.caption.summary, "Protocol summary")
        self.assertIn("#111111", target.export_text or "")
        self.assertIn("#222222", target.export_text or "")
        self.assertNotIn("hidden-chart", [item.chart_id for item in specs])

    def test_chart_specs_endpoint_exposes_traceable_chart_metadata(self) -> None:
        parsed = parse_payload(
            ParseRequest(
                custom_charts=[
                    {
                        "id": "taxonomy-stack-phylum",
                        "type": "stacked_bar",
                        "title": "Phylum stack",
                        "section": "taxonomy_visual",
                        "data_source": "taxonomy.abundance.phylum",
                        "caption": {
                            "summary": "Protocol summary",
                            "interpretation": "Protocol interpretation",
                            "evidence": [{"metric": "taxonomy.abundance.phylum"}],
                        },
                        "data": {
                            "samples": ["S1"],
                            "series": [{"label": "P1", "values": [1]}],
                        },
                    }
                ]
            )
        )

        client = TestClient(app)
        response = client.post(
            "/report/charts/specs",
            json={"report": parsed, "chart_type": "bar", "report_scope": "project"},
        )

        self.assertEqual(response.status_code, 200)
        charts = response.json()["charts"]
        target = next(item for item in charts if item["id"] == "taxonomy-stack-phylum")
        self.assertEqual(target["section"], "taxonomy_visual")
        self.assertEqual(target["data_source"], "taxonomy.abundance.phylum")
        self.assertEqual(target["caption"]["summary"], "Protocol summary")
        self.assertEqual(target["evidence"][0]["metric"], "taxonomy.abundance.phylum")

    def test_placeholder_asset_path_renders_template_hint(self) -> None:
        parsed = parse_payload(
            ParseRequest(
                custom_charts=[
                    {
                        "id": "function-species-heatmap",
                        "type": "asset",
                        "title": "功能与物种相关性热图",
                        "image_path": "C:/path/to/function_species_heatmap.png",
                    }
                ]
            )
        )

        markdown = build_markdown(parsed, str(TEMPLATE))

        self.assertIn("模板占位图", markdown)
        self.assertIn("C:/path/to/function_species_heatmap.png", markdown)

    def test_project_report_export_records_history_and_compare(self) -> None:
        if PROJECTS_DIR.exists():
            shutil.rmtree(PROJECTS_DIR)
        PROJECTS_DIR.mkdir(parents=True, exist_ok=True)
        (PROJECTS_DIR / ".gitkeep").touch()

        client = TestClient(app)
        created = client.post("/projects", json={"id": "history-demo", "name": "History Demo"})
        self.assertEqual(created.status_code, 200)
        self.assertEqual(created.json()["project"]["id"], "history-demo")

        report_v1 = parse_payload(ParseRequest(project_id="history-demo"))
        report_v2 = parse_payload(
            ParseRequest(
                project_id="history-demo",
                samples=[
                    SampleInput(
                        sample_id="S1",
                        fastp={
                            "summary": {
                                "before_filtering": {"total_reads": 1000},
                                "after_filtering": {"total_reads": 900, "q30_rate": 0.92},
                            }
                        },
                    ),
                    SampleInput(sample_id="S2", quast_report="N50\t42000\nTotal length\t2100000"),
                ],
            )
        )

        first = client.post(
            "/projects/history-demo/report",
            json={"report": report_v1, "fmt": "md", "report_scope": "project"},
        )
        second = client.post(
            "/projects/history-demo/report",
            json={"report": report_v2, "fmt": "html", "report_scope": "project"},
        )
        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 200)
        self.assertEqual(first.json()["export"]["id"], "v001")
        self.assertEqual(second.json()["export"]["id"], "v002")
        self.assertTrue(first.json()["export"]["exported_at"])

        exports = client.get("/projects/history-demo/exports")
        self.assertEqual(exports.status_code, 200)
        self.assertEqual(len(exports.json()["exports"]), 2)

        comparison = client.get("/projects/history-demo/exports/compare?base=v001&target=v002")
        self.assertEqual(comparison.status_code, 200)
        changes = comparison.json()["comparison"]["summary_changes"]
        self.assertEqual(changes["sample_count"]["base"], 1)
        self.assertEqual(changes["sample_count"]["target"], 2)

    def test_project_file_upload_records_status_and_latest_report(self) -> None:
        if PROJECTS_DIR.exists():
            shutil.rmtree(PROJECTS_DIR)
        PROJECTS_DIR.mkdir(parents=True, exist_ok=True)
        (PROJECTS_DIR / ".gitkeep").touch()

        client = TestClient(app)
        response = client.post(
            "/projects/upload-demo/files",
            files=[
                (
                    "files",
                    (
                        "S1_fastp.json",
                        b'{"summary":{"after_filtering":{"q30_rate":0.91}}}',
                        "application/json",
                    ),
                ),
                ("files", ("notes.txt", b"not a supported parser", "text/plain")),
            ],
        )

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["parsed_count"], 1)
        self.assertEqual(payload["skipped_count"], 1)
        self.assertEqual(payload["files"][0]["status"], "parsed")
        self.assertEqual(payload["files"][1]["status"], "skipped")
        self.assertEqual(payload["report"]["summary"]["sample_count"], 1)

    def test_poster_grid_chart_can_be_generated_from_selected_charts(self) -> None:
        parsed = parse_payload(
            ParseRequest(
                samples=[
                    SampleInput(
                        sample_id="S1",
                        fastp={
                            "summary": {
                                "before_filtering": {"total_reads": 12000000},
                                "after_filtering": {
                                    "total_reads": 11000000,
                                    "q20_rate": 0.982,
                                    "q30_rate": 0.89,
                                    "gc_content": 0.47,
                                },
                            }
                        },
                        kraken2_report="\n".join(
                            [
                                "14.50\t1000\t1000\tG\t1234\tBacteroides",
                                "62.30\t4300\t4300\tU\t0\tunclassified",
                            ]
                        ),
                        checkm_tsv="Bin Id\tCompleteness\tContamination\nbin.1\t92\t3",
                    )
                ],
                custom_charts=[
                    {
                        "id": "shared-venn",
                        "type": "venn3",
                        "title": "Shared taxa",
                        "data": {
                            "groups": [
                                {"label": "C", "count": 167, "color": "#4fd1c5"},
                                {"label": "T1", "count": 190, "color": "#64d85c"},
                                {"label": "T2", "count": 273, "color": "#ec4899"},
                            ],
                            "intersections": {"ab": 58, "ac": 65, "bc": 1126, "abc": 2795},
                        },
                    },
                    {
                        "id": "poster-grid-demo",
                        "type": "poster_grid",
                        "title": "图表总览图",
                        "columns": 2,
                        "source_chart_ids": ["project-q30_rate-bar", "shared-venn"],
                    },
                ],
            )
        )

        markdown = build_markdown(parsed, str(TEMPLATE), chart_type="bar")

        self.assertIn("图表总览图", markdown)
        self.assertIn("report-chart--poster-grid", markdown)
        self.assertIn("Shared taxa", markdown)


if __name__ == "__main__":
    unittest.main()
