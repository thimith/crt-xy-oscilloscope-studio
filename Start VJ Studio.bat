@echo off
cd /d "%~dp0"
for /f "delims=" %%r in ('git remote 2^>nul') do set HAS_REMOTE=%%r
if defined HAS_REMOTE (
  echo Pulling latest updates from Git...
  git pull --ff-only
)
echo Starting CRT-XY Oscilloscope VJ Studio...
call npm.cmd run desktop
