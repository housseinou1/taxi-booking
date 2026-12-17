$ErrorActionPreference = "Stop"
Remove-Item Env:BUILD_PATH -ErrorAction SilentlyContinue
$root = "c:\Users\Housseinou\Projects\Django\taxi-booking"
Set-Location $root
$log = Join-Path $root ".qa-evidence\android-local-build.log"
function Log($message) {
    $line = "$(Get-Date -Format o) $message"
    Add-Content -Path $log -Value $line
    Write-Output $line
}
$hold = Join-Path $root ".qa-evidence\hold-for-store-build"
New-Item -ItemType Directory -Force -Path $hold | Out-Null
$envFile = Join-Path $root "frontend\.env.local"
$envBackup = Join-Path $hold "env.local"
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
if ($LASTEXITCODE -ne 0) { throw "Could not use the committed admin files for the store build" }
$required = @(
    "yala-release.keystore",
    "yala-delivery-upload-new.jks",
    "rider-app\android\rider-signing.properties",
    "driver-app\android\driver-signing.properties",
    "delivery-app\android\delivery-signing.properties"
)
foreach ($rel in $required) {
    if (-not (Test-Path (Join-Path $root $rel))) { throw "Missing $rel" }
}
try {
    foreach ($app in @("driver-app", "delivery-app")) {
        Log "WEB $app"
        Push-Location (Join-Path $root $app)
        cmd /c "set BUILD_PATH=& set NODE_OPTIONS=--max-old-space-size=2048&& set CI=false&& npm run build"
        if ($LASTEXITCODE -ne 0) { throw "Web build failed for $app" }
        Log "SYNC $app"
        cmd /c "npx cap sync android"
        if ($LASTEXITCODE -ne 0) { throw "Capacitor sync failed for $app" }
        Log "GRADLE $app"
        Push-Location "android"
        cmd /c "C:\Users\Housseinou\Projects\Django\taxi-booking\.qa-evidence\gradle-bundle.cmd"
        if ($LASTEXITCODE -ne 0) { throw "Gradle bundle failed for $app" }
        Pop-Location
        Pop-Location
        Log "DONE $app"
    }
    Log "ALL_DONE"
}
finally {
    if (Test-Path $envBackup) { Copy-Item $envBackup $envFile -Force }
    foreach ($rel in $admin) {
        Copy-Item (Join-Path $hold ($rel -replace '[\\/]', '__')) (Join-Path $root $rel) -Force
    }
    Log "RESTORED"
}
