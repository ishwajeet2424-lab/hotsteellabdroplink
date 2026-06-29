@echo off
title DropLink Server + Tunnel
echo.
echo  ========================================
echo   DropLink - Starting up...
echo  ========================================
echo.

:: Start the Node.js server in background
start "DropLink-Server" /min cmd /c "cd /d C:\Users\ishwa\.gemini\antigravity\scratch\droplink && node server.js"

:: Wait a moment for server to start
timeout /t 3 /nobreak >nul

:: Start Cloudflare Tunnel
echo  Starting Cloudflare Tunnel...
echo  (Your public URL will appear below)
echo.
"C:\Program Files (x86)\cloudflared\cloudflared.exe" tunnel --url http://localhost:3000
