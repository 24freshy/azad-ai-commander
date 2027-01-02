#!/usr/bin/env python3
"""Authenticated, allowlisted runner for the pinned YouTube Agent Skill utilities."""
import base64
import hmac
import json
import os
import subprocess
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(os.environ.get("SKILL_ROOT", "/opt/youtube-agent-skill")).resolve()
REVISION = os.environ.get("SKILL_REVISION", "e0ac1e7476e71bed780a6e2ae19a929e40146c87")
TOKEN = os.environ.get("RUNNER_TOKEN", "")
MAX_BODY = 1024 * 1024
MAX_OUTPUT = 256 * 1024
TIMEOUT = 12
TOOLS = {
    "hookscore": "skills/yt-script/hookscore.py",
    "scriptcheck": "skills/yt-script/scriptcheck.py",
    "title": "skills/yt-package/title.py",
    "sourcekit": "skills/yt-research/sourcekit.py",
    "deadair": "skills/yt-edit/deadair.py",
    "chapters": "skills/yt-chapters/chapters.py",
    "retention": "skills/yt-retention/retention.py",
    "shorts": "skills/yt-shorts/shorts.py",
    "swipe": "skills/yt-viral/swipe.py",
}

def bounded_text(value, name, required=True, limit=700000):
    if not isinstance(value, str) or (required and not value.strip()) or len(value.encode("utf-8")) > limit:
        raise ValueError(name + " must be a non-empty string within the size limit.")
    return value

def build_command(tool, data, work):
    def put(name, suffix):
        content = bounded_text(data.get(name), name)
        path = work / ("input" + suffix)
        path.write_text(content, encoding="utf-8")
        return str(path)
    script = str(ROOT / TOOLS[tool])
    args = ["/usr/local/bin/python", script]
    if tool == "hookscore":
        args += ["--hook", bounded_text(data.get("hook"), "hook"), "--json"]
    elif tool == "scriptcheck":
        args += [put("script", ".json"), "--words", str(data.get("words", "750-1500")), "--hook-min", str(int(data.get("hook_min", 60))), "--json"]
    elif tool == "title":
        args += ["--title", bounded_text(data.get("title"), "title"), "--thumb", bounded_text(data.get("thumb"), "thumb"), "--json"]
    elif tool == "sourcekit":
        action = data.get("action")
        if action not in ("index", "find", "show"):
            raise ValueError("sourcekit action must be index, find or show.")
        args += [action, put("source", ".txt")]
        if action == "find":
            args += [bounded_text(data.get("phrase"), "phrase"), "--context", str(max(0, min(10, int(data.get("context", 1)))))]
        elif action == "show":
            args += [bounded_text(data.get("what"), "what")]
        elif data.get("heading"):
            args += ["--heading", bounded_text(data["heading"], "heading")]
        args += ["--json"]
    elif tool == "deadair":
        args += [put("transcript", ".srt"), "--floor", str(max(0.1, min(3.0, float(data.get("floor", 0.45))))), "--json"]
    elif tool == "chapters":
        args += [put("transcript", ".srt"), "--target", str(max(3, min(20, int(data.get("target", 7))))), "--json"]
    elif tool == "retention":
        args += [put("csv", ".csv")]
        if data.get("transcript") is not None:
            args += ["--transcript", put("transcript", ".srt")]
        if data.get("duration") is not None:
            args += ["--duration", str(max(1, min(86400, float(data["duration"]))))]
        args += ["--json"]
    elif tool == "shorts":
        args += [put("transcript", ".srt"), "--top", str(max(1, min(20, int(data.get("top", 5))))),
                 "--min", str(max(5, min(120, float(data.get("min_seconds", 20))))),
                 "--max", str(max(10, min(180, float(data.get("max_seconds", 55))))), "--json"]
    elif tool == "swipe":
        args += [put("channel_json", ".json"), "--min", str(max(1, min(20, float(data.get("min", 1.5))))), "--json"]
    return args

class Handler(BaseHTTPRequestHandler):
    server_version = "AzadYouTubeSkillRunner/1.0"
    def send_json(self, status, payload):
        raw = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)
    def authorized(self):
        supplied = self.headers.get("Authorization", "")
        expected = "Bearer " + TOKEN
        return bool(TOKEN) and hmac.compare_digest(supplied.encode(), expected.encode())
    def do_GET(self):
        if self.path != "/health":
            return self.send_json(404, {"ok": False, "error": "not_found"})
        if not self.authorized():
            return self.send_json(401, {"ok": False, "error": "unauthorized"})
        self.send_json(200, {"ok": True, "service": "youtube-agent-skill-runner", "revision": REVISION, "tools": list(TOOLS)})
    def do_POST(self):
        if self.path != "/v1/run":
            return self.send_json(404, {"ok": False, "error": "not_found"})
        if not self.authorized():
            return self.send_json(401, {"ok": False, "error": "unauthorized"})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if size < 1 or size > MAX_BODY:
                raise ValueError("Request body must be between 1 byte and 1 MiB.")
            body = json.loads(self.rfile.read(size))
            if not isinstance(body, dict) or body.get("tool") not in TOOLS or not isinstance(body.get("input"), dict):
                raise ValueError("Request must contain an allowlisted tool and input object.")
            tool = body["tool"]
            with tempfile.TemporaryDirectory(prefix="azad-yt-") as temp:
                args = build_command(tool, body["input"], Path(temp))
                result = subprocess.run(args, cwd=str(ROOT), capture_output=True, text=True, timeout=TIMEOUT, check=False, env={"PATH": "/usr/local/bin:/usr/bin:/bin", "PYTHONIOENCODING": "utf-8"})
                output = result.stdout[-MAX_OUTPUT:]
                error = result.stderr[-8192:]
                if len(result.stdout.encode()) > MAX_OUTPUT:
                    raise ValueError("Tool output exceeded the 256 KiB response limit.")
                try:
                    parsed = json.loads(output)
                except Exception:
                    parsed = {"text": output.strip()}
                self.send_json(200 if (result.returncode == 0 or (tool == "scriptcheck" and result.returncode == 1)) else 422,
                               {"ok": result.returncode == 0, "tool": tool, "exitCode": result.returncode, "result": parsed, "stderr": error or None})
        except subprocess.TimeoutExpired:
            self.send_json(504, {"ok": False, "error": "Tool execution timed out."})
        except (ValueError, TypeError, KeyError, json.JSONDecodeError) as exc:
            self.send_json(400, {"ok": False, "error": str(exc)})
        except Exception:
            self.send_json(500, {"ok": False, "error": "Runner internal error."})
    def log_message(self, *_):
        return

if not TOKEN or len(TOKEN) < 32:
    raise SystemExit("RUNNER_TOKEN must be configured with at least 32 characters.")
for rel in TOOLS.values():
    target = (ROOT / rel).resolve()
    if ROOT not in target.parents or not target.is_file():
        raise SystemExit("Pinned skill checkout is incomplete: " + rel)
ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "8080"))), Handler).serve_forever()
