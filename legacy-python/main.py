"""FastAPI web app around the agent.  Run:  uvicorn main:app --reload  then open http://localhost:8000"""
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import HTMLResponse
from pydantic import BaseModel

from agent import run_agent

app = FastAPI(title="Build Day Agent")


class RunRequest(BaseModel):
    task: str


@app.get("/", response_class=HTMLResponse)
def index():
    return (Path(__file__).parent / "static" / "index.html").read_text()


@app.post("/api/run")
async def run(req: RunRequest):
    if not req.task.strip():
        raise HTTPException(400, "Empty task")
    return await run_in_threadpool(run_agent, req.task)


@app.get("/health")
def health():
    return {"ok": True}
