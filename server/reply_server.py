import hmac
import json
import os
import smtplib
import ssl
from email.message import EmailMessage
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import BoundedSemaphore


ORIGIN = "https://tech-1024.github.io"
CREDENTIALS = Path(os.environ["CREDENTIALS_DIRECTORY"])
REQUEST_TOKEN = (CREDENTIALS / "request-token").read_text().strip()
SMTP_TOKEN = (CREDENTIALS / "smtp-token").read_text().strip()
FROM_ADDRESS = os.environ["LETTER_FROM"]
TO_ADDRESS = os.environ["LETTER_TO"]
SMTP_CONNECTIONS = BoundedSemaphore(1)
MAX_BODY = 16_384
MAX_MESSAGE = 2_000


class ReplyServer(ThreadingHTTPServer):
    allow_reuse_address = True

    def __init__(self, address, handler):
        self.workers = BoundedSemaphore(16)
        super().__init__(address, handler)

    def process_request(self, request, address):
        if not self.workers.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, address)
        except Exception:
            self.workers.release()
            raise

    def process_request_thread(self, request, address):
        try:
            super().process_request_thread(request, address)
        finally:
            self.workers.release()


def send_reply(text):
    message = EmailMessage()
    message["From"] = FROM_ADDRESS
    message["To"] = TO_ADDRESS
    message["Subject"] = "遇见你，真好 · 一张回信"
    message.set_content(text)
    with smtplib.SMTP_SSL("smtp.qq.com", 465, timeout=6, context=ssl.create_default_context()) as smtp:
        smtp.login(FROM_ADDRESS, SMTP_TOKEN)
        smtp.send_message(message, from_addr=FROM_ADDRESS, to_addrs=[TO_ADDRESS])


class ReplyHandler(BaseHTTPRequestHandler):
    def setup(self):
        self.request.settimeout(8)
        super().setup()

    def respond(self, status, data=None):
        body = json.dumps(data).encode() if data is not None else b""
        self.send_response(status)
        if self.headers.get("Origin") == ORIGIN:
            self.send_header("Access-Control-Allow-Origin", ORIGIN)
            self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Vary", "Origin")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if body:
            self.wfile.write(body)

    def do_GET(self):
        if self.path == "/healthz":
            self.respond(200, {"running": True, "smtpConfigured": bool(SMTP_TOKEN)})
        else:
            self.respond(404, {"success": False})

    def do_OPTIONS(self):
        allowed = self.path == "/reply" and self.headers.get("Origin") == ORIGIN
        self.respond(204 if allowed else 403)

    def do_POST(self):
        if self.path != "/reply":
            self.respond(404, {"success": False})
            return
        if self.headers.get("Origin") != ORIGIN or not hmac.compare_digest(
            self.headers.get("Authorization", "").encode(),
            ("Bearer " + REQUEST_TOKEN).encode(),
        ):
            self.respond(403, {"success": False})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= MAX_BODY:
                raise ValueError
            text = json.loads(self.rfile.read(length))["message"]
            if not isinstance(text, str) or not 0 < len(text.strip()) <= MAX_MESSAGE:
                raise ValueError
        except (ValueError, TypeError, KeyError):
            self.respond(400, {"success": False})
            return
        if not SMTP_TOKEN or not SMTP_CONNECTIONS.acquire(blocking=False):
            self.respond(503, {"success": False})
            return
        try:
            send_reply(text.strip())
        except (OSError, smtplib.SMTPException) as error:
            self.log_error("Mail delivery failed (%s)", type(error).__name__)
            self.respond(502, {"success": False})
        else:
            self.respond(200, {"success": True})
        finally:
            SMTP_CONNECTIONS.release()


if __name__ == "__main__":
    if not REQUEST_TOKEN:
        raise SystemExit("The reply request token is empty.")
    public_https = os.getenv("LETTER_HTTPS") == "1"
    address = "0.0.0.0" if public_https else "127.0.0.1"
    with ReplyServer((address, 906), ReplyHandler) as server:
        if public_https:
            tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            tls.minimum_version = ssl.TLSVersion.TLSv1_2
            tls.load_cert_chain(CREDENTIALS / "tls-cert", CREDENTIALS / "tls-key")
            # Allow the handler's socket timeout to cover incoming TLS handshakes.
            server.socket = tls.wrap_socket(server.socket, server_side=True, do_handshake_on_connect=False)
        server.serve_forever()
