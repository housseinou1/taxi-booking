@echo off
set BUILD_PATH=
set GRADLE_USER_HOME=C:\Users\Housseinou\.gradle
"C:\Users\Housseinou\.gradle\wrapper\dists\gradle-8.2.1-all\d8pvvlun5bx6sdtwqhf8y9z4b\gradle-8.2.1\bin\gradle.bat" bundleRelease --offline --no-daemon
exit /b %ERRORLEVEL%
