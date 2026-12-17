param(
  [string]$AppType,
  [string]$Port
)
Remove-Item Env:BUILD_PATH -ErrorAction SilentlyContinue
$env:REACT_APP_TYPE = $AppType
$env:REACT_APP_API_URL = "http://127.0.0.1:8000"
$env:BROWSER = "none"
$env:PORT = $Port
$env:CI = "false"
$env:NODE_OPTIONS = "--max-old-space-size=1536"
Set-Location "c:\Users\Housseinou\Projects\Django\taxi-booking\frontend"
npm start
