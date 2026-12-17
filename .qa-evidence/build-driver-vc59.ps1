$ErrorActionPreference = "Stop"
Remove-Item Env:BUILD_PATH -ErrorAction SilentlyContinue
$root = "c:\Users\Housseinou\Projects\Django\taxi-booking"
Set-Location $root
$hold = Join-Path $root ".qa-evidence\hold-for-store-build"
New-Item -ItemType Directory -Force -Path $hold | Out-Null
$envFile = Join-Path $root "frontend\.env.local"
$envBackup = Join-Path $hold "env.local.driver59"
if (Test-Path $envFile) { Copy-Item $envFile $envBackup -Force }
$admin = @(
    "frontend\src\admin\riders\RidersDashboard.js",
    "frontend\src\admin\riders\ridersSelectors.js",
    "frontend\src\admin\riders\__tests__\ridersSelectors.test.js"
)
foreach ($rel in $admin) {
    Copy-Item (Join-Path $root $rel) (Join-Path $hold ($rel -replace '[\\/]', '__')) -Force
}
git checkout HEAD -- @admin
if ($LASTEXITCODE -ne 0) { throw "Could not use the committed admin files for the Driver build" }
try {
    Push-Location (Join-Path $root "driver-app")
    cmd /c "set BUILD_PATH=& set NODE_OPTIONS=--max-old-space-size=2048&& set CI=false&& npm run build"
    if ($LASTEXITCODE -ne 0) { throw "Driver web build failed" }
    cmd /c "npx cap sync android"
    if ($LASTEXITCODE -ne 0) { throw "Driver Capacitor sync failed" }
    Push-Location "android"
    cmd /c "C:\Users\Housseinou\Projects\Django\taxi-booking\.qa-evidence\gradle-bundle.cmd"
    if ($LASTEXITCODE -ne 0) { throw "Driver Gradle bundle failed" }
    Pop-Location
    Pop-Location
    Write-Output "DRIVER_AAB_DONE"
}
finally {
    if (Test-Path $envBackup) { Copy-Item $envBackup $envFile -Force }
    foreach ($rel in $admin) {
        Copy-Item (Join-Path $hold ($rel -replace '[\\/]', '__')) (Join-Path $root $rel) -Force
    }
    Write-Output "DRIVER_RESTORED"
}
