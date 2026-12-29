import http.server
import json
import os
import sys
import logging

logging.basicConfig(
    level=logging.INFO,
    format='%(levelname)s - %(message)s',
    handlers=[logging.StreamHandler(sys.stdout)]
)
logger = logging.getLogger()

TARGET_DIR = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else '.')

class LogHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=TARGET_DIR, **kwargs)

    def log_message(self, format, *args):
        if '/sessionlog' in str(args[0]) or (len(args) > 1 and str(args[1]) in ['200', '204']):
            return
        logger.info(format % args)

    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        super().end_headers()

    def do_POST(self):
        try:
            length = int(self.headers.get('Content-Length', 0))
            data = json.loads(self.rfile.read(length).decode())
            level = data.get('level', 'LOG').upper()
            msg = data.get('message', '')

            level_map = {'LOG': 20, 'DEBUG': 10, 'INFO': 20, 'WARN': 30, 'ERROR': 40}
            logger.log(level_map.get(level, 20), msg)

            self.send_response(204)
            self.end_headers()
            return
        except:
            pass
        super().do_POST()

if __name__ == '__main__':
    if not os.path.isdir(TARGET_DIR):
        logger.error(f"Directory not found: {TARGET_DIR}")
        sys.exit(1)

    httpd = http.server.HTTPServer(('', 9000), LogHandler)
    logger.info(f"Serving {TARGET_DIR} on port 9000")
    httpd.serve_forever()
