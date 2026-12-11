# Build Day Starter — Claude + Tavily agent

A minimal web agent: Claude decides when to search the live web (Tavily), reads pages if needed, and answers with cited sources.

## Setup (do this before Saturday)
```bash
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env    # then paste your two API keys
python agent.py "What did Tavily announce this month?"   # CLI test
uvicorn main:app --reload                               # web UI at http://localhost:8000
```

## Files
| File | What it does | Change it on Build Day? |
|---|---|---|
| `prompts.py` | Who the agent serves, how it works, output format | **Yes, first** |
| `agent.py` | Claude tool-use loop + Tavily search/extract | Add tools if the challenge needs them |
| `main.py` | FastAPI: `/` UI, `POST /api/run` | Rarely |
| `static/index.html` | One-page UI | Restyle/rename for the demo |

## Adapting to the challenge (first 30 min)
1. Write the new `SYSTEM_PROMPT` in `prompts.py`: a specific user, a specific job, a fixed output format.
2. If the output should be data (a table, CSV, JSON), say so in the prompt and render it in `index.html`.
3. Need another action (save to a file, send an alert, call another API)? Add a tool to `TOOLS` and a branch in `run_tool`.
4. Stop adding features at ~12:30. Record a backup demo video.

## Useful Tavily options
- `topic="news"` for recent news; `time_range="week"` to limit to recent results
- `include_domains=["texas.gov"]` to stick to trusted sites
- `search_depth="advanced"` for better results (costs more credits)
