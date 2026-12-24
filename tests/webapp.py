"""Serves the app to the browser tests the way Vercel does, vercel.json's headers included, with the fake Supabase
(mock-supabase.js) in place of the real one. Used by smoke.py, logic.py and sync.py.
Not file://: Chromium can hand a reloaded file:// page empty storage, and the fake server then forgets everything."""
import functools, http.server, json, pathlib, re, threading, time

ROOT = pathlib.Path(__file__).resolve().parent.parent
MOCK = (ROOT / "tests" / "mock-supabase.js").read_bytes()
HEADERS = json.loads((ROOT / "vercel.json").read_text())["headers"]


class Site(http.server.ThreadingHTTPServer):
    """`url` is where it's served. For testing trouble: `down` drops every request, `status` answers with an error, `slow`
    holds back the paths it lists (seconds), and `version` adds a line to every script, the way a new deploy changes them."""
    daemon_threads = True

    def __init__(self):
        super().__init__(("127.0.0.1", 0), functools.partial(Handler, directory=str(ROOT)))
        self.down, self.status, self.slow, self.version = False, 200, {}, None
        self.url = f"http://127.0.0.1:{self.server_port}/"
        threading.Thread(target=self.serve_forever, daemon=True).start()

    def handle_error(self, *a): pass


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

    def end_headers(self):
        for rule in HEADERS:
            if re.fullmatch(rule["source"], self.path.split("?")[0]):
                for h in rule["headers"]:
                    self.send_header(h["key"], h["value"])
        super().end_headers()

    def do_GET(self):
        site, path = self.server, self.path.split("?")[0]
        time.sleep(site.slow.get(path, 0))
        if site.down:
            self.close_connection = True; self.connection.close(); return
        if site.status != 200:
            return self.send_error(site.status)
        if not path.endswith(".js"):
            return super().do_GET()
        body = MOCK if path == "/vendor/supabase.js" else (ROOT / path[1:]).read_bytes()
        if site.version and path != "/sw.js":
            body += f"\n;(window.__v = window.__v || {{}})['{path}'] = {site.version};".encode()
        self.send_response(200); self.send_header("Content-Type", "text/javascript"); self.send_header("Content-Length", str(len(body)))
        self.end_headers(); self.wfile.write(body)
