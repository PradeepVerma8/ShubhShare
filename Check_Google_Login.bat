@echo off
title QuickEvent Google Login Check
cd /d "%~dp0"
".venv\Scripts\python.exe" -B scripts\check_google_login.py --open-settings
pause
