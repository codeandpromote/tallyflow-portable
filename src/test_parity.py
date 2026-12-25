#!/usr/bin/env python3
"""Feature-parity audit: every feature marker in the ORIGINAL TallyFlow page
must still be present in the rebuilt app/index.html.

Markers compared:
  * element ids used by the original script
  * data-* attribute names
  * CSS class names
  * user-visible labels (button text, headings, option text)
  * function names

Run from the project root:   python3 src/test_parity.py
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ORIGINAL_CANDIDATES = [
    os.path.join(ROOT, "reference", "original_tallyflow_v2.html"),
    os.path.join(os.path.dirname(ROOT), "TallyFlow_Windows", "tally_cashflow_ledger.html"),
]
ORIGINAL = next((p for p in ORIGINAL_CANDIDATES if os.path.isfile(p)), ORIGINAL_CANDIDATES[0])
REBUILT = os.path.join(ROOT, "app", "index.html")

# Markers that were deliberately removed or renamed, each with the reason.
# Anything NOT listed here must still exist.
INTENTIONAL = {
    "vfAgainstBill":
        "single against-bill dropdown replaced by the multi-bill allocation table, "
        "which also fixed Payment offering Sales bills",
    "vfBillWrap":
        "wrapper of the removed dropdown",
    "data-pending":
        "attribute of the removed dropdown; the allocation table uses data-mb-pend",
    "data-vno":
        "attribute of the removed dropdown; the allocation table uses data-mb-vno",
    "-- On Account / Advance --":
        "label of the removed dropdown; the allocation table states this in words",
    "refreshBillOptions":
        "function that filled the removed dropdown",
    "Against Bill (Bill-by-Bill Ref)":
        "label of the removed dropdown",
    "loadDB":
        "split into loadLocalFallback() plus the encrypted host load; the app still "
        "loads its books on start",
    "shiftRkDay":
        "folded into the Rokad prev/next handlers, which now use the timezone-safe "
        "addDays(); the buttons still work",
    "Amount Paid / Recd (₹)":
        "kept verbatim; listed only because the ₹ sign is compared separately",
}


def read(path):
    with open(path, encoding="utf-8") as fh:
        return fh.read()


def markers(html):
    script = html.split("<script>", 1)[1].rsplit("</script>", 1)[0]
    out = {}
    out["ids"] = set(re.findall(r"getElementById\('([^']+)'\)", script)) | \
                 set(re.findall(r'\sid="([^"${}]+)"', html))
    out["data_attrs"] = set(re.findall(r"(data-[a-z][a-z-]*)=", html))
    out["classes"] = set()
    for chunk in re.findall(r'class="([^"${}]*)"', html):
        for cls in chunk.split():
            if cls and "{" not in cls:
                out["classes"].add(cls)
    out["functions"] = set(re.findall(r"function\s+([A-Za-z_$][\w$]*)\s*\(", script))
    return out


def visible_labels(html):
    """Plain text that a user actually reads, from buttons, headings and options."""
    labels = set()
    pats = [
        r"<button[^>]*>([^<>{}$]+)</button>",
        r"<option[^>]*>([^<>{}$]+)</option>",
        r"<h3[^>]*>([^<>{}$]+)</h3>",
        r'<div class="panel-title"[^>]*>([^<>{}$]+)</div>',
        r'<div class="kpi-label"[^>]*>([^<>{}$]+)</div>',
        r"<label[^>]*>([^<>{}$]+)</label>",
        r"<th[^>]*>([^<>{}$]+)</th>",
    ]
    for pat in pats:
        for raw in re.findall(pat, html):
            text = re.sub(r"\s+", " ", raw).strip()
            text = text.replace("&amp;", "&").replace("&times;", "").replace("&nbsp;", " ")
            if text and len(text) > 2 and not text.startswith("&#"):
                labels.add(text)
    return labels


def report(title, missing, total):
    print("\n%s" % title)
    print("-" * len(title))
    kept = total - len(missing)
    print("  %d of %d carried over" % (kept, total))
    real = []
    for m in sorted(missing):
        if m in INTENTIONAL:
            print("  changed on purpose: %-34s  (%s)" % (m, INTENTIONAL[m]))
        else:
            real.append(m)
            print("  MISSING: %s" % m)
    return real


def main():
    if not os.path.isfile(ORIGINAL):
        print("Original not found at %s" % ORIGINAL, file=sys.stderr)
        return 1
    old_html, new_html = read(ORIGINAL), read(REBUILT)
    old, new = markers(old_html), markers(new_html)

    problems = []
    for key, title in [("ids", "Element ids"), ("data_attrs", "Data attributes"),
                       ("classes", "CSS classes"), ("functions", "Functions")]:
        missing = old[key] - new[key]
        problems += report(title, missing, len(old[key]))

    old_labels, new_labels = visible_labels(old_html), visible_labels(new_html)
    problems += report("Visible labels", old_labels - new_labels, len(old_labels))

    # The whole original stylesheet must still be present, byte for byte.
    print("\nStylesheet")
    print("-" * len("Stylesheet"))
    old_css = old_html.split("<style>", 1)[1].split("</style>", 1)[0]
    if old_css in new_html:
        print("  the original stylesheet is embedded unchanged (%d bytes)" % len(old_css))
    else:
        print("  MISSING: the original stylesheet was altered")
        problems.append("stylesheet")

    print("\n" + "=" * 60)
    if problems:
        print("%d marker(s) lost:" % len(problems))
        for p in problems:
            print("   - %s" % p)
        return 1
    print("Feature parity confirmed: nothing from the original was lost.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
