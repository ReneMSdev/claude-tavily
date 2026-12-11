"""Core agent loop: Claude decides when to search/read the web via Tavily, then answers with sources.

Run from the command line:  python agent.py "your question"
"""
import json
import os
import sys

from anthropic import Anthropic
from dotenv import load_dotenv
from tavily import TavilyClient

from prompts import SYSTEM_PROMPT

load_dotenv()

MODEL = os.getenv("CLAUDE_MODEL", "claude-sonnet-5-5")
MAX_TURNS = int(os.getenv("MAX_TURNS", "8"))  # safety cap on tool-use rounds

claude = Anthropic()  # reads ANTHROPIC_API_KEY
tavily = TavilyClient(api_key=os.getenv("TAVILY_API_KEY"))

TOOLS = [
    {
        "name": "web_search",
        "description": "Search the live web. Returns titles, URLs and relevant text snippets. "
        "Use for anything current or anything you are not sure about.",
        "input_schema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Short, specific search query"},
                "max_results": {"type": "integer", "default": 5},
                "topic": {"type": "string", "enum": ["general", "news"], "default": "general"},
            },
            "required": ["query"],
        },
    },
    {
        "name": "read_pages",
        "description": "Get the full text of up to 5 web pages. Use when a search snippet is not enough.",
        "input_schema": {
            "type": "object",
            "properties": {"urls": {"type": "array", "items": {"type": "string"}, "maxItems": 5}},
            "required": ["urls"],
        },
    },
]


def run_tool(name: str, args: dict, sources: dict, log: list) -> str:
    """Execute one tool call against Tavily and return text for Claude."""
    try:
        if name == "web_search":
            log.append({"tool": "web_search", "query": args["query"]})
            res = tavily.search(
                query=args["query"],
                max_results=args.get("max_results", 5),
                topic=args.get("topic", "general"),
            )
            out = []
            for r in res.get("results", []):
                sources[r["url"]] = r.get("title", r["url"])
                out.append({"title": r.get("title"), "url": r["url"], "content": r.get("content")})
            return json.dumps(out)

        if name == "read_pages":
            log.append({"tool": "read_pages", "urls": args["urls"]})
            res = tavily.extract(urls=args["urls"])
            out = []
            for r in res.get("results", []):
                sources.setdefault(r["url"], r["url"])
                out.append({"url": r["url"], "content": (r.get("raw_content") or "")[:8000]})
            return json.dumps(out)

        return f"Unknown tool: {name}"
    except Exception as e:  # let Claude see the error and adapt instead of crashing
        return f"Tool error: {e}"


def run_agent(task: str, system: str = SYSTEM_PROMPT) -> dict:
    """Returns {"answer": str, "sources": [{title, url}], "steps": [...]}."""
    messages = [{"role": "user", "content": task}]
    sources: dict = {}
    log: list = []

    for _ in range(MAX_TURNS):
        resp = claude.messages.create(
            model=MODEL, max_tokens=4000, system=system, tools=TOOLS, messages=messages
        )
        messages.append({"role": "assistant", "content": resp.content})

        if resp.stop_reason != "tool_use":
            answer = "".join(b.text for b in resp.content if b.type == "text")
            break

        results = [
            {"type": "tool_result", "tool_use_id": b.id, "content": run_tool(b.name, b.input, sources, log)}
            for b in resp.content
            if b.type == "tool_use"
        ]
        messages.append({"role": "user", "content": results})
    else:
        answer = "Stopped after too many steps. Try a narrower request."

    return {
        "answer": answer,
        "sources": [{"title": t, "url": u} for u, t in sources.items()],
        "steps": log,
    }


if __name__ == "__main__":
    question = " ".join(sys.argv[1:]) or "What are the newest features in the Claude API?"
    result = run_agent(question)
    for s in result["steps"]:
        print("->", s)
    print("\n" + result["answer"])
