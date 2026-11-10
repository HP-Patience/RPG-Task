@echo off
chcp 65001 > nul
rem dida CLI launcher (Windows)
node "%~dp0bin\dida.cjs" %*
