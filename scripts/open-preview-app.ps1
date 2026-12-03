$cmd = 'cmd.exe /c "cd /d D:\seance && set SEANCE_USER_DATA=D:\seance\node_modules\.cache\seance-preview\data&& node_modules\electron\dist\electron.exe . 1>node_modules\.cache\app.out 2>&1"'
Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmd } | Select-Object ProcessId, ReturnValue
