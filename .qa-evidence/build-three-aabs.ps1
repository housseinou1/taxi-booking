$ErrorActionPreference = "Stop"
Remove-Item Env:BUILD_PATH -ErrorAction SilentlyContinue
$root = "c:\Users\Housseinou\Projects\Django\taxi-booking"
Set-Location $root
$hold = Join-Path $root ".qa-evidence\hold-for-store-build"
New-Item -ItemType Directory -Force -Path $hold | Out-Null
$envFile = Join-Path $root "frontend\.env.local"
$envBackup = Join-Path $hold "env.local.three-apps"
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
try {
    foreach ($app in @("rider-app", "driver-app", "delivery-app")) {
        Write-Output "WEB $app"
        Push-Location (Join-Path $root $app)
        cmd /c "set BUILD_PATH=& set NODE_OPTIONS=--max-old-space-size=2048&& set CI=false&& npm run build"
        if ($LASTEXITCODE -ne 0) { throw "Web build failed for $app" }
        Write-Output "SYNC $app"
        cmd /c "npx cap sync android"
        if ($LASTEXITCODE -ne 0) { throw "Capacitor sync failed for $app" }
        Write-Output "GRADLE $app"
        Push-Location "android"
        cmd /c "C:\Users\Housseinou\Projects\Django\taxi-booking\.qa-evidence\gradle-bundle.cmd"
        if ($LASTEXITCODE -ne 0) { throw "Gradle bundle failed for $app" }
        Pop-Location
        Pop-Location
        Write-Output "DONE $app"
    }
    Write-Output "THREE_AABS_DONE"
}
finally {
    if (Test-Path $envBackup) { Copy-Item $envBackup $envFile -Force }
    foreach ($rel in $admin) {
        Copy-Item (Join-Path $hold ($rel -replace '[\\/]', '__')) (Join-Path $root $rel) -Force
    }
    Write-Output "THREE_AABS_RESTORED"
}
