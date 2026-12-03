Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and ($_.CommandLine -match 'playwright test preview' -or ($_.CommandLine -match 'D:\\seance\\node_modules\\electron' -and $_.Name -eq 'electron.exe')) } |
  ForEach-Object { "stopping $($_.ProcessId) $($_.Name)"; Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
