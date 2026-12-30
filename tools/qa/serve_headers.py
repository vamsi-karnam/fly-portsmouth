"""Serve a build with the headers of render.yaml, to test the content security policy on this computer.

Needs PyYAML.

Usage:
    python tools/qa/serve_headers.py [--dir dist] [--port 4321]
"""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import yaml

root = Path(__file__).resolve().parents[2]
p = argparse.ArgumentParser()
p.add_argument("--dir", default=str(root / "dist"))
p.add_argument("--port", type=int, default=4321)
a = p.parse_args()
rules = yaml.safe_load((root / "render.yaml").read_text(encoding="utf-8"))["services"][0]["headers"]


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".webmanifest": "application/manifest+json", ".ogg": "audio/ogg"}

    def end_headers(self) -> None:
        path = self.path.split("?")[0]
        for rule in rules:
            pattern = rule["path"]
            if path == pattern or (pattern.endswith("*") and path.startswith(pattern.rstrip("*"))):
                # The local address has no TLS.
                if rule["name"] != "Strict-Transport-Security":
                    self.send_header(rule["name"], rule["value"])
        super().end_headers()

    def log_message(self, *_: object) -> None:
        pass


class Server(ThreadingHTTPServer):
    # The normal queue of 5 refuses files when two browsers start at the same time.
    request_queue_size = 256


print(f"http://127.0.0.1:{a.port}/ serves {a.dir}", flush=True)
Server(("127.0.0.1", a.port), partial(Handler, directory=a.dir)).serve_forever()
