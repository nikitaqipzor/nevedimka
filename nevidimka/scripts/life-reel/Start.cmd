@echo off
cd /d "%~dp0"
python reel.py
if errorlevel 1 pause
