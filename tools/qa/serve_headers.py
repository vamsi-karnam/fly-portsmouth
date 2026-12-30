"""Serve a build with the headers of netlify.toml, to test the content security policy on this computer.

Usage:
    python tools/qa/serve_headers.py [--dir dist] [--port 4321]
"""
import argparse, tomllib
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

root = Path(__file__).resolve().parents[2]
p = argparse.ArgumentParser()
p.add_argument("--dir", default=str(root / "dist"))
p.add_argument("--port", type=int, default=4321)
a = p.parse_args()
rules = tomllib.loads((root / "netlify.toml").read_text(encoding="utf-8")).get("headers", [])


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".webmanifest": "application/manifest+json", ".ogg": "audio/ogg"}

    def end_headers(self) -> None:
        path = self.path.split("?")[0]
        for rule in rules:
            prefix = rule["for"].rstrip("*")
            if path == rule["for"] or (rule["for"].endswith("*") and path.startswith(prefix)):
                for name, value in rule["values"].items():
                    # The local address has no TLS.
                    if name != "Strict-Transport-Security":
                        self.send_header(name, value)
        super().end_headers()

    def log_message(self, *_: object) -> None:
        pass


class Server(ThreadingHTTPServer):
    # The normal queue of 5 refuses files when two browsers start at the same time.
    request_queue_size = 256


print(f"http://127.0.0.1:{a.port}/ serves {a.dir}", flush=True)
Server(("127.0.0.1", a.port), partial(Handler, directory=a.dir)).serve_forever()
