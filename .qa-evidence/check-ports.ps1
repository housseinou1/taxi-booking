$ports = 3000, 3001, 3002, 3003, 3011, 8000
foreach ($port in $ports) {
  $conn = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  if ($conn) { Write-Output "$port LISTEN" } else { Write-Output "$port free" }
}
