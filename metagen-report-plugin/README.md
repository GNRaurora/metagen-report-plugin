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

### 一次性安装（prebuilt）

在项目根目录执行：

```bash
uv run pip install -e .
```

这会触发：
- `apps/labextension` 的 `npm install + build:prod`
- 生成 prebuilt 扩展到 `apps/labextension/labextension`
- 将扩展安装到 JupyterLab 的 `share/jupyter/labextensions`

然后重启 JupyterLab。

### 仅前端开发构建

```bash
cd apps/labextension
npm install
npm run build:prod
```

### 启动并验证

```bash
jupyter labextension list
jupyter lab
```

在 JupyterLab 命令面板搜索：
`Open Metagen Report Dashboard`
