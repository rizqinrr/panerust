#!/usr/bin/env python3
"""Minimal standalone example daemon for the optional alerts-demo PaneRust plugin."""
import json
from http.server import BaseHTTPRequestHandler, HTTPServer


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        user = self.headers.get("X-PaneRust-User", "unknown")
        payload = {
            "ok": True,
            "plugin": "alerts-demo",
            "authenticated_as": user,
            "path": self.path,
            "message": "Daemon plugin berjalan terpisah dan terhubung aman via proxy Core.",
        }
        body = json.dumps(payload, indent=2).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format, *args):
        return


if __name__ == "__main__":
    print("alerts-demo plugin listening on http://127.0.0.1:18101")
    HTTPServer(("127.0.0.1", 18101), Handler).serve_forever()
