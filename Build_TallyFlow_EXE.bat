@echo off
setlocal EnableDelayedExpansion
title Build TallyFlow Portable
cd /d "%~dp0"

echo ===============================================================
echo   TallyFlow Portable - Build TallyFlow.exe
echo ===============================================================
echo.
echo  Run this ONCE on a Windows PC that has Python installed.
echo  The pendrive itself never needs Python - the EXE carries
echo  everything it needs.
echo.

rem ---------------------------------------------------------------- Python
set "PY="
where py >nul 2>&1 && set "PY=py -3"
if not defined PY ( where python >nul 2>&1 && set "PY=python" )

if not defined PY (
  echo  [X] Python was not found on this PC.
  echo.
  echo      Install it from https://www.python.org/downloads/
  echo      and TICK "Add python.exe to PATH" on the first screen.
  echo      Then run this file again.
  echo.
  pause
  exit /b 1
)

for /f "tokens=2" %%v in ('%PY% -V 2^>^&1') do set "PYVER=%%v"
echo  [1/5] Python !PYVER! found.

rem ------------------------------------------------------------ PyInstaller
%PY% -m PyInstaller --version >nul 2>&1
if errorlevel 1 (
  echo  [2/5] Installing PyInstaller ^(one-time, needs internet^)...
  %PY% -m pip install --upgrade pip >nul 2>&1
  %PY% -m pip install pyinstaller
  if errorlevel 1 (
    echo.
    echo  [X] PyInstaller could not be installed.
    echo      Check your internet connection, then run this file again.
    echo.
    pause
    exit /b 1
  )
) else (
  echo  [2/5] PyInstaller already installed.
)

rem ------------------------------------------------------------- build page
echo  [3/5] Building the application page...
%PY% src\build_app.py
if errorlevel 1 (
  echo.
  echo  [X] The application page could not be built.
  pause
  exit /b 1
)

rem ------------------------------------------------------------- self-check
echo  [4/5] Running the built-in tests...
%PY% src\test_host.py >nul 2>&1
if errorlevel 1 (
  echo       WARNING: the storage self-test did not pass on this PC.
  echo       The build will continue, but tell whoever gave you this file.
) else (
  echo       Storage and encryption self-test passed.
)

rem ----------------------------------------------------------------- choice
echo.
echo  [5/5] Choose what to build:
echo.
echo        1 = ONE single TallyFlow.exe   (tidiest - recommended)
echo        2 = A folder that starts faster (better for slow pendrives)
echo.
set "MODE=1"
set /p MODE="        Enter 1 or 2 (default 1): "

if "%MODE%"=="2" (
  set "PKG=--onedir"
  set "PKGNAME=folder"
) else (
  set "PKG=--onefile"
  set "PKGNAME=single EXE"
)

echo.
echo  Building the %PKGNAME%. This takes a minute or two...
echo.

if exist "build" rmdir /s /q "build"
if exist "dist"  rmdir /s /q "dist"

%PY% -m PyInstaller %PKG% --windowed --clean --noupx ^
  --name TallyFlow ^
  --add-data "app\index.html;." ^
  --exclude-module numpy --exclude-module pandas ^
  --exclude-module matplotlib --exclude-module PIL ^
  --exclude-module unittest --exclude-module pydoc ^
  src\tallyflow_host.py

if errorlevel 1 (
  echo.
  echo  [X] The build failed. The messages above say why.
  echo.
  pause
  exit /b 1
)

echo.
echo ===============================================================
if "%MODE%"=="2" (
  echo   DONE. Your program is the folder:  dist\TallyFlow\
  echo.
  echo   Copy the WHOLE TallyFlow folder onto your pendrive and
  echo   start it with TallyFlow.exe inside it.
) else (
  echo   DONE. Your program is:  dist\TallyFlow.exe
  echo.
  echo   Copy that ONE file onto your pendrive and double-click it.
)
echo.
echo   On first run it asks you to create a master password.
echo   Your books are then kept encrypted in a Data folder that
echo   appears next to TallyFlow.exe.
echo.
echo   WRITE THE PASSWORD DOWN. There is no way to reset it.
echo ===============================================================
echo.
pause
