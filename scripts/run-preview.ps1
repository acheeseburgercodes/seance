$cmd = 'cmd.exe /c "cd /d D:\seance && set SEANCE_PREVIEW=1&& npx playwright test preview 1>node_modules\.cache\preview-run.out 2>&1"'
Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmd } | Select-Object ProcessId, ReturnValue
