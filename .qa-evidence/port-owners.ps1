Get-NetTCPConnection -LocalPort 3001,3002,3003 -State Listen -ErrorAction SilentlyContinue |
  Select-Object LocalPort, OwningProcess -Unique |
  Format-Table -AutoSize
