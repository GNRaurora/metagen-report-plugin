from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from apps.backend.api.routes_parse import router as parse_router
from apps.backend.api.routes_projects import router as projects_router
from apps.backend.api.routes_report import router as report_router
from apps.backend.api.routes_rules import router as rules_router

app = FastAPI(title="Metagen Report Backend", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(parse_router)
app.include_router(rules_router)
app.include_router(report_router)
app.include_router(projects_router)


@app.get("/health")
def health():
    return {"status": "ok"}
