Get-CimInstance Win32_Process |
  Where-Object { $_.CommandLine -match "react-scripts|manage.py" } |
  Select-Object ProcessId, @{n="Cmd";e={$_.CommandLine.Substring(0, [Math]::Min(240, $_.CommandLine.Length))}} |
  Format-List
