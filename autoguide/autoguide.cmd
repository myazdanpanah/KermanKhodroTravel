@echo off
setlocal
set "ROOT=%~dp0"
set "PYTHON=%ROOT%..\.venv\Scripts\python.exe"
set "PYTHONPATH=%ROOT%src;%PYTHONPATH%"
"%PYTHON%" -m kkt_autoguide.cli.main %*
