===============================================================================
  TallyFlow Portable 3.0
  Daily Ledger & Cash Flow - runs from a pendrive, password protected
===============================================================================

WHAT THIS IS
------------
The same TallyFlow you already use - every screen, every button, every report -
turned into a single Windows program that runs straight off a pendrive.

What is new:

  * A master password. Nothing opens without it.
  * Your books are encrypted on the drive. If the pendrive is lost, the
    ledgers cannot be read by whoever finds it.
  * Backup and restore to anywhere on the PC, with a normal Windows
    Save / Open window.
  * A WhatsApp button that writes out your pending bills as a message you
    can copy and paste into a chat.
  * An Outstanding screen listing every unpaid bill with its age.
  * A Books Integrity Check that re-adds your accounts and tells you if
    anything does not reconcile.
  * The date, cash-reconciliation and bill-tracking faults in the old
    version are fixed. They are listed at the end of this file.


-------------------------------------------------------------------------------
PART 1 - BUILDING IT (done once, on any Windows PC with Python)
-------------------------------------------------------------------------------

1. Install Python if the PC does not have it:
       https://www.python.org/downloads/
   On the first screen of the installer, TICK "Add python.exe to PATH".

2. Double-click  Build_TallyFlow_EXE.bat

   It installs the one tool it needs, runs its own self-tests, then asks
   whether you want a single EXE or a faster-starting folder. Press Enter
   for the single EXE.

3. When it finishes you get  dist\TallyFlow.exe

4. Copy TallyFlow.exe onto your pendrive. That is the whole program.

The pendrive does NOT need Python. The EXE runs on any Windows 10 or 11 PC
on its own.


-------------------------------------------------------------------------------
PART 2 - USING IT
-------------------------------------------------------------------------------

FIRST TIME
  Double-click TallyFlow.exe. It asks you to create a master password.

  *** WRITE THE PASSWORD DOWN AND KEEP IT SOMEWHERE SAFE. ***
  Your books are encrypted with it. There is no reset, no recovery and no
  back door. If you forget it, the only way back is a backup file.

  If you already have books from the old version, export a JSON backup from
  it first, then on this first screen choose
  "Restore From a Backup File Instead".

EVERY TIME AFTER
  Double-click TallyFlow.exe, type the password, and you are in.

WHERE YOUR DATA LIVES
  A folder called  Data  appears next to TallyFlow.exe:

      Data\tallyflow.dat        your books, encrypted
      Data\tallyflow.prev.dat   the previous save, in case of a bad write
      Data\auth.json            the password check (NOT the password itself)
      Data\Backups\             automatic restore points

  Everything travels with the pendrive. Nothing is left behind on the PC.

CLOSING
  Just close the window. Saving is automatic - the top bar shows "Saved".
  The program shuts itself down a few seconds after the window closes.


-------------------------------------------------------------------------------
PART 3 - BACKUPS (please read this bit)
-------------------------------------------------------------------------------

Pendrives fail. Keep a backup somewhere else.

AUTOMATIC (nothing to do)
  Every save writes a restore point into Data\Backups:
    - one per day, the last 60 days
    - one every few minutes while you work, the last 30
  These are on the same pendrive, so they protect you from a mistake,
  not from losing the drive.

MANUAL (do this weekly)
  Backup / Export  ->  "Save Encrypted Backup (.tfbak)"
  Choose the PC's hard disk, another pendrive, or a network folder.
  The file is encrypted with your master password.

  There is also "Save Readable Backup (.json)". That one is PLAIN TEXT -
  anybody who opens it can read every ledger. It exists because it can
  always be recovered, even without the password. Keep it somewhere private.

RESTORING
  Backup / Export  ->  "Choose a Backup File to Restore..."
  Works with both .tfbak and .json, and on any PC. If the backup came from
  a different drive with a different password, it asks for that password.
  Restoring REPLACES everything currently on the drive, and it asks you to
  confirm first and tells you what is in the file.


-------------------------------------------------------------------------------
PART 4 - THE WHATSAPP MESSAGE
-------------------------------------------------------------------------------

Nothing is ever sent automatically. The program only writes the text; you
copy it and paste it into WhatsApp yourself.

FOR ONE PARTY
  Party Ledgers -> pick the party -> WhatsApp
  Writes a reminder listing each pending bill, its number, its date, how
  many days old it is, and the total outstanding. If you owe them instead,
  it writes a payment advice rather than a demand.

FOR THE WHOLE BUSINESS
  The "WhatsApp Summary" button in the top bar, or Alt+W.
  Writes how many bills are pending, grouped party by party, split into
  money to collect and money to pay, with the 30- and 60-day totals.

  Two tick-boxes:
    "Only bills over 30 days"        - just the chasing list
    "Include cash & bank balances"   - OFF by default, because that is
                                       internal information you would not
                                       want to paste into a customer chat.

You can edit the text before copying it. Set your phone number and sign-off
once in Master Control (F10) -> Security & Storage, and they appear at the
bottom of every message.


-------------------------------------------------------------------------------
PART 5 - KEYBOARD
-------------------------------------------------------------------------------
  F3   Company               F8   Sales
  F4   Contra                F9   Purchase
  F5   Payment               F10  Master Control
  F6   Money Received        Alt+E  Backup / Export
  F7   Journal               Alt+W  WhatsApp message

  Alt+D Day Book      Alt+C Cash Book    Alt+F Cash Flow
  Alt+R Rokad Sheet   Alt+L Ledgers      Alt+O Outstanding

  Ctrl+L Lock now     Ctrl+P Print       Esc  Close the open window


-------------------------------------------------------------------------------
PART 6 - SECURITY, PLAINLY
-------------------------------------------------------------------------------
  * The password is turned into a key with PBKDF2-SHA256 at 300,000
    rounds, so guessing it is slow.
  * The books are encrypted and signed, so a damaged or tampered file is
    refused rather than read as nonsense.
  * The password itself is never written to the drive. auth.json holds
    only a check value that the password cannot be worked back out of.
  * The program talks to itself on 127.0.0.1 - your own PC only. Nothing
    goes to the internet, ever. It also carries a one-time key per launch
    so no other program on the PC can reach it.
  * Auto-lock after idle is set in Master Control (F10). Default 15
    minutes; set it to 0 to switch it off.
  * Change the password any time in Master Control. Backups you already
    saved keep the password they were made with.

  What this does NOT protect against: somebody watching you type, or
  malware already running on the PC with your password.


-------------------------------------------------------------------------------
PART 7 - WHAT WAS WRONG BEFORE, AND IS NOW FIXED
-------------------------------------------------------------------------------
  1. The date was frozen at 16-Dec-2026. It now follows the real calendar,
     so bill ageing and "today" are correct.
  2. The day arrows were broken in Indian time. "Next day" did nothing and
     "previous day" jumped back two. Every date calculation is now local.
  3. Today's entries never appeared on the 7-day chart, for the same reason.
  4. The Rokad sheet subtracted bank payments from cash in hand, even
     though no cash had moved, so the closing cash was wrong. Bank payments
     are now listed separately as a memo and the sheet reconciles exactly.
  5. Deleting a voucher made the next one reuse its number. Numbering now
     continues past the highest number used, and duplicates are flagged.
  6. Changing the voucher type while editing silently threw the edit away.
     It now keeps it.
  7. The company box on a Sales voucher switched the whole program to that
     company behind your back. It now retargets only that one entry.
  8. Payment vouchers offered Sales bills to settle. Money received now
     settles sales bills, payments settle purchase bills, and both get the
     full bill-by-bill allocation table.
  9. Adding a party from Master Control filed it under the wrong company.
 10. Deleting a party left its vouchers showing "Unknown Party". They now
     keep the name they were booked against.
 11. Restoring a backup that was missing a section was accepted and then
     crashed later. Backups are now checked and repaired on the way in.
 12. Payment modes added to a company were sometimes not saved.
 13. Over-paying a bill could show a negative amount still due.
 14. Discount on a payment was not counted anywhere.


-------------------------------------------------------------------------------
PART 8 - IF SOMETHING GOES WRONG
-------------------------------------------------------------------------------
  Nothing happens when I double-click it
      Windows SmartScreen may have blocked it. Right-click TallyFlow.exe ->
      Properties -> tick "Unblock" -> OK. Some antivirus programs are
      suspicious of any newly built EXE; allow it, or rebuild with option 2
      (the folder), which is usually accepted.

  "TallyFlow is already running from this drive"
      The window is open somewhere, or it did not shut down last time.
      Open Task Manager, end TallyFlow.exe, and start it again.

  I forgot the master password
      The books cannot be opened. Restore your most recent backup onto a
      fresh copy. This is why Part 3 matters.

  My figures look wrong
      Master Control (F10) -> Books Integrity Check. It re-adds everything
      and names whatever does not reconcile.

  I want to check it is adding up correctly
      The checks are included. On a PC with Python and Node.js installed:

          node   src\test_engine.js     the accounting arithmetic
          node   src\test_render.js     every screen draws correctly
          python src\test_host.py       password and encrypted storage
          python src\test_parity.py     nothing from the old version lost

      All four must say they passed.

===============================================================================
