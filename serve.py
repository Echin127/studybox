"""Serves the site on http://localhost:8792 for testing, telling the browser not to keep
old copies of the files, so every change shows on the next reload."""
import functools, http.server, os, sys

class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

port = int(sys.argv[1]) if len(sys.argv) > 1 else 8792
handler = functools.partial(NoCache, directory=os.path.dirname(os.path.abspath(__file__)))
print(f'Serving on http://localhost:{port}')
http.server.ThreadingHTTPServer(('', port), handler).serve_forever()
