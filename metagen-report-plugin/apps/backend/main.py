from fastapi import FastAPI
from apps.backend.api.routes_parse import router as parse_router
from apps.backend.api.routes_rules import router as rules_router
from apps.backend.api.routes_report import router as report_router

app = FastAPI(title="Metagen Report Backend", version="0.1.0")

app.include_router(parse_router)
app.include_router(rules_router)
app.include_router(report_router)


@app.get("/health")
def health():
    return {"status": "ok"}
