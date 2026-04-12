# metagen-report-plugin

基于 JupyterLab + FastAPI 的宏基因组分析报告智能生成插件（MVP）。

## 快速开始（后端）

```bash
uv pip install fastapi uvicorn pydantic pyyaml jinja2 markdown
uv run uvicorn apps.backend.main:app --reload --port 8787
```

接口：
- `POST /parse`：解析工具输出并归一化（支持单样本 + 批量样本）
- `POST /rules/evaluate`：基于规则库打标签
- `GET /report/engines`：查询 PDF 引擎可用性与优先级
- `POST /report/export`：导出 Markdown / HTML / PDF（优先 WeasyPrint，其次 wkhtmltopdf）

## 目录
见项目结构（apps/backend + apps/labextension）。

## JupyterLab 扩展（工程化）

在 `apps/labextension` 下：

```bash
cd apps/labextension
npm install
npm run build
```

开发时监听：

```bash
npm run watch
```

在 JupyterLab 中通过命令面板搜索：
`Open Metagen Report Dashboard`
