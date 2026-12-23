@echo off
REM 在本機啟動遊戲 (需要 Python)。瀏覽器開啟 http://localhost:8080
cd /d "%~dp0"
start "" http://localhost:8080
python -m http.server 8080
