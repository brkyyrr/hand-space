"""Hand Space'i yerelde açar. Tarayıcılar kameraya yalnızca localhost veya HTTPS'te izin verir."""
import os
import subprocess
import sys
import threading
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PORT = 8765


def open_page(url):
    """Uygulama Chrome'da denendi; varsa Chrome, yoksa Edge, o da yoksa varsayılan tarayıcı açılır."""
    for exe in (r"Google\Chrome\Application\chrome.exe", r"Microsoft\Edge\Application\msedge.exe"):
        for root in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"):
            path = Path(os.environ.get(root, ""), exe)
            if path.is_file():
                subprocess.Popen([str(path), url])
                return
    webbrowser.open(url)


class Handler(SimpleHTTPRequestHandler):
    # Windows kayıt defteri .js türünü bozabiliyor; tarayıcı o zaman modülü reddeder.
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mp4": "video/mp4"}

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args):
        pass


class Server(ThreadingHTTPServer):
    allow_reuse_address = False  # Windows'ta aynı portu iki sunucu paylaşmasın


if __name__ == "__main__":
    url = f"http://localhost:{PORT}/"
    open_browser = "--no-browser" not in sys.argv
    try:
        server = Server(("127.0.0.1", PORT), partial(Handler, directory=str(Path(__file__).parent)))
    except OSError:
        print(f"{PORT} portu dolu; Hand Space zaten açık olabilir: {url}")
        if open_browser:
            open_page(url)
        sys.exit(1)
    print(f"Hand Space: {url}\nKapatmak için Ctrl+C")
    if open_browser:
        threading.Timer(0.4, open_page, (url,)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
