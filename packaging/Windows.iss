[Setup]
AppId=app.pi312.study
AppName=研pi
AppVersion=0.9.0
AppPublisher=研pi
DefaultDirName={localappdata}\Programs\YanPi
DefaultGroupName=研pi
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
WizardStyle=modern
SetupIconFile=YanPi.ico
UninstallDisplayIcon={app}\YanPi.exe
AppMutex=Local\YanPiStudy
OutputDir=..\out
OutputBaseFilename=YanPi-Windows-x64
Compression=lzma2/normal
SolidCompression=yes
DisableProgramGroupPage=yes
[Files]
Source: "..\staged\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion
[Icons]
Name: "{group}\研pi"; Filename: "{app}\YanPi.exe"
Name: "{autodesktop}\研pi"; Filename: "{app}\YanPi.exe"
[Run]
Filename: "{app}\YanPi.exe"; Description: "打开研pi"; Flags: nowait postinstall skipifsilent
