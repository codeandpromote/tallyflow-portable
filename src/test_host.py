#!/usr/bin/env python3
"""Tests for the TallyFlow Portable host: crypto, auth gate and storage.

Run from the project root:   python3 src/test_host.py
"""
import json
import os
import secrets
import shutil
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tallyflow_host as H  # noqa: E402

PASSED = 0
FAILED = []


def ok(cond, msg):
    global PASSED
    if cond:
        PASSED += 1
        print("  PASS  " + msg)
    else:
        FAILED.append(msg)
        print("  FAIL  " + msg)


def section(name):
    print("\n" + name)
    print("-" * len(name))


# --------------------------------------------------------------------------- #
def test_crypto():
    section("Crypto")
    salt = secrets.token_bytes(32)
    k1 = H.derive_keys("hunter2", salt)
    k2 = H.derive_keys("hunter2", salt)
    k3 = H.derive_keys("hunter3", salt)

    ok(k1 == k2, "same password and salt derive the same keys")
    ok(k1 != k3, "a different password derives different keys")
    ok(len(k1[0]) == 32 and len(k1[1]) == 32, "encryption and MAC keys are 32 bytes each")
    ok(H.verifier(k1[1]) not in k1, "the stored verifier is not the key itself")

    samples = [
        "{}",
        '{"a":1}',
        json.dumps({"x": "\u20b9 1,20,000.00 \u2014 Sarvah Polyfab"}, ensure_ascii=False),
        '{"big":"' + "z" * 500_000 + '"}',
    ]
    for payload in samples:
        blob = H.encrypt(payload, k1)
        ok(H.decrypt(blob, k1) == payload, "roundtrip survives %d chars" % len(payload))
        ok(H.decrypt(blob, k3) is None, "wrong key rejected at %d chars" % len(payload))

    uni = json.dumps({"n": "\u20b9 1,85,000.00", "p": "Haldia Polymer \u2014 Pvt. Ltd."}, ensure_ascii=False)
    ok(H.decrypt(H.encrypt(uni, k1), k1) == uni, "rupee sign and em dash survive a roundtrip")

    tampered = bytearray(H.encrypt('{"money":100}', k1))
    tampered[-1] ^= 0x01
    ok(H.decrypt(bytes(tampered), k1) is None, "a flipped ciphertext byte is rejected")

    tampered2 = bytearray(H.encrypt('{"money":100}', k1))
    tampered2[6] ^= 0x01
    ok(H.decrypt(bytes(tampered2), k1) is None, "a flipped nonce is rejected")

    ok(H.decrypt(b"not a tallyflow file", k1) is None, "unrelated bytes are rejected")
    ok(H.decrypt(b"", k1) is None, "an empty file is rejected")
    ok(H.encrypt('{"x":1}', k1) != H.encrypt('{"x":1}', k1), "the same book encrypts differently each save")


# --------------------------------------------------------------------------- #
class Client:
    def __init__(self, base, token):
        self.base, self.token = base, token

    def __call__(self, endpoint, body=None, token=..., raw=False):
        data = body if raw else urllib.parse.urlencode(body or {}).encode()
        req = urllib.request.Request(self.base + endpoint, data=data, method="POST")
        tok = self.token if token is ... else token
        if tok is not None:
            req.add_header("X-TF-Token", tok)
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                return resp.status, json.loads(resp.read().decode())
        except urllib.error.HTTPError as exc:
            return exc.code, json.loads(exc.read().decode())


def test_server():
    tmp = tempfile.mkdtemp(prefix="tfhost_")
    H.DATA_DIR = os.path.join(tmp, "Data")
    H.BACKUP_DIR = os.path.join(H.DATA_DIR, "Backups")
    H.DATA_FILE = os.path.join(H.DATA_DIR, "tallyflow.dat")
    H.PREV_FILE = os.path.join(H.DATA_DIR, "tallyflow.prev.dat")
    H.AUTH_FILE = os.path.join(H.DATA_DIR, "auth.json")
    H.STORE = H.Store()
    H.State.app_bytes = b"<!DOCTYPE html><title>t</title>"

    srv = ThreadingHTTPServer(("127.0.0.1", 0), H.Handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    call = Client("http://127.0.0.1:%d" % srv.server_address[1], H.State.token)

    try:
        section("Access control")
        with urllib.request.urlopen(call.base + "/") as r:
            ok(r.status == 200 and b"DOCTYPE" in r.read(), "GET / serves the app page")
        ok(call("/api/status", token=None)[0] == 403, "an API call with no token is refused")
        ok(call("/api/status", token="deadbeef" * 6)[0] == 403, "an API call with a wrong token is refused")
        ok(call("/api/status")[1]["firstRun"] is True, "a blank drive reports first run")
        ok(call("/api/load")[0] == 401, "books cannot be read before login")
        ok(call("/api/save", b'{"a":1}', raw=True)[0] == 401, "books cannot be written before login")

        section("Password setup and login")
        ok(call("/api/setup", {"password": "abc"})[0] == 400, "a password under 4 characters is refused")
        ok(call("/api/setup", {"password": "Sarvah@2026"})[1]["ok"], "first-run setup is accepted")
        ok(call("/api/status")[1]["unlocked"] is True, "the drive is unlocked straight after setup")
        ok(call("/api/setup", {"password": "other"})[0] == 400, "setup cannot be run a second time")

        section("Storage")
        book = json.dumps({
            "activeCompanyId": "c1",
            "companies": [{"id": "c1", "name": "Sarvah Polyfab"}],
            "parties": [], "vouchers": [{"amount": 84000}],
        }, ensure_ascii=False)
        ok(call("/api/save", book.encode(), raw=True)[1]["ok"], "a save is accepted")
        ok(call("/api/save", b"not json", raw=True)[0] == 400, "a non-JSON payload is refused")
        ok(call("/api/load")[1]["data"] == book, "load returns exactly what was saved")
        disk = open(H.DATA_FILE, "rb").read()
        ok(disk[:5] == b"TFDB2", "the data file carries the encrypted-format header")
        ok(b"Sarvah" not in disk, "a company name is NOT readable inside the data file")
        auth = open(H.AUTH_FILE, "rb").read()
        ok(b"Sarvah@2026" not in auth, "the password is NOT stored in auth.json")

        section("Backups")
        for i in range(4):
            call("/api/save", json.dumps({"n": i, "companies": []}).encode(), raw=True)
        names = os.listdir(H.BACKUP_DIR)
        ok(any(n.startswith("daily_") for n in names), "a daily restore point is written")
        ok(any(n.startswith("auto_") for n in names), "a fine-grained restore point is written")
        ok(len([n for n in names if n.startswith("auto_")]) == 1,
           "rapid saves are throttled to one fine-grained point")
        ok(call("/api/info")[1]["dailyBackups"] >= 1, "info reports the daily restore points")

        section("Lock, login and password change")
        call("/api/lock")
        ok(call("/api/status")[1]["unlocked"] is False, "lock clears the key from memory")
        ok(call("/api/load")[0] == 401, "books cannot be read once locked")
        started = time.time()
        ok(call("/api/login", {"password": "wrong"})[0] == 401, "a wrong password is rejected")
        ok(time.time() - started > 0.5, "a wrong password is slowed down against guessing")
        ok(call("/api/login", {"password": "Sarvah@2026"})[1]["ok"], "the correct password is accepted")
        ok(json.loads(call("/api/load")[1]["data"])["n"] == 3, "books are intact after a lock and login")

        ok(call("/api/changepw", {"old": "nope", "new": "NewPass@1"})[0] == 400,
           "changing the password needs the current one")
        ok(call("/api/changepw", {"old": "Sarvah@2026", "new": "NewPass@1"})[1]["ok"], "the password is changed")
        call("/api/lock")
        ok(call("/api/login", {"password": "Sarvah@2026"})[0] == 401, "the old password stops working")
        ok(call("/api/login", {"password": "NewPass@1"})[1]["ok"], "the new password works")
        ok(json.loads(call("/api/load")[1]["data"])["n"] == 3, "books survived the password change")

        section("Recovery")
        ok(not os.path.isfile(H.PREV_FILE),
           "the stale previous copy is retired after a password change")
        call("/api/save", json.dumps({"n": 90, "companies": []}).encode(), raw=True)
        call("/api/save", json.dumps({"n": 91, "companies": []}).encode(), raw=True)
        ok(os.path.isfile(H.PREV_FILE), "a fresh previous-good copy is kept alongside")
        with open(H.DATA_FILE, "wb") as fh:
            fh.write(b"TFDB2" + b"\x00" * 60)          # simulate a half-written save
        ok(json.loads(call("/api/load")[1]["data"])["n"] == 90,
           "a corrupted data file falls back to the previous good copy")

        ok(call("/api/ping")[1]["ok"], "the heartbeat responds")
    finally:
        srv.shutdown()
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    test_crypto()
    test_server()
    print("\n" + "=" * 52)
    if FAILED:
        print("%d passed, %d FAILED" % (PASSED, len(FAILED)))
        for f in FAILED:
            print("   - " + f)
        sys.exit(1)
    print("All %d host tests passed." % PASSED)
