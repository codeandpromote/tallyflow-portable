#!/usr/bin/env python3
"""Concatenate the app sources in src/app/ into the single app/index.html
that gets embedded in TallyFlow.exe.

Run from the project root:   python3 src/build_app.py
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PARTS = os.path.join(ROOT, "src", "app")
OUT = os.path.join(ROOT, "app", "index.html")

CSS_PARTS = ["01_style.css", "02_style_extra.css"]
BODY_PART = "03_body.html"
JS_PARTS = [
    "10_core.js",
    "11_auth.js",
    "20_gateway.js",
    "21_voucher.js",
    "22_registers.js",
    "23_rokad.js",
    "24_parties.js",
    "25_master.js",
    "30_modals.js",
    "40_export.js",
    "50_whatsapp.js",
    "60_boot.js",
]

HEAD = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>TallyFlow — Daily Ledger &amp; Cash Flow</title>
<style>
"""


def read(name):
    with open(os.path.join(PARTS, name), encoding="utf-8") as fh:
        return fh.read()


def main():
    missing = [p for p in CSS_PARTS + [BODY_PART] + JS_PARTS
               if not os.path.isfile(os.path.join(PARTS, p))]
    if missing:
        print("Missing source parts: " + ", ".join(missing), file=sys.stderr)
        return 1

    chunks = [HEAD]
    chunks += [read(p) for p in CSS_PARTS]
    chunks.append("</style>\n</head>\n")
    chunks.append(read(BODY_PART))
    chunks.append("\n<script>\n")
    for part in JS_PARTS:
        chunks.append("\n/* ---------- %s ---------- */\n" % part)
        chunks.append(read(part))
    chunks.append("\n</script>\n</body>\n</html>\n")

    html = "".join(chunks)

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fh:
        fh.write(html)

    # Cheap structural sanity checks.
    problems = []
    for tag in ("<html", "</html>", "<head>", "</head>", "<body>", "</body>", "<style>", "</style>"):
        if html.count(tag) != 1:
            problems.append("expected exactly one %s (found %d)" % (tag, html.count(tag)))
    if html.count("<script>") != 1 or html.count("</script>") != 1:
        problems.append("expected exactly one script block")
    # A stray </script> inside a JS string would end the block early.
    body_js = html.split("<script>", 1)[1].rsplit("</script>", 1)[0]
    if "</script" in body_js:
        problems.append("a literal </script> appears inside the JavaScript")

    # The script is inline. A Content-Security-Policy without
    # script-src 'unsafe-inline' silently blocks the whole application and
    # leaves a dead page that still looks like a login screen. This shipped
    # once; never again.
    csp = re.search(r'http-equiv="Content-Security-Policy"[^>]*content="([^"]*)"', html)
    if csp:
        policy = csp.group(1)
        script_src = re.search(r"script-src ([^;]*)", policy)
        allowed = script_src.group(1) if script_src else re.search(r"default-src ([^;]*)", policy)
        allowed = allowed if isinstance(allowed, str) else (allowed.group(1) if allowed else "")
        if "'unsafe-inline'" not in allowed:
            problems.append(
                "the Content-Security-Policy would block the inline script "
                "(needs script-src 'unsafe-inline')")

    # Author rules that set `display` beat the browser's [hidden] rule, so
    # every element the lock screen hides would stay on screen without this.
    if not re.search(r"\[hidden\]\s*\{[^}]*display:\s*none\s*!important", html):
        problems.append("the [hidden] { display: none !important } guard is missing")

    hidden_classes = set()
    for cls in re.findall(r'class="([^"]*)"\s+id="[^"]*"\s+hidden', html):
        hidden_classes.update(cls.split())
    for cls in sorted(hidden_classes):
        rule = re.search(r"\.%s\s*\{([^}]*)\}" % re.escape(cls), html)
        if rule and "display:" in rule.group(1):
            print("  note: .%s sets display, so it relies on the [hidden] guard" % cls)

    print("Wrote %s" % OUT)
    print("  %d bytes, %d lines" % (len(html.encode("utf-8")), html.count("\n") + 1))
    if problems:
        for p in problems:
            print("  PROBLEM: " + p, file=sys.stderr)
        return 1
    print("  structure OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
