$ErrorActionPreference = "Stop"
function Check-Result { if ($LASTEXITCODE -ne 0) { throw "Build failed with code $LASTEXITCODE" } }
node packaging/stage.mjs staged/core
Check-Result
Copy-Item (Get-Command node).Source staged/node.exe
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /nologo /codepage:65001 /target:winexe /out:staged\YanPi.exe /win32icon:packaging\YanPi.ico /r:System.Windows.Forms.dll /r:System.Drawing.dll packaging\Windows.cs
Check-Result
$compiler = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe"
if (!(Test-Path $compiler)) { $compiler = (Get-Command iscc.exe).Source }
& $compiler /Qp packaging\Windows.iss
Check-Result
$dir = Join-Path $env:RUNNER_TEMP "YanPi Install"
$process = Start-Process -FilePath "out\YanPi-Windows-x64.exe" -ArgumentList "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /DIR=`"$dir`"" -PassThru -Wait
if ($process.ExitCode -ne 0) { throw "Setup failed" }
$process = Start-Process -FilePath "$dir\YanPi.exe" -ArgumentList "--check" -PassThru
if (!$process.WaitForExit(75000) -or $process.ExitCode -ne 0) { throw "Windows launcher check failed" }
node packaging/check.mjs "$dir\node.exe" "$dir\core"
Check-Result
$process = Start-Process -FilePath "$dir\unins000.exe" -ArgumentList "/VERYSILENT /NORESTART" -PassThru -Wait
if ($process.ExitCode -ne 0 -or (Test-Path "$dir\YanPi.exe")) { throw "Uninstall failed" }
