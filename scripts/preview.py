"""Serve only the public dashboard files on the local loopback interface."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
from urllib.parse import urlsplit, unquote

ROOT = Path(__file__).resolve().parents[1]


class Preview(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        # Revalidate each module so a preview never mixes releases.
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def send_head(self):
        path = unquote(urlsplit(self.path).path)
        f = (ROOT / path.lstrip("/")).resolve()
        if path == "/":
            self.path = "/index.html"
        elif not (f.is_file() and
                  ((f == ROOT / "research" / "crypto-risk-paper.pdf") or
                   (f.parent == ROOT and f.suffix == ".html") or
                   (ROOT / "assets" in f.parents and f.suffix in {".css", ".js", ".png"}) or
                   (f.parent == ROOT / "data" and f.name in {"markets.json", "history.json"}))):
            self.send_error(404)
            return None
        return super().send_head()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8174
    server = ThreadingHTTPServer(("127.0.0.1", port), Preview)
    print(f"Preview at http://127.0.0.1:{port}/", flush=True)
    server.serve_forever()
