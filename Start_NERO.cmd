@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "NERO_FILE=%~dp0NERO_V1.0.html"
if not exist "%NERO_FILE%" (
    echo NERO_V1.0.html is missing. Extract the entire ZIP file before starting.
    pause
    exit /b 1
)
if "%NERO_FILE:~0,2%"=="\\" goto browser
if not "%NERO_FILE:#=%"=="%NERO_FILE%" goto browser
set "NERO_URL=file:///%NERO_FILE:\=/%"
for %%B in (
    "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
    "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
    "%LocalAppData%\Microsoft\Edge\Application\msedge.exe"
    "%ProgramFiles%\Google\Chrome\Application\chrome.exe"
    "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
    "%LocalAppData%\Google\Chrome\Application\chrome.exe"
) do (
    if exist "%%~B" (
        start "" "%%~B" "--app=%NERO_URL%"
        if not errorlevel 1 exit /b 0
    )
)
:browser
start "" "%NERO_FILE%"
