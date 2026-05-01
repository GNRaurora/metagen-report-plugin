# 大项目测试示例

这是一套用于测试“多样本项目 / 批量导入 / 项目级对比图表 / 报告导出”的示例数据。

## 目录内容

- 共 8 个样本：`S01` 到 `S08`
- 每个样本包含 5 类输入文件：
  - `*_fastp.json`
  - `*_metabat2.tsv`
  - `*_kraken2.report`
  - `*_quast.tsv`
  - `*_checkm.tsv`

总计 40 个文件。

## 推荐测试方式

### 方式 1：测试批量导入

1. 打开 JupyterLab 里的“宏基因组项目报告工作台”
2. 点击 `选择批量文件`
3. 进入这个目录：

`C:\Users\64983\.openclaw\workspace\metagen-report-plugin\examples\large_project`

4. 全选 40 个文件
5. 点击 `上传文件批量解析`
6. 再依次点击：
   - `Rules Evaluate`
   - `Export`

### 方式 2：测试手动样本编辑

1. 在工作台里点击 `新增样本`
2. 从本目录中挑一个样本对应的 5 个文件
3. 分别把内容粘贴到：
   - `fastp JSON`
   - `MetaBAT2 TSV`
   - `Kraken2 Report`
   - `QUAST Report`
   - `CheckM TSV`
4. 点击 `Parse`

## 这套数据的特点

- 样本之间有明显差异，适合观察项目级对比图
- `S04` 质量较好，通常会在 Q30 / 组装指标上更强
- `S05` 和 `S07` 偏弱，更适合测试规则告警和异常对比
- 每个样本都包含较多 bin 行与分类行，能更接近真实项目输入规模
