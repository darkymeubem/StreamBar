@echo off
setlocal

:: ─── Configuração ───────────────────────────────────────────
set SERVER_IP=%1
if "%SERVER_IP%"=="" set SERVER_IP=localhost
set STREAM_PORT=1234
:: ────────────────────────────────────────────────────────────

echo.
echo  StreamBar - Cliente de TV
echo  Servidor: %SERVER_IP%:%STREAM_PORT%
echo.

:: Detecta player disponível
where mpv >nul 2>&1
if %ERRORLEVEL%==0 set PLAYER=mpv

where vlc >nul 2>&1
if %ERRORLEVEL%==0 if "%PLAYER%"=="" set PLAYER=vlc

if "%PLAYER%"=="" (
    echo  ERRO: mpv e VLC nao encontrados.
    echo  Instale mpv: https://mpv.io
    echo  ou VLC: https://videolan.org
    pause
    goto :end
)

:loop
if "%PLAYER%"=="mpv" (
    echo  Abrindo com mpv...
    mpv tcp://%SERVER_IP%:%STREAM_PORT% --demuxer-max-bytes=500K --fullscreen
) else (
    echo  Abrindo com VLC...
    vlc tcp://%SERVER_IP%:%STREAM_PORT%
)
echo  Stream encerrado. Aguardando 3s para reconectar...
timeout /t 3 /nobreak >nul
goto :loop

:end
endlocal
