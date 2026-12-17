$ports = 3001, 3002, 3003
$ids = @()
foreach ($port in $ports) {
  $conns = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
  foreach ($conn in $conns) {
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$($conn.OwningProcess)" -ErrorAction SilentlyContinue
    $cmd = [string]$proc.CommandLine
    if ($cmd -match "react-scripts|scripts\\start.js") {
      Write-Output "STOP $port pid=$($conn.OwningProcess)"
      $ids += [int]$conn.OwningProcess
    } else {
      Write-Output "SKIP $port pid=$($conn.OwningProcess) not a local app server"
    }
  }
}
$unique = $ids | Select-Object -Unique
if ($unique) {
  Stop-Process -Id $unique -Force
  Write-Output "STOPPED $($unique -join ',')"
} else {
  Write-Output "NO_MATCH"
}
