#!/usr/bin/env python3
"""
TallyFlow Portable - host process
=================================

Portable Windows launcher for the TallyFlow ledger app. Runs straight from a
pendrive, needs no installation and no administrator rights.

What it does
------------
* Serves the TallyFlow page over a loopback-only HTTP server (127.0.0.1, random
  port). A real http:// origin - instead of file:// - is what makes the
  clipboard work for the WhatsApp feature and gives us proper file storage.
* Keeps every book in  Data/tallyflow.dat  beside the EXE, encrypted with a key
  derived from the master password. Nothing readable is left on the drive.
* Native Save/Open dialogs, so backups can be written anywhere on the host PC
  and restored from anywhere.
* Keeps rolling automatic backups of the last 30 saves.

Security notes
--------------
* Key derivation : PBKDF2-HMAC-SHA256, 300,000 iterations, 32-byte random salt.
  64 bytes are derived and split into an encryption key and a MAC key.
* Encryption     : HMAC-SHA256 used as a counter-mode stream cipher
  (keystream block i = HMAC(k_enc, nonce || i)), then encrypt-then-MAC with
  HMAC-SHA256 over nonce||ciphertext. Standard constructions, stdlib only, so
  the frozen EXE stays small and carries no native crypto libraries.
* The password and the derived key are never written to disk. auth.json holds
  only the salt and a verifier value, from which the key cannot be recovered.
* Every API call must present the random token minted for this launch, so no
  other program or web page on the PC can talk to the server.

Only the Python standard library is used. PyInstaller is needed once, on the
machine that builds the EXE - never on the machines that run it.
"""

import base64
import hashlib
import hmac
import json
import os
import queue
import secrets
import socket
import subprocess
import sys
import threading
import time
import urllib.parse
import urllib.request
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

# --------------------------------------------------------------------------- #
# Constants
# --------------------------------------------------------------------------- #

APP_NAME = "TallyFlow Portable"
VERSION = "3.0"

PBKDF2_ITERS = 300_000
MAGIC = b"TFDB2"
NONCE_LEN = 16
TAG_LEN = 32

MAX_AUTO_BACKUPS = 30          # fine-grained recent restore points
MAX_DAILY_BACKUPS = 60         # one snapshot per calendar day
AUTO_BACKUP_INTERVAL = 300     # seconds between fine-grained restore points
HEARTBEAT_GRACE = 120      # seconds to wait for the browser's first ping
HEARTBEAT_TIMEOUT = 25     # seconds without a ping before we assume it closed
MAX_BODY = 96 * 1024 * 1024

# --------------------------------------------------------------------------- #
# Paths - always beside the executable, never inside the PyInstaller bundle
# --------------------------------------------------------------------------- #

if getattr(sys, "frozen", False):
    BASE_DIR = os.path.dirname(sys.executable)
    BUNDLE_DIR = getattr(sys, "_MEIPASS", BASE_DIR)
else:
    BASE_DIR = os.path.dirname(os.path.abspath(__file__))
    BUNDLE_DIR = os.path.abspath(os.path.join(BASE_DIR, "..", "app"))

DATA_DIR = os.path.join(BASE_DIR, "Data")
BACKUP_DIR = os.path.join(DATA_DIR, "Backups")
DATA_FILE = os.path.join(DATA_DIR, "tallyflow.dat")
PREV_FILE = os.path.join(DATA_DIR, "tallyflow.prev.dat")
AUTH_FILE = os.path.join(DATA_DIR, "auth.json")
SESSION_FILE = os.path.join(DATA_DIR, ".session")


def app_html_path() -> str:
    """Locate index.html, whether frozen into the EXE or sitting in app/."""
    for candidate in (
        os.path.join(BUNDLE_DIR, "index.html"),
        os.path.join(BASE_DIR, "app", "index.html"),
        os.path.join(BASE_DIR, "index.html"),
    ):
        if os.path.isfile(candidate):
            return candidate
    raise FileNotFoundError("index.html not found - rebuild with Build_TallyFlow_EXE.bat")


# --------------------------------------------------------------------------- #
# Crypto
# --------------------------------------------------------------------------- #

def derive_keys(password: str, salt: bytes, iters: int = PBKDF2_ITERS):
    """Return (k_enc, k_mac) derived from the master password."""
    full = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iters, dklen=64)
    return full[:32], full[32:]


def verifier(k_mac: bytes) -> bytes:
    """A value we can store to check a password without storing the key."""
    return hmac.new(k_mac, b"TallyFlow-verify-v1", hashlib.sha256).digest()


def _keystream(k_enc: bytes, nonce: bytes, nbytes: int) -> bytes:
    out = bytearray()
    counter = 0
    while len(out) < nbytes:
        out += hmac.new(k_enc, nonce + counter.to_bytes(4, "big"), hashlib.sha256).digest()
        counter += 1
    return bytes(out[:nbytes])


def _xor(data: bytes, stream: bytes) -> bytes:
    if not data:
        return b""
    n = len(data)
    return (int.from_bytes(data, "big") ^ int.from_bytes(stream[:n], "big")).to_bytes(n, "big")


def encrypt(plaintext: str, keys) -> bytes:
    """MAGIC || nonce || tag || ciphertext  (encrypt-then-MAC)."""
    k_enc, k_mac = keys
    data = plaintext.encode("utf-8")
    nonce = secrets.token_bytes(NONCE_LEN)
    cipher = _xor(data, _keystream(k_enc, nonce, len(data)))
    tag = hmac.new(k_mac, nonce + cipher, hashlib.sha256).digest()
    return MAGIC + nonce + tag + cipher


def decrypt(blob: bytes, keys):
    """Return the plaintext, or None if the key is wrong or the file was altered."""
    try:
        k_enc, k_mac = keys
        head = len(MAGIC) + NONCE_LEN + TAG_LEN
        if not blob or len(blob) < head or blob[: len(MAGIC)] != MAGIC:
            return None
        nonce = blob[len(MAGIC): len(MAGIC) + NONCE_LEN]
        tag = blob[len(MAGIC) + NONCE_LEN: head]
        cipher = blob[head:]
        if not hmac.compare_digest(tag, hmac.new(k_mac, nonce + cipher, hashlib.sha256).digest()):
            return None
        return _xor(cipher, _keystream(k_enc, nonce, len(cipher))).decode("utf-8")
    except Exception:
        return None


# --------------------------------------------------------------------------- #
# Store
# --------------------------------------------------------------------------- #

class Store:
    """Owns the encrypted data file, the auth file and the rolling backups."""

    def __init__(self):
        self.keys = None            # None => locked
        self._mutex = threading.RLock()
        self._last_auto = 0.0
        os.makedirs(DATA_DIR, exist_ok=True)
        os.makedirs(BACKUP_DIR, exist_ok=True)

    # -- auth ------------------------------------------------------------- #
    @property
    def first_run(self) -> bool:
        return not os.path.isfile(AUTH_FILE)

    @property
    def unlocked(self) -> bool:
        return self.keys is not None

    def read_auth(self):
        with open(AUTH_FILE, "r", encoding="utf-8") as fh:
            meta = json.load(fh)
        return (
            base64.b64decode(meta["salt"]),
            base64.b64decode(meta["verifier"]),
            int(meta.get("iter", PBKDF2_ITERS)),
        )

    def write_auth(self, salt: bytes, k_mac: bytes):
        meta = {
            "v": 2,
            "kdf": "pbkdf2-sha256",
            "iter": PBKDF2_ITERS,
            "salt": base64.b64encode(salt).decode("ascii"),
            "verifier": base64.b64encode(verifier(k_mac)).decode("ascii"),
            "created": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        }
        tmp = AUTH_FILE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(meta, fh, indent=2)
        os.replace(tmp, AUTH_FILE)

    def setup(self, password: str):
        if not self.first_run:
            return False, "A password is already set on this drive."
        if not password or len(password) < 4:
            return False, "Password must be at least 4 characters."
        salt = secrets.token_bytes(32)
        keys = derive_keys(password, salt)
        self.write_auth(salt, keys[1])
        self.keys = keys
        return True, None

    def login(self, password: str):
        if self.first_run:
            return False, "No password has been set yet."
        try:
            salt, want, iters = self.read_auth()
        except Exception:
            return False, "The password file is damaged. Restore a backup."
        keys = derive_keys(password or "", salt, iters)
        if not hmac.compare_digest(verifier(keys[1]), want):
            time.sleep(0.6)                     # slow down guessing
            return False, "Wrong password."
        self.keys = keys
        return True, None

    def lock(self):
        self.keys = None

    def change_password(self, old_pw: str, new_pw: str):
        if not self.unlocked:
            return False, "Locked."
        if not new_pw or len(new_pw) < 4:
            return False, "New password must be at least 4 characters."
        try:
            salt, want, iters = self.read_auth()
        except Exception:
            return False, "The password file is damaged."
        if not hmac.compare_digest(verifier(derive_keys(old_pw or "", salt, iters)[1]), want):
            time.sleep(0.6)
            return False, "Current password is wrong."

        plain = self.load() or ""               # decrypt under the old key first
        new_salt = secrets.token_bytes(32)
        new_keys = derive_keys(new_pw, new_salt)
        self.write_auth(new_salt, new_keys[1])
        self.keys = new_keys
        if plain:
            self.save(plain)                    # rewrite under the new key
        # The previous-good copy is still sealed with the old key and could
        # never be opened again, so retire it rather than keep dead weight.
        # This has to come after the re-save, which would otherwise recreate it.
        try:
            if os.path.isfile(PREV_FILE):
                os.remove(PREV_FILE)
        except OSError:
            pass
        return True, None

    # -- data ------------------------------------------------------------- #
    def load(self):
        with self._mutex:
            if not self.unlocked or not os.path.isfile(DATA_FILE):
                return None
            with open(DATA_FILE, "rb") as fh:
                plain = decrypt(fh.read(), self.keys)
            if plain is None and os.path.isfile(PREV_FILE):
                with open(PREV_FILE, "rb") as fh:          # fall back to last good
                    plain = decrypt(fh.read(), self.keys)
            return plain

    def save(self, payload: str):
        with self._mutex:
            blob = encrypt(payload, self.keys)
            tmp = DATA_FILE + ".tmp"
            with open(tmp, "wb") as fh:
                fh.write(blob)
                fh.flush()
                os.fsync(fh.fileno())           # pendrives get yanked out
            if os.path.isfile(DATA_FILE):
                try:
                    with open(DATA_FILE, "rb") as src, open(PREV_FILE, "wb") as dst:
                        dst.write(src.read())
                except Exception:
                    pass
            os.replace(tmp, DATA_FILE)
            self._rolling_backup(blob)

    def _rolling_backup(self, blob: bytes):
        """Two kinds of restore point, so history is useful rather than just recent.

        daily_<date>  - rewritten through the day, giving one point per day.
        auto_<stamp>  - a finer-grained point, at most one every few minutes, so
                        a busy afternoon cannot flush the older ones away.
        """
        now = datetime.now()
        try:
            with open(os.path.join(BACKUP_DIR, "daily_%s.tfbak" % now.strftime("%Y%m%d")), "wb") as fh:
                fh.write(blob)
            self._prune("daily_", MAX_DAILY_BACKUPS)
        except Exception:
            pass

        try:
            if time.time() - self._last_auto < AUTO_BACKUP_INTERVAL:
                return
            self._last_auto = time.time()
            stamp = now.strftime("%Y%m%d_%H%M%S_") + "%03d" % (now.microsecond // 1000)
            with open(os.path.join(BACKUP_DIR, "auto_%s.tfbak" % stamp), "wb") as fh:
                fh.write(blob)
            self._prune("auto_", MAX_AUTO_BACKUPS)
        except Exception:
            pass

    @staticmethod
    def _prune(prefix: str, keep: int):
        try:
            found = sorted(f for f in os.listdir(BACKUP_DIR)
                           if f.startswith(prefix) and f.endswith(".tfbak"))
            for stale in found[:-keep]:
                try:
                    os.remove(os.path.join(BACKUP_DIR, stale))
                except OSError:
                    pass
        except Exception:
            pass

    def info(self):
        size = os.path.getsize(DATA_FILE) if os.path.isfile(DATA_FILE) else 0
        try:
            names = os.listdir(BACKUP_DIR)
            autos = len([f for f in names if f.startswith("auto_")])
            dailies = len([f for f in names if f.startswith("daily_")])
        except OSError:
            autos = dailies = 0
        return {
            "version": VERSION,
            "dataFile": DATA_FILE,
            "backupDir": BACKUP_DIR,
            "dataSize": size,
            "autoBackups": autos,
            "dailyBackups": dailies,
        }


STORE = Store()


# --------------------------------------------------------------------------- #
# Native file dialogs
#
# tkinter is not thread-safe, so dialogs are queued here and run on the main
# thread. Server threads post a request and block until the answer comes back.
# --------------------------------------------------------------------------- #

class DialogBroker:
    def __init__(self):
        self.requests = queue.Queue()
        self.available = True

    def ask(self, kind: str, **kwargs):
        if not self.available:
            return None
        done = threading.Event()
        slot = {}
        self.requests.put((kind, kwargs, slot, done))
        done.wait(timeout=600)
        return slot.get("result")

    # ---- runs on the main thread only -------------------------------------
    def pump(self, root):
        try:
            while True:
                kind, kwargs, slot, done = self.requests.get_nowait()
                try:
                    slot["result"] = self._run(root, kind, kwargs)
                except Exception:
                    slot["result"] = None
                finally:
                    done.set()
        except queue.Empty:
            pass
        root.after(120, lambda: self.pump(root))

    @staticmethod
    def _run(root, kind, kwargs):
        from tkinter import filedialog
        root.deiconify()
        root.withdraw()
        root.attributes("-topmost", True)
        try:
            if kind == "save":
                return filedialog.asksaveasfilename(
                    parent=root,
                    title="Save TallyFlow backup",
                    initialfile=kwargs.get("name", "TallyFlow_Backup"),
                    defaultextension=kwargs.get("ext", ".tfbak"),
                    filetypes=kwargs.get("types", []),
                ) or None
            if kind == "open":
                return filedialog.askopenfilename(
                    parent=root,
                    title="Restore TallyFlow backup",
                    filetypes=kwargs.get("types", []),
                ) or None
        finally:
            try:
                root.attributes("-topmost", False)
            except Exception:
                pass
        return None


DIALOGS = DialogBroker()


# --------------------------------------------------------------------------- #
# HTTP server
# --------------------------------------------------------------------------- #

class State:
    token = secrets.token_hex(24)
    last_ping = 0.0
    started = time.time()
    shutdown = threading.Event()
    app_bytes = b""


def json_bytes(obj) -> bytes:
    return json.dumps(obj, ensure_ascii=False).encode("utf-8")


class Handler(BaseHTTPRequestHandler):
    server_version = "TallyFlow/" + VERSION
    protocol_version = "HTTP/1.1"

    # keep the console quiet (and stderr may be None when frozen --windowed)
    def log_message(self, fmt, *args):
        pass

    # -- plumbing ----------------------------------------------------------- #
    def _send(self, code: int, ctype: str, body: bytes):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store, must-revalidate")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()
        if body:
            self.wfile.write(body)

    def _json(self, obj, code: int = 200):
        self._send(code, "application/json; charset=utf-8", json_bytes(obj))

    def _body(self) -> bytes:
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            return b""
        if length <= 0 or length > MAX_BODY:
            return b""
        return self.rfile.read(length)

    def _authorised(self) -> bool:
        # Header is the normal path. The query string is accepted too, because
        # sendBeacon() cannot set headers and that is how the page flushes its
        # last save while the window is closing.
        if hmac.compare_digest(self.headers.get("X-TF-Token", ""), State.token):
            return True
        qs = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        return hmac.compare_digest(qs.get("t", [""])[0], State.token)

    # -- routing ------------------------------------------------------------ #
    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path
        if path in ("/", "/index.html"):
            self._send(200, "text/html; charset=utf-8", State.app_bytes)
            return
        if path == "/favicon.ico":
            self._send(204, "image/x-icon", b"")
            return
        self._json({"ok": False, "error": "not found"}, 404)

    def do_POST(self):
        path = urllib.parse.urlparse(self.path).path
        if not path.startswith("/api/"):
            self._json({"ok": False, "error": "not found"}, 404)
            return
        if not self._authorised():
            self._json({"ok": False, "error": "bad session token"}, 403)
            return

        raw = self._body()
        route = path[5:]

        try:
            handler = getattr(self, "api_" + route.replace("/", "_"), None)
            if handler is None:
                self._json({"ok": False, "error": "unknown endpoint"}, 404)
                return
            handler(raw)
        except Exception as exc:                       # never kill the server
            self._json({"ok": False, "error": str(exc)}, 500)

    # -- helpers ------------------------------------------------------------ #
    @staticmethod
    def form(raw: bytes, key: str):
        parsed = urllib.parse.parse_qs(raw.decode("utf-8", "replace"), keep_blank_values=True)
        vals = parsed.get(key)
        return vals[0] if vals else None

    # -- endpoints ---------------------------------------------------------- #
    def api_ping(self, raw):
        State.last_ping = time.time()
        self._json({"ok": True})

    def api_status(self, raw):
        self._json({
            "ok": True,
            "firstRun": STORE.first_run,
            "unlocked": STORE.unlocked,
            "version": VERSION,
        })

    def api_setup(self, raw):
        ok, err = STORE.setup(self.form(raw, "password") or "")
        self._json({"ok": ok, "error": err}, 200 if ok else 400)

    def api_login(self, raw):
        ok, err = STORE.login(self.form(raw, "password") or "")
        self._json({"ok": ok, "error": err}, 200 if ok else 401)

    def api_lock(self, raw):
        STORE.lock()
        self._json({"ok": True})

    def api_changepw(self, raw):
        ok, err = STORE.change_password(self.form(raw, "old") or "", self.form(raw, "new") or "")
        self._json({"ok": ok, "error": err}, 200 if ok else 400)

    def api_load(self, raw):
        if not STORE.unlocked:
            self._json({"ok": False, "error": "Locked."}, 401)
            return
        self._json({"ok": True, "data": STORE.load()})

    def api_save(self, raw):
        if not STORE.unlocked:
            self._json({"ok": False, "error": "Locked."}, 401)
            return
        payload = raw.decode("utf-8", "replace")
        if not payload.startswith("{"):
            self._json({"ok": False, "error": "Bad payload."}, 400)
            return
        STORE.save(payload)
        self._json({"ok": True})

    def api_info(self, raw):
        data = {"ok": True}
        data.update(STORE.info())
        self._json(data)

    def api_reveal(self, raw):
        try:
            if os.name == "nt":
                os.startfile(DATA_DIR)                      # noqa: S606
            elif sys.platform == "darwin":
                subprocess.Popen(["open", DATA_DIR])
            else:
                subprocess.Popen(["xdg-open", DATA_DIR])
        except Exception:
            pass
        self._json({"ok": True})

    def api_exit(self, raw):
        self._json({"ok": True})
        State.shutdown.set()

    # -- backup / restore --------------------------------------------------- #
    def api_backup(self, raw):
        if not STORE.unlocked:
            self._json({"ok": False, "error": "Locked."}, 401)
            return
        mode = self.form(raw, "mode") or "encrypted"
        payload = self.form(raw, "payload") or STORE.load() or ""
        plain = mode == "plain"

        stamp = datetime.now().strftime("%Y%m%d_%H%M")
        name = "TallyFlow_Backup_" + stamp + (".json" if plain else ".tfbak")
        types = ([("TallyFlow plain backup", "*.json"), ("All files", "*.*")] if plain
                 else [("TallyFlow encrypted backup", "*.tfbak"), ("All files", "*.*")])

        chosen = DIALOGS.ask("save", name=name, ext=".json" if plain else ".tfbak", types=types)
        if not chosen:
            self._json({"ok": False, "cancelled": True})
            return

        if plain:
            with open(chosen, "w", encoding="utf-8") as fh:
                fh.write(payload)
        else:
            with open(chosen, "wb") as fh:
                fh.write(encrypt(payload, STORE.keys))
        self._json({"ok": True, "path": chosen})

    def api_restore(self, raw):
        if not STORE.unlocked:
            self._json({"ok": False, "error": "Locked."}, 401)
            return

        chosen = self.form(raw, "path") or DIALOGS.ask("open", types=[
            ("TallyFlow backups", "*.tfbak *.json"),
            ("Encrypted backup", "*.tfbak"),
            ("Plain JSON backup", "*.json"),
            ("All files", "*.*"),
        ])
        if not chosen:
            self._json({"ok": False, "cancelled": True})
            return

        with open(chosen, "rb") as fh:
            blob = fh.read()

        text = None
        stripped = blob.lstrip(b"\xef\xbb\xbf")
        if stripped[:1] == b"{":
            text = stripped.decode("utf-8", "replace")
        else:
            text = decrypt(blob, STORE.keys)                    # this drive's key
            if text is None:
                other = self.form(raw, "password")
                if other:
                    try:
                        salt, _want, iters = STORE.read_auth()
                        text = decrypt(blob, derive_keys(other, salt, iters))
                    except Exception:
                        text = None
                if text is None:
                    self._json({"ok": False, "needPassword": True, "path": chosen})
                    return

        if not text or not text.lstrip().startswith("{"):
            self._json({"ok": False, "error": "That file is not a TallyFlow backup."}, 400)
            return
        self._json({"ok": True, "data": text, "path": chosen})


# --------------------------------------------------------------------------- #
# Browser launch and lifecycle
# --------------------------------------------------------------------------- #

def find_browser():
    pf = os.environ.get("ProgramFiles", r"C:\Program Files")
    pf86 = os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")
    for exe in (
        os.path.join(pf86, r"Microsoft\Edge\Application\msedge.exe"),
        os.path.join(pf, r"Microsoft\Edge\Application\msedge.exe"),
        os.path.join(pf86, r"Google\Chrome\Application\chrome.exe"),
        os.path.join(pf, r"Google\Chrome\Application\chrome.exe"),
    ):
        if os.path.isfile(exe):
            return exe
    return None


def launch_browser(url: str):
    exe = find_browser()
    if exe:
        try:
            subprocess.Popen([exe, "--app=" + url, "--no-first-run", "--window-size=1280,860"])
            return True
        except Exception:
            pass
    try:
        import webbrowser
        webbrowser.open(url)
        return True
    except Exception:
        return False


def already_running():
    """If another copy is live on this drive, reopen its window instead."""
    try:
        if not os.path.isfile(SESSION_FILE):
            return None
        with open(SESSION_FILE, "r", encoding="utf-8") as fh:
            url = fh.read().strip()
        if not url.startswith("http://127.0.0.1:"):
            return None
        token = urllib.parse.parse_qs(urllib.parse.urlparse(url).query).get("t", [""])[0]
        req = urllib.request.Request(url.split("?")[0] + "api/ping", data=b"", method="POST")
        req.add_header("X-TF-Token", token)
        with urllib.request.urlopen(req, timeout=1.5) as resp:
            if resp.status == 200:
                return url
    except Exception:
        return None
    return None


def watchdog():
    """Quit once the browser window stops checking in."""
    while not State.shutdown.wait(3):
        if State.last_ping == 0.0:
            if time.time() - State.started > HEARTBEAT_GRACE:
                State.shutdown.set()
                return
        elif time.time() - State.last_ping > HEARTBEAT_TIMEOUT:
            State.shutdown.set()
            return


def fatal(message: str):
    try:
        import tkinter
        from tkinter import messagebox
        root = tkinter.Tk()
        root.withdraw()
        messagebox.showerror(APP_NAME, message)
        root.destroy()
    except Exception:
        if sys.stderr:
            print(message, file=sys.stderr)


def main() -> int:
    existing = already_running()
    if existing:
        launch_browser(existing)
        return 0

    try:
        with open(app_html_path(), "rb") as fh:
            State.app_bytes = fh.read()
    except Exception as exc:
        fatal("The application page could not be loaded.\n\n%s" % exc)
        return 1

    httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    httpd.daemon_threads = True
    port = httpd.server_address[1]
    url = "http://127.0.0.1:%d/?t=%s" % (port, State.token)

    try:
        with open(SESSION_FILE, "w", encoding="utf-8") as fh:
            fh.write(url)
    except Exception:
        pass

    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    threading.Thread(target=watchdog, daemon=True).start()

    if not launch_browser(url):
        fatal("Could not open a browser automatically.\n\nOpen this address manually:\n" + url)

    # Main thread hosts tkinter so native dialogs have somewhere to run.
    root = None
    try:
        import tkinter
        root = tkinter.Tk()
        root.withdraw()
        root.title(APP_NAME)
        DIALOGS.pump(root)

        def poll():
            if State.shutdown.is_set():
                root.quit()
            else:
                root.after(300, poll)

        root.after(300, poll)
        root.mainloop()
    except Exception:
        DIALOGS.available = False          # no GUI toolkit: fall back to waiting
        State.shutdown.wait()
    finally:
        try:
            httpd.shutdown()
        except Exception:
            pass
        STORE.lock()
        try:
            os.remove(SESSION_FILE)
        except OSError:
            pass
        if root is not None:
            try:
                root.destroy()
            except Exception:
                pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
