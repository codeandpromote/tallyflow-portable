# TallyFlow Portable

Daily ledger and cash flow for small Indian businesses. Runs from a pendrive on
any Windows 10/11 PC — no installation, no administrator rights, no internet.
Password protected, with the books encrypted on the drive.

**[Download the latest TallyFlow.exe →](../../releases/latest)**

---

## Getting the EXE

You do not need a Windows PC or any build tools. GitHub builds it for you.

**Option A — build on demand**
1. Go to the **Actions** tab
2. Pick **Build TallyFlow EXE** → **Run workflow**
3. Wait a couple of minutes, then download the **TallyFlow-onefile** artifact

**Option B — make a release**
```bash
git tag v3.0 && git push origin v3.0
```
The finished `TallyFlow.exe` is attached to the Release automatically.

**Option C — build it yourself** on a Windows PC with Python:
double-click `Build_TallyFlow_EXE.bat`.

Then copy `TallyFlow.exe` onto your pendrive and double-click it. On first run
it asks you to create a master password. **Write it down — the books are
encrypted with it and there is no reset.**

Full instructions, including backups, are in [README.txt](README.txt).

---

## What it does

Gateway dashboard, voucher entry for all six Tally voucher types, Day Book,
Cash & Bank Book, Cash Flow statement, the traditional two-column Rokad/Khata
sheet, party ledgers with bill-by-bill outstanding, an Outstanding register
with ageing, multi-company support, and `.xlsx` / `.pdf` export written from
scratch with no dependencies.

Two things worth calling out:

- **WhatsApp text.** Writes out your pending bills as a message — per party, or
  a whole-business summary — for you to copy and paste. Nothing is ever sent
  automatically, and cash balances stay out of the message unless you tick the
  box.
- **Books Integrity Check.** Re-adds your accounts from scratch and reports
  anything that does not reconcile: unbalanced entries, over-settled bills,
  duplicate voucher numbers, negative cash, orphaned records.

---

## Security

| | |
|---|---|
| Key derivation | PBKDF2-HMAC-SHA256, 300,000 rounds, 32-byte random salt |
| Encryption | HMAC-SHA256 counter mode, encrypt-then-MAC, fresh nonce per save |
| Password storage | never written to disk; only a non-reversible check value |
| Network | binds 127.0.0.1 only, one-time token per launch, no internet access |
| Idle lock | configurable, 15 minutes by default |

Standard library only, so the executable carries no native crypto libraries.

---

## Tests

264 automated tests. All of them run in CI before any EXE is built.

```bash
python src/test_host.py      # password, encryption, backups, recovery
node   src/test_engine.js    # the accounting arithmetic
node   src/test_render.js    # every screen and modal draws correctly
python src/test_parity.py    # nothing lost from the previous version
```

---

## Layout

```
app/index.html                 the built application page
src/tallyflow_host.py          portable host: server, encryption, backups
src/app/*                      application sources, concatenated by build_app.py
src/test_*                     the four test suites
reference/                     the previous version, kept for the parity test
Build_TallyFlow_EXE.bat        build it on your own Windows PC
```

`app/index.html` is generated — edit the parts in `src/app/` and run
`python src/build_app.py`.
