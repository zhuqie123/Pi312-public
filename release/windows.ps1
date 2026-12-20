# Run in a clean Windows build checkout with the publisher's code signing
# certificate in the current user's certificate store and signtool in PATH.
$ErrorActionPreference = 'Stop'
if ($env:YANPI_CERT_THUMBPRINT -notmatch '^[A-Fa-f0-9]{40}$') { throw 'Set YANPI_CERT_THUMBPRINT' }
function Sign-YanPiFile([string] $Path) {
    & signtool sign /sha1 $env:YANPI_CERT_THUMBPRINT /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 $Path
    if ($LASTEXITCODE -ne 0) { throw 'Code signing failed' }
    $signature = Get-AuthenticodeSignature -FilePath $Path
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Thumbprint -ne $env:YANPI_CERT_THUMBPRINT) {
        throw 'Publisher verification failed'
    }
}
& ./packaging/windows.ps1
Sign-YanPiFile 'staged\YanPi.exe'
& "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe" /Qp packaging\Windows.iss
if ($LASTEXITCODE -ne 0) { throw 'Could not rebuild the installer' }
Sign-YanPiFile 'out\YanPi-Windows-x64.exe'
node release/receipt.mjs out/YanPi-Windows-x64.exe
if ($LASTEXITCODE -ne 0) { throw 'Installer verification failed' }
