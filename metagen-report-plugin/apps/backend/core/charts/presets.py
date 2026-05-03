from __future__ import annotations

from typing import Final


BUILT_IN_CHART_TYPES: Final[tuple[str, ...]] = ("bar", "line", "radar", "cca_rda")

CHART_TYPE_ALIASES: Final[dict[str, str]] = {
    "bar": "bar",
    "column": "bar",
    "line": "line",
    "radar": "radar",
    "cca_rda": "cca_rda",
    "ordination": "cca_rda",
    "pcoa": "cca_rda",
    "pca": "cca_rda",
    "stacked_bar": "stacked_bar",
    "taxonomy_rank_stack": "stacked_bar",
    "top_taxa_stack": "stacked_bar",
    "heatmap": "heatmap",
    "cluster_heatmap": "heatmap",
    "correlation_heatmap": "heatmap",
    "venn": "venn3",
    "venn3": "venn3",
    "sankey": "sankey",
    "taxonomy_sankey": "sankey",
    "krona": "krona",
    "sunburst": "krona",
    "lefse_cladogram": "lefse_cladogram",
    "cladogram": "lefse_cladogram",
    "lefse_lda": "lefse_lda",
    "network": "network",
    "sparcc_network": "network",
    "circos": "circos",
    "poster_grid": "poster_grid",
    "asset": "asset",
}
