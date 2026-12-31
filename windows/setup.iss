; Alert-Server – Windows-Setup (Inno Setup 6). Gebaut auf GitHub: .github/workflows/windows-setup.yml
;   iscc /DVersion=0.8.2 /DSetupRev=1 /DStage=<Ordner> windows\setup.iss
; <Ordner> enthält node\ (Original-node.exe von nodejs.org), app\ (Server-Dateien wie im Repository) und AlertServerTray.exe.
; Bewusst einfach, damit Virenscanner nichts zu beanstanden haben: nichts nachladen, nichts packen, kein PowerShell.
#ifndef Version
  #define Version "0.0.0"
#endif
#ifndef SetupRev
  #define SetupRev "1"
#endif
#ifndef Stage
  #define Stage "..\build\windows"
#endif
#define Url "https://github.com/RicoAeckerle/streamer.bot-alert-server"

[Setup]
AppId={{6E0D4C39-9B0B-4C0F-9B7C-2B6B6B0B8A51}
AppName=Alert-Server
AppVersion={#Version}
AppVerName=Alert-Server {#Version}
AppPublisher=Alert-Server (Open Source)
AppPublisherURL={#Url}
AppSupportURL={#Url}/blob/main/docs/installation-windows.md
AppUpdatesURL={#Url}/releases
VersionInfoVersion={#Version}
VersionInfoDescription=Alert-Server Setup
VersionInfoProductName=Alert-Server
DefaultDirName={autopf}\AlertServer
DisableDirPage=yes
DisableProgramGroupPage=yes
DefaultGroupName=Alert-Server
DisableWelcomePage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog commandline
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputBaseFilename=AlertServer-Setup
SetupIconFile=alertserver.ico
UninstallDisplayIcon={app}\alertserver.ico
UninstallDisplayName=Alert-Server
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=no
ShowLanguageDialog=auto

[Languages]
Name: "de"; MessagesFile: "compiler:Languages\German.isl"; InfoBeforeFile: "hinweise-de.txt"
Name: "en"; MessagesFile: "compiler:Default.isl"; InfoBeforeFile: "hinweise-en.txt"

[Messages]
de.PrivilegesRequiredOverrideTitle=Alert-Server – Start
de.PrivilegesRequiredOverrideInstruction=Wann soll der Alert-Server starten?
de.PrivilegesRequiredOverrideText2=Beides lässt sich später durch Deinstallieren und erneutes Installieren ändern, deine Daten bleiben dabei erhalten.
de.PrivilegesRequiredOverrideCurrentUserRecommended=Nach meiner &Anmeldung (empfohlen)%nNur für dich, ohne Administratorrechte
de.PrivilegesRequiredOverrideAllUsers=Mit &Windows, auch ohne Anmeldung%nBraucht einmal Administratorrechte
en.PrivilegesRequiredOverrideTitle=Alert-Server – start
en.PrivilegesRequiredOverrideInstruction=When should the Alert-Server start?
en.PrivilegesRequiredOverrideText2=You can change this later by uninstalling and installing again, your data is kept.
en.PrivilegesRequiredOverrideCurrentUserRecommended=After I &sign in (recommended)%nOnly for you, no administrator rights needed
en.PrivilegesRequiredOverrideAllUsers=With &Windows, even without signing in%nNeeds administrator rights once

[CustomMessages]
de.TaskTray=Symbol neben der Uhr (Status, Verwaltung öffnen, Neustart, Update-Hinweis)
en.TaskTray=Icon next to the clock (status, open admin page, restart, update notice)
de.TaskLan=Zugriff von anderen Geräten im Heimnetz erlauben (zweiter PC, Tablet, Handy) – fragt einmal nach Administratorrechten
en.TaskLan=Allow access from other devices in your home network (second PC, tablet, phone) – asks for administrator rights once
de.TaskDesktop=Verknüpfung zur Verwaltung auf dem Desktop
en.TaskDesktop=Desktop shortcut to the admin page
de.PageTitle=Einstellungen
en.PageTitle=Settings
de.PageDesc=Die Vorgaben passen fast immer.
en.PageDesc=The defaults are almost always fine.
de.PageOld=Es wurde eine vorhandene Installation gefunden. Sie wird ersetzt, Daten und Einstellungen werden übernommen.
en.PageOld=An existing installation was found. It will be replaced, data and settings are kept.
de.Port=Port:
en.Port=Port:
de.Data=Datenordner (Videos, Alerts, Einstellungen):
en.Data=Data folder (videos, alerts, settings):
de.PortBad=Bitte einen Port zwischen 1024 und 65535 eintragen.
en.PortBad=Please enter a port between 1024 and 65535.
de.DataBad=In diesen Ordner kann nicht geschrieben werden:%n%1%n%nBitte einen anderen Datenordner wählen.
en.DataBad=Cannot write to this folder:%n%1%n%nPlease choose a different data folder.
de.PortUsed=Port %1 wird schon von einem anderen Programm benutzt. Bitte zurückgehen und einen anderen Port eintragen, z. B. 8788.
en.PortUsed=Port %1 is already used by another program. Please go back and enter a different port, e.g. 8788.
de.OldDenied=Die alte Installation (C:\AlertServer) lässt sich nur mit Administratorrechten ersetzen. Sie läuft unverändert weiter. Bitte erneut versuchen und die Windows-Abfrage bestätigen.
en.OldDenied=The old installation (C:\AlertServer) can only be replaced with administrator rights. It keeps running unchanged. Please try again and confirm the Windows prompt.
de.LanDenied=Ohne Administratorrechte lässt sich die Firewall nicht öffnen. Der Alert-Server ist vorerst nur von diesem PC aus erreichbar.%n%nSpäter: Setup erneut ausführen und die Windows-Abfrage bestätigen.
en.LanDenied=The firewall cannot be opened without administrator rights. For now the Alert-Server can only be reached from this PC.%n%nLater: run this setup again and confirm the Windows prompt.
de.Starting=Alert-Server wird gestartet …
en.Starting=Starting the Alert-Server …
de.ConfigFailed=Die Einrichtung war nicht vollständig. Bitte das Setup erneut ausführen. Details: %1
en.ConfigFailed=The configuration was not completed. Please run this setup again. Details: %1
de.NotRunning=Der Alert-Server antwortet noch nicht.%n%nMögliche Gründe: Ein Virenscanner hat eine Datei blockiert, oder der Port ist belegt.%nProtokolle: %1
en.NotRunning=The Alert-Server does not respond yet.%n%nPossible reasons: a virus scanner blocked a file, or the port is in use.%nLogs: %1
de.OpenAdmin=Verwaltung im Browser öffnen
en.OpenAdmin=Open the admin page in the browser
de.LnkAdmin=Alert-Server Verwaltung
en.LnkAdmin=Alert-Server Admin
de.LnkStart=Starten
en.LnkStart=Start
de.LnkStop=Stoppen
en.LnkStop=Stop
de.LnkRestart=Neu starten
en.LnkRestart=Restart
de.LnkStatus=Status
en.LnkStatus=Status
de.LnkUpdate=Aktualisieren
en.LnkUpdate=Update
de.LnkPw=Passwort ändern
en.LnkPw=Change password
de.LnkPwReset=Passwort zurücksetzen
en.LnkPwReset=Reset password
de.LnkData=Datenordner öffnen
en.LnkData=Open data folder
de.LnkLogs=Protokolle anzeigen
en.LnkLogs=Show logs
de.LnkUninstall=Deinstallieren
en.LnkUninstall=Uninstall
de.DeleteData=Auch deine Daten löschen (Videos, Alerts, Overlays, Einstellungen)?%n%n%1%n%nBei „Nein“ bleiben sie liegen und werden bei einer neuen Installation wieder verwendet.
en.DeleteData=Also delete your data (videos, alerts, overlays, settings)?%n%n%1%n%nChoose "No" to keep it for a later installation.

[Tasks]
Name: "tray"; Description: "{cm:TaskTray}"
Name: "lan"; Description: "{cm:TaskLan}"; Flags: unchecked
Name: "desktopicon"; Description: "{cm:TaskDesktop}"

[InstallDelete]
Type: files; Name: "{autostartup}\Alert-Server.lnk"
Type: files; Name: "{app}\AlertServerTray.exe"

[Files]
Source: "{#Stage}\node\*"; DestDir: "{app}\node"; Flags: ignoreversion
Source: "starter.js"; DestDir: "{app}"; Flags: ignoreversion
Source: "einrichten.js"; DestDir: "{app}"; Flags: ignoreversion
Source: "AlertServer.cmd"; DestDir: "{app}"; Flags: ignoreversion
Source: "alertserver.ico"; DestDir: "{app}"; Flags: ignoreversion
Source: "hinweise-de.txt"; DestDir: "{app}"; Flags: ignoreversion; Languages: de
Source: "hinweise-en.txt"; DestDir: "{app}"; Flags: ignoreversion; Languages: en
Source: "{#Stage}\AlertServerTray.exe"; DestDir: "{app}"; Flags: ignoreversion; Tasks: tray
Source: "{#Stage}\app\*"; DestDir: "{code:GetHome}\app\{#Version}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "einrichten.js"; Flags: dontcopy

[Icons]
Name: "{group}\{cm:LnkAdmin}"; Filename: "http://localhost:{code:GetPort}/admin"; IconFilename: "{app}\alertserver.ico"
Name: "{autodesktop}\{cm:LnkAdmin}"; Filename: "http://localhost:{code:GetPort}/admin"; IconFilename: "{app}\alertserver.ico"; Tasks: desktopicon
Name: "{group}\{cm:LnkStart}"; Filename: "{app}\AlertServer.cmd"; Parameters: "start"; WorkingDir: "{app}"; IconFilename: "{app}\alertserver.ico"
Name: "{group}\{cm:LnkStop}"; Filename: "{app}\AlertServer.cmd"; Parameters: "stop"; WorkingDir: "{app}"; IconFilename: "{app}\alertserver.ico"
Name: "{group}\{cm:LnkRestart}"; Filename: "{app}\AlertServer.cmd"; Parameters: "neustart"; WorkingDir: "{app}"; IconFilename: "{app}\alertserver.ico"
Name: "{group}\{cm:LnkStatus}"; Filename: "{app}\AlertServer.cmd"; Parameters: "status"; WorkingDir: "{app}"; IconFilename: "{app}\alertserver.ico"
Name: "{group}\{cm:LnkUpdate}"; Filename: "{app}\AlertServer.cmd"; Parameters: "update"; WorkingDir: "{app}"; IconFilename: "{app}\alertserver.ico"
Name: "{group}\{cm:LnkPw}"; Filename: "{app}\AlertServer.cmd"; Parameters: "passwort"; WorkingDir: "{app}"; IconFilename: "{app}\alertserver.ico"
Name: "{group}\{cm:LnkPwReset}"; Filename: "{app}\AlertServer.cmd"; Parameters: "passwort-zuruecksetzen"; WorkingDir: "{app}"; IconFilename: "{app}\alertserver.ico"
Name: "{group}\{cm:LnkData}"; Filename: "{app}\AlertServer.cmd"; Parameters: "daten"; WorkingDir: "{app}"; IconFilename: "{app}\alertserver.ico"
Name: "{group}\{cm:LnkLogs}"; Filename: "{app}\AlertServer.cmd"; Parameters: "log"; WorkingDir: "{app}"; IconFilename: "{app}\alertserver.ico"
Name: "{group}\{cm:LnkUninstall}"; Filename: "{uninstallexe}"
; Start nach der Anmeldung: Tray-Symbol (startet den Server unsichtbar) oder minimiertes Fenster
Name: "{autostartup}\Alert-Server"; Filename: "{app}\AlertServerTray.exe"; Parameters: "--autostart"; WorkingDir: "{app}"; Tasks: tray
Name: "{autostartup}\Alert-Server"; Filename: "{app}\node\node.exe"; Parameters: """{app}\starter.js"""; WorkingDir: "{app}"; IconFilename: "{app}\alertserver.ico"; Flags: runminimized; Tasks: not tray; Check: not IsAdminInstallMode

[Run]
Filename: "http://localhost:{code:GetPort}/admin"; Description: "{cm:OpenAdmin}"; Flags: postinstall shellexec nowait skipifsilent

[UninstallDelete]
Type: filesandordirs; Name: "{code:GetHome}\app"
Type: filesandordirs; Name: "{code:GetHome}\logs"
Type: files; Name: "{code:GetHome}\*.pid"
Type: files; Name: "{code:GetHome}\update-*.json"
Type: files; Name: "{app}\install.json"
Type: files; Name: "{app}\mit-windows.txt"
Type: dirifempty; Name: "{app}"

[Code]
const
  OldHome = 'C:\AlertServer';
var
  Page: TInputQueryWizardPage;
  DataPage: TInputDirWizardPage;
  PrevPort, PrevData, PrevChannel, UnData: String;
  PrevLan, OldActive, LanSet, LanOk: Boolean;

{ Betriebsordner: Einstellungen, Server-Versionen, Protokolle }
function GetHome(Param: String): String;
begin
  if IsAdminInstallMode then Result := ExpandConstant('{commonappdata}\AlertServer')
  else Result := ExpandConstant('{localappdata}\AlertServer');
end;

{ Wert aus einer einfachen JSON-Datei }
function JsonValue(const Text, Key: String): String;
var
  P: Integer;
  C: Char;
begin
  Result := '';
  P := Pos('"' + Key + '"', Text);
  if P = 0 then Exit;
  P := P + Length(Key) + 2;
  while (P <= Length(Text)) and ((Text[P] = ':') or (Text[P] <= ' ')) do P := P + 1;
  if P > Length(Text) then Exit;
  if Text[P] = '"' then begin
    P := P + 1;
    while (P <= Length(Text)) and (Text[P] <> '"') do begin
      C := Text[P];
      if (C = '\') and (P < Length(Text)) then begin P := P + 1; C := Text[P]; end;
      Result := Result + C;
      P := P + 1;
    end;
  end else
    while (P <= Length(Text)) and (Text[P] <> ',') and (Text[P] <> '}') and (Text[P] > ' ') do begin
      Result := Result + Text[P];
      P := P + 1;
    end;
end;

function ReadText(const FileName: String): String;
var
  A: AnsiString;
begin
  Result := '';
  if LoadStringFromFile(FileName, A) then Result := UTF8Decode(A);
end;

procedure ReadPrevious;
var
  T: String;
begin
  OldActive := FileExists(OldHome + '\alertserver.json');
  T := ReadText(GetHome('') + '\alertserver.json');
  if T <> '' then LanSet := True
  else begin
    if OldActive then T := ReadText(OldHome + '\alertserver.json')
    else T := ReadText(OldHome + '\alertserver.alt.json');
  end;
  PrevPort := JsonValue(T, 'port');
  PrevData := JsonValue(T, 'dataDir');
  PrevChannel := JsonValue(T, 'channel');
  PrevLan := (T <> '') and (JsonValue(T, 'lan') <> 'false');
  LanSet := LanSet and PrevLan;
end;

function GetPort(Param: String): String;
begin
  Result := Trim(Page.Values[0]);
end;

function GetData: String;
begin
  Result := RemoveBackslashUnlessRoot(Trim(DataPage.Values[0]));
end;

procedure InitializeWizard;
var
  Sub: String;
begin
  ReadPrevious;
  Sub := '';
  if PrevPort <> '' then Sub := CustomMessage('PageOld');
  Page := CreateInputQueryPage(wpInfoBefore, CustomMessage('PageTitle'), CustomMessage('PageDesc'), Sub);
  Page.Add(CustomMessage('Port'), False);
  if PrevPort = '' then PrevPort := '8787';
  if PrevData = '' then PrevData := GetHome('') + '\daten';
  Page.Values[0] := ExpandConstant('{param:port|' + PrevPort + '}');
  DataPage := CreateInputDirPage(Page.ID, CustomMessage('PageTitle'), CustomMessage('PageDesc'), Sub, False, '');
  DataPage.Add(CustomMessage('Data'));
  DataPage.Values[0] := ExpandConstant('{param:daten|' + PrevData + '}');
end;

{ Beim ersten Anzeigen der Auswahl: vorhandene Installation war im Heimnetz erreichbar -> angehakt lassen }
procedure CurPageChanged(CurPageID: Integer);
begin
  if (CurPageID = wpSelectTasks) and PrevLan then begin
    WizardSelectTasks('lan');
    PrevLan := False;
  end;
end;

function CanWrite(const Dir: String): Boolean;
var
  F: String;
begin
  Result := False;
  if not ForceDirectories(Dir) then Exit;
  F := Dir + '\.schreibtest';
  Result := SaveStringToFile(F, 'x', False);
  if Result then DeleteFile(F);
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  P: Longint;
begin
  Result := True;
  if CurPageID = Page.ID then begin
    P := StrToIntDef(GetPort(''), 0);
    if (P < 1024) or (P > 65535) then begin
      SuppressibleMsgBox(CustomMessage('PortBad'), mbError, MB_OK, IDOK);
      Result := False;
    end;
  end else if CurPageID = DataPage.ID then begin
    { Daten der alten Installation: Die Rechte dafür kommen beim Ersetzen }
    if not (OldActive and (CompareText(GetData, PrevData) = 0)) and not CanWrite(GetData) then begin
      SuppressibleMsgBox(FmtMessage(CustomMessage('DataBad'), [GetData]), mbError, MB_OK, IDOK);
      Result := False;
    end;
  end;
end;

function YesNo(B: Boolean): String;
begin
  if B then Result := 'ja' else Result := 'nein';
end;

{ Programm mit Administratorrechten ausführen (Benutzerinstallation: Windows fragt nach) }
function ExecAdmin(const Exe, Params: String): Boolean;
var
  Code: Integer;
begin
  if IsAdminInstallMode then Result := Exec(Exe, Params, '', SW_HIDE, ewWaitUntilTerminated, Code)
  else Result := ShellExec('runas', Exe, Params, '', SW_HIDE, ewWaitUntilTerminated, Code);
  Result := Result and (Code = 0);
end;

procedure StopServer;
var
  Code: Integer;
begin
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/IM AlertServerTray.exe /F', '', SW_HIDE, ewWaitUntilTerminated, Code);
  if FileExists(ExpandConstant('{app}\node\node.exe')) and FileExists(ExpandConstant('{app}\install.json')) then
    Exec(ExpandConstant('{app}\node\node.exe'), '"' + ExpandConstant('{app}\starter.js') + '" stop', ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, Code);
end;

function PortUsed: Boolean;
var
  Code: Integer;
begin
  { Wartende Verbindung (Gegenstelle 0.0.0.0:0 bzw. [::]:0) auf diesem Port – unabhängig von der Windows-Sprache }
  Result := Exec(ExpandConstant('{cmd}'), '/d /c netstat -an -p TCP | findstr /R /C:"TCP .*:' + GetPort('') + ' .*:0 "', '', SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 0);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Params, User: String;
begin
  Result := '';
  LanOk := WizardIsTaskSelected('lan');
  StopServer;
  if OldActive then begin
    ExtractTemporaryFile('einrichten.js');
    Params := '"' + ExpandConstant('{tmp}\einrichten.js') + '" alt --alt "' + OldHome + '" --lan ' + YesNo(LanOk) + ' --port ' + GetPort('') +
      ' --node "' + ExpandConstant('{app}\node\node.exe') + '"';
    User := GetEnv('USERDOMAIN');
    if User <> '' then User := User + '\';
    if not IsAdminInstallMode then Params := Params + ' --benutzer "' + User + GetUserNameString + '"';
    if not ExecAdmin(OldHome + '\node\node.exe', Params) and FileExists(OldHome + '\alertserver.json') then begin
      Result := CustomMessage('OldDenied');
      Exit;
    end;
    DelTree(OldHome + '\node', True, True, True);
    OldActive := False;
  end else if IsAdminInstallMode then begin
    { Firewall setzt einrichten.js nach dem Kopieren }
  end else if LanOk and not (LanSet and (JsonValue(ReadText(GetHome('') + '\alertserver.json'), 'port') = GetPort(''))) then begin
    if not ExecAdmin(ExpandConstant('{sys}\netsh.exe'), 'advfirewall firewall add rule name=Alert-Server dir=in action=allow protocol=TCP localport=' + GetPort('') +
      ' profile=private program="' + ExpandConstant('{app}\node\node.exe') + '"') then begin
      LanOk := False;
      SuppressibleMsgBox(CustomMessage('LanDenied'), mbInformation, MB_OK, IDOK);
    end;
  end;
  if PortUsed then Result := FmtMessage(CustomMessage('PortUsed'), [GetPort('')]);
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  Node, Params, Mode: String;
  Code: Integer;
begin
  if CurStep <> ssPostInstall then Exit;
  WizardForm.StatusLabel.Caption := CustomMessage('Starting');
  Node := ExpandConstant('{app}\node\node.exe');
  if IsAdminInstallMode then Mode := 'system' else Mode := 'benutzer';
  Params := '"' + ExpandConstant('{app}\einrichten.js') + '" einrichten --setup {#SetupRev} --version {#Version} --home "' + GetHome('') + '" --start ' + Mode +
    ' --port ' + GetPort('') + ' --daten "' + GetData + '" --lan ' + YesNo(LanOk) + ' --tray ' + YesNo(WizardIsTaskSelected('tray'));
  if PrevChannel <> '' then Params := Params + ' --kanal ' + PrevChannel;
  if not Exec(Node, Params, ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, Code) or (Code <> 0) then begin
    Log('einrichten.js: Code ' + IntToStr(Code));
    SuppressibleMsgBox(FmtMessage(CustomMessage('ConfigFailed'), ['einrichten ' + IntToStr(Code)]), mbError, MB_OK, IDOK);
  end;
  if IsAdminInstallMode then
    Exec(Node, '"' + ExpandConstant('{app}\einrichten.js') + '" firewall --lan ' + YesNo(LanOk) + ' --port ' + GetPort(''), '', SW_HIDE, ewWaitUntilTerminated, Code);
  Exec(Node, '"' + ExpandConstant('{app}\starter.js') + '" start', ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, Code);
  if IsAdminInstallMode and WizardIsTaskSelected('tray') then
    ExecAsOriginalUser(ExpandConstant('{app}\AlertServerTray.exe'), '--autostart', ExpandConstant('{app}'), SW_SHOWNORMAL, ewNoWait, Code);
  if not Exec(Node, '"' + ExpandConstant('{app}\starter.js') + '" warten', ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, Code) or (Code <> 0) then
    SuppressibleMsgBox(FmtMessage(CustomMessage('NotRunning'), [GetHome('') + '\logs']), mbError, MB_OK, IDOK);
end;

{ ---------------------------------------------------------------- Deinstallation }
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  T, Port, Names: String;
  Code, I: Integer;
begin
  if CurUninstallStep = usUninstall then begin
    T := ReadText(GetHome('') + '\alertserver.json');
    UnData := JsonValue(T, 'dataDir');
    Port := JsonValue(T, 'port');
    StopServer;
    if IsAdminInstallMode then
      Exec(ExpandConstant('{app}\node\node.exe'), '"' + ExpandConstant('{app}\einrichten.js') + '" entfernen --port ' + Port, '', SW_HIDE, ewWaitUntilTerminated, Code)
    else if JsonValue(T, 'lan') = 'true' then
      { Firewall-Regel braucht Administratorrechte – abgelehnt: Regel bleibt, sie gilt nur für das entfernte Programm }
      ShellExec('runas', ExpandConstant('{sys}\netsh.exe'), 'advfirewall firewall delete rule name=Alert-Server', '', SW_HIDE, ewWaitUntilTerminated, Code);
    Sleep(1000);
  end else if (CurUninstallStep = usPostUninstall) and (UnData <> '') and DirExists(UnData + '\config') then begin
    if SuppressibleMsgBox(FmtMessage(CustomMessage('DeleteData'), [UnData]), mbConfirmation, MB_YESNO or MB_DEFBUTTON2, IDNO) = IDYES then begin
      { nur die eigenen Unterordner – der Datenordner kann frei gewählt sein und anderes enthalten }
      Names := 'config|media|widgets|sicherungen|verlauf|';
      while Pos('|', Names) > 0 do begin
        I := Pos('|', Names);
        DelTree(UnData + '\' + Copy(Names, 1, I - 1), True, True, True);
        Delete(Names, 1, I);
      end;
      RemoveDir(UnData);
      DeleteFile(GetHome('') + '\alertserver.json');
      RemoveDir(GetHome(''));
    end;
  end;
end;
