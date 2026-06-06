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

:: Tenta mpv primeiro, depois VLC
where mpv >nul 2>&1
if %ERRORLEVEL%==0 (
    echo  Abrindo com mpv...
    mpv tcp://%SERVER_IP%:%STREAM_PORT% --demuxer-max-bytes=500K --fullscreen
    goto :end
)

where vlc >nul 2>&1
if %ERRORLEVEL%==0 (
    echo  mpv nao encontrado. Abrindo com VLC...
    vlc tcp://%SERVER_IP%:%STREAM_PORT%
    goto :end
)

echo  ERRO: mpv e VLC nao encontrados.
echo  Instale mpv: https://mpv.io
echo  ou VLC: https://videolan.org
pause

:end
endlocal
