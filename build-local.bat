@echo off
setlocal EnableExtensions

set "PROJECT_DIR=E:\Claude-Code\expense-tracker"
set "BUILD_DIR=E:\p"
set "BUILD_LOG=E:\p\build-local.log"
set "JAVA_HOME=C:\Program Files\Android\Android Studio\jbr"
set "ANDROID_HOME=C:\Android"
set "ANDROID_SDK_ROOT=C:\Android"
set "PATH=%JAVA_HOME%\bin;%ANDROID_HOME%\platform-tools;%ANDROID_HOME%\cmdline-tools\latest\bin;%PATH%"

if not exist "%JAVA_HOME%\bin\java.exe" (
  echo ERROR: Java not found at "%JAVA_HOME%".
  pause
  exit /b 1
)
if not exist "%ANDROID_HOME%\platforms" (
  echo ERROR: Android SDK not found at "%ANDROID_HOME%".
  pause
  exit /b 1
)

echo Syncing source files into E:\p (excluding generated Android build data)...
robocopy "%PROJECT_DIR%" "%BUILD_DIR%" /E /XD "%PROJECT_DIR%\.git" "%PROJECT_DIR%\.expo" "%PROJECT_DIR%\distribution" "%PROJECT_DIR%\node_modules" "%PROJECT_DIR%\android\.gradle" "%PROJECT_DIR%\android\build" "%PROJECT_DIR%\android\app\build" "%PROJECT_DIR%\android\app\.cxx" /XF build-local.log autolink-test.json autolink-test.err /R:1 /W:1
if errorlevel 8 (
  echo ERROR: Project sync failed.
  pause
  exit /b 1
)

echo Removing stale generated Android files and CMake caches from the short workspace...
for %%D in ("%BUILD_DIR%\android\.gradle" "%BUILD_DIR%\android\build" "%BUILD_DIR%\android\app\build" "%BUILD_DIR%\android\app\.cxx") do if exist "%%~D" rmdir /s /q "%%~D"
for /d /r "%BUILD_DIR%\node_modules" %%D in (.cxx) do if exist "%%D" rmdir /s /q "%%D"

if not exist "%BUILD_DIR%\node_modules\expo\package.json" (
  echo ERROR: Dependencies are missing from E:\p\node_modules.
  pause
  exit /b 1
)
if not exist "%BUILD_DIR%\android\local.properties" (
  > "%BUILD_DIR%\android\local.properties" echo sdk.dir=C:\Android
)

cd /d "%BUILD_DIR%"
echo.
echo Building Tally APK locally for Android ARM64...
echo Full build output will be saved to %BUILD_LOG%
echo Started: %DATE% %TIME% > "%BUILD_LOG%"
call android\gradlew.bat -p android assembleRelease --console=plain --stacktrace -PreactNativeArchitectures=arm64-v8a >> "%BUILD_LOG%" 2>&1
set "BUILD_EXIT=%ERRORLEVEL%"

if not "%BUILD_EXIT%"=="0" (
  echo.
  echo BUILD FAILED with exit code %BUILD_EXIT%.
  echo Check the final 80 lines of: %BUILD_LOG%
  powershell -NoProfile -Command "Get-Content -LiteralPath '%BUILD_LOG%' -Tail 80"
  pause
  exit /b %BUILD_EXIT%
)

if not exist "%PROJECT_DIR%\distribution" mkdir "%PROJECT_DIR%\distribution"
copy /y "%BUILD_DIR%\android\app\build\outputs\apk\release\app-release.apk" "%PROJECT_DIR%\distribution\Tally.apk"
if errorlevel 1 (
  echo APK was built, but copying it to the distribution folder failed.
  pause
  exit /b 1
)

echo.
echo SUCCESS: %PROJECT_DIR%\distribution\Tally.apk
echo Start the local download page with %PROJECT_DIR%\distribution\start-server.bat
pause
