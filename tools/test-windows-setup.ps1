# Testet AlertServer-Setup.exe auf einem Wegwerf-Windows (GitHub): nicht auf dem eigenen PC ausführen!
param([string]$Setup, [string]$Version, [string]$Bilder = 'build\bilder')
$ErrorActionPreference = 'Stop'
if (-not $env:GITHUB_ACTIONS) { throw 'Nur für GitHub Actions – der Test installiert und löscht Programme und Daten.' }
New-Item -ItemType Directory -Force $Bilder | Out-Null
$Setup = (Resolve-Path $Setup).Path
$Bilder = (Resolve-Path $Bilder).Path
$script:fails = 0
function Check($Name, $Ok, $Info = '') {
  if ($Ok) { Write-Host "ok      $Name $Info" -ForegroundColor Green } else { Write-Host "FEHLER  $Name $Info" -ForegroundColor Red; $script:fails++ }
}
function Health($Port, $Want, $Seconds = 60) {
  for ($i = 0; $i -lt $Seconds; $i++) {
    try { $h = Invoke-RestMethod "http://127.0.0.1:$Port/health" -TimeoutSec 3; if (-not $Want -or $h.version -eq $Want) { return $h } } catch { }
    Start-Sleep 1
  }
  return $null
}
function Install($Arguments, $Log) {
  $t = Get-Date
  $p = Start-Process $Setup -ArgumentList "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /LANG=de /LOG=`"$Bilder\$Log.log`" $Arguments" -PassThru
  if (-not $p.WaitForExit(240000)) { $p.Kill(); Check "Setup ($Log) wird fertig" $false; return 99 }
  Write-Host ("        Setup {0}: Code {1}, {2:N0} s" -f $Log, $p.ExitCode, ((Get-Date) - $t).TotalSeconds)
  return $p.ExitCode
}
function Uninstall($Dir, $Log) {
  $p = Start-Process "$Dir\unins000.exe" -ArgumentList "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /LOG=`"$Bilder\$Log.log`"" -PassThru
  [void]$p.WaitForExit(120000)
  for ($i = 0; $i -lt 30 -and (Test-Path "$Dir\unins000.exe"); $i++) { Start-Sleep 1 }
}
function Listening($Port) { @(Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | ForEach-Object LocalAddress | Sort-Object -Unique) }
function Rule { Get-NetFirewallRule -DisplayName 'Alert-Server*' -ErrorAction SilentlyContinue }

# ---------------------------------------------------------------- Virenscanner von Windows
$mp = Get-ChildItem "$env:ProgramData\Microsoft\Windows Defender\Platform\*\MpCmdRun.exe", "$env:ProgramFiles\Windows Defender\MpCmdRun.exe" -ErrorAction SilentlyContinue | Select-Object -Last 1
if ($mp) {
  $out = & $mp.FullName -Scan -ScanType 3 -File $Setup -DisableRemediation 2>&1 | Out-String
  Write-Host "        Windows Defender: Code $LASTEXITCODE – $($out.Trim() -replace '\s+', ' ')"
  if ($LASTEXITCODE -eq 2 -and $out -match 'threat') { Check 'Windows Defender findet nichts' ($out -notmatch 'found [1-9]') }
}

# ---------------------------------------------------------------- 1) Benutzerinstallation (Standard)
Write-Host "`n1) Nach der Anmeldung, mit Tray, nur dieser PC"
$app = "$env:LOCALAPPDATA\Programs\AlertServer"
$home1 = "$env:LOCALAPPDATA\AlertServer"
Check 'Setup' ((Install '/CURRENTUSER /TASKS="tray,desktopicon" /PORT=8791' '1-benutzer') -eq 0)
$h = Health 8791 $Version
Check 'Server läuft' ($null -ne $h) "Version $($h.version)"
$l = Listening 8791
Check 'nur von diesem PC erreichbar' (($l -notcontains '0.0.0.0') -and ($l -notcontains '::') -and ($l -contains '127.0.0.1') -and ($l -contains '::1')) ($l -join ', ')
Check 'keine Firewall-Regel' (-not (Rule))
Check 'Tray-Symbol läuft' ([bool](Get-Process AlertServerTray -ErrorAction SilentlyContinue))
$startup = [Environment]::GetFolderPath('Startup')
$lnk = (New-Object -ComObject WScript.Shell).CreateShortcut("$startup\Alert-Server.lnk")
Check 'Autostart nach der Anmeldung' ($lnk.TargetPath -like '*AlertServerTray.exe') $lnk.TargetPath
$desk = Get-ChildItem ([Environment]::GetFolderPath('Desktop')) -Filter 'Alert-Server*' | Select-Object -First 1
Check 'Verknüpfung auf dem Desktop' ($desk -and (Get-Content $desk.FullName -Raw) -match 'localhost:8791/admin') $desk.Name
Check 'Startmenü' ((Get-ChildItem "$([Environment]::GetFolderPath('Programs'))\Alert-Server").Count -ge 11)
$s = Invoke-RestMethod http://localhost:8791/login/state
Check 'Passwort wird im Browser vergeben' ($s.setup -and $s.local)
$w = Invoke-WebRequest http://localhost:8791/login/setup -Method Post -Body @{ password = 'test1234'; password2 = 'test1234' } -MaximumRedirection 0 -SkipHttpErrorCheck -ErrorAction SilentlyContinue
Check 'Passwort gespeichert' (Test-Path "$home1\daten\config\admin.json") "HTTP $($w.StatusCode)"
Set-Content "$home1\daten\media\merker.txt" 'bleibt'

& "$app\node\node.exe" "$app\starter.js" stop
Start-Sleep 2
Check 'stop' (-not (Health 8791 $null 2))
& "$app\node\node.exe" "$app\starter.js" start
Check 'start' ($null -ne (Health 8791 $Version))
& "$app\node\node.exe" "$app\starter.js" neustart
Start-Sleep 2
Check 'neustart' ($null -ne (Health 8791 $Version))
Check 'nur ein Server' (@(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object CommandLine -like '*starter.js*').Count -eq 1)

# Virenscanner hat das Symbol entfernt: Start übers Startmenü geht weiter, die Verwaltung warnt
& "$app\node\node.exe" "$app\starter.js" stop
Get-Process AlertServerTray -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep 1
Move-Item "$app\AlertServerTray.exe" "$env:TEMP\tray.weg"
& "$app\node\node.exe" "$app\starter.js" start
Check 'ohne Tray-exe: Start im Fenster' ($null -ne (Health 8791 $Version))
Start-Sleep 3
Check 'ohne Tray-exe: Warnung in der Verwaltung' ((Get-Content "$home1\daten\config\notices.json" -Raw) -match 'AlertServerTray')
Move-Item "$env:TEMP\tray.weg" "$app\AlertServerTray.exe"

# Version wechseln wie beim Update aus der Verwaltung (0.8.1 gibt es als Release)
& "$app\node\node.exe" "$app\starter.js" stop
'{"version":"0.8.1"}' | Set-Content "$home1\update-request.json"
& "$app\node\node.exe" "$app\starter.js" start
$h = Health 8791 '0.8.1' 90
Check 'Update tauscht die Server-Version' ($null -ne $h) "-> $($h.version)"
Start-Sleep 3

# Setup noch einmal ausführen (Reparatur), diesmal ohne Tray
Check 'Setup erneut, ohne Tray' ((Install '/CURRENTUSER /TASKS="desktopicon"' '1b-erneut') -eq 0)
$h = Health 8791 $Version
Check 'Port übernommen, Version des Setups läuft' ($null -ne $h) "Version $($h.version)"
Check 'kein Tray-Symbol' (-not (Get-Process AlertServerTray -ErrorAction SilentlyContinue) -and -not (Test-Path "$app\AlertServerTray.exe"))
$lnk = (New-Object -ComObject WScript.Shell).CreateShortcut("$startup\Alert-Server.lnk")
Check 'Autostart im minimierten Fenster' (($lnk.TargetPath -like '*node.exe') -and ($lnk.WindowStyle -eq 7)) $lnk.TargetPath

Uninstall $app '1c-entfernen'
Check 'deinstalliert' (-not (Test-Path "$app\node") -and -not (Test-Path "$home1\app") -and -not (Test-Path "$startup\Alert-Server.lnk"))
Check 'Server beendet' (-not (Health 8791 $null 2))
Check 'Daten bleiben' ((Test-Path "$home1\daten\config\admin.json") -and (Test-Path "$home1\daten\media\merker.txt"))
Check 'Neuinstallation findet die Daten' ((Install '/CURRENTUSER /TASKS="tray"' '1d-wieder') -eq 0 -and (Health 8791 $Version) -and -not (Invoke-RestMethod http://localhost:8791/login/state).setup)
Uninstall $app '1e-entfernen'
Remove-Item $home1 -Recurse -Force -ErrorAction SilentlyContinue

# ---------------------------------------------------------------- 2) + 3) alte Skript-Installation übernehmen
function FakeOld($Port) {
  # wie das frühere install.ps1: C:\AlertServer, Aufgabe mit SYSTEM, Firewall-Regel, Verknüpfungen
  New-Item -ItemType Directory -Force C:\AlertServer\app, C:\AlertServer\logs, C:\AlertServer\daten\media | Out-Null
  Copy-Item "$env:STAGE\node" C:\AlertServer\node -Recurse
  Copy-Item "$env:STAGE\app" "C:\AlertServer\app\0.8.1" -Recurse
  git show v0.8.1:windows/starter.js | Set-Content C:\AlertServer\starter.js -Encoding utf8
  @{ channel = 'beta'; port = $Port; dataDir = 'C:\AlertServer\daten'; active = '0.8.1'; previous = $null } | ConvertTo-Json | Set-Content C:\AlertServer\alertserver.json
  Set-Content C:\AlertServer\daten\media\alt.txt 'alte Daten'
  $a = New-ScheduledTaskAction -Execute C:\AlertServer\node\node.exe -Argument '"C:\AlertServer\starter.js"' -WorkingDirectory C:\AlertServer
  Register-ScheduledTask Alert-Server -Action $a -Trigger (New-ScheduledTaskTrigger -AtStartup) -Principal (New-ScheduledTaskPrincipal -UserId SYSTEM -LogonType ServiceAccount -RunLevel Highest) -Force | Out-Null
  Start-ScheduledTask Alert-Server
  New-NetFirewallRule -DisplayName "Alert-Server (TCP $Port)" -Direction Inbound -Protocol TCP -LocalPort $Port -Profile Private -Program C:\AlertServer\node\node.exe | Out-Null
  $menu = "$env:ProgramData\Microsoft\Windows\Start Menu\Programs\Alert-Server"
  New-Item -ItemType Directory -Force $menu | Out-Null
  Set-Content "$menu\Alt.url" '[InternetShortcut]'
  Check 'alte Installation läuft (Vorbereitung)' ($null -ne (Health $Port $null))
}
git fetch -q --depth 1 origin tag v0.8.1

Write-Host "`n2) Alte Installation -> Benutzerinstallation"
FakeOld 8792
Check 'Setup' ((Install '/CURRENTUSER' '2-alt-benutzer') -eq 0)
$h = Health 8792 $Version
Check 'Port übernommen, neue Version läuft' ($null -ne $h) "Version $($h.version)"
$c = Get-Content "$home1\alertserver.json" -Raw | ConvertFrom-Json
Check 'Daten und Kanal übernommen' ($c.dataDir -eq 'C:\AlertServer\daten' -and $c.channel -eq 'beta' -and (Test-Path C:\AlertServer\daten\media\alt.txt)) "$($c.dataDir), $($c.channel)"
Check 'Heimnetz-Zugriff bleibt' ($c.lan -eq $true -and (Listening 8792) -match '^(0\.0\.0\.0|::)$')
$r = @(Rule)
Check 'Firewall: eine Regel, Profil Privat' ($r.Count -eq 1 -and "$($r[0].Profile)" -eq 'Private' -and ($r | Get-NetFirewallApplicationFilter).Program -like '*Programs\AlertServer\node\node.exe') "$($r.Count)× $($r[0].Profile)"
Check 'alte Aufgabe und Programme entfernt' (-not (Get-ScheduledTask Alert-Server -ErrorAction SilentlyContinue) -and -not (Test-Path C:\AlertServer\app) -and -not (Test-Path C:\AlertServer\node) -and -not (Test-Path "$env:ProgramData\Microsoft\Windows\Start Menu\Programs\Alert-Server"))
Uninstall $app '2b-entfernen'
Check 'Firewall-Regel entfernt' (-not (Rule))
Check 'Daten bleiben' (Test-Path C:\AlertServer\daten\media\alt.txt)
Remove-Item $home1, C:\AlertServer -Recurse -Force -ErrorAction SilentlyContinue

Write-Host "`n3) Alte Installation -> Start mit Windows"
FakeOld 8793
$app3 = "$env:ProgramFiles\AlertServer"
$home3 = "$env:ProgramData\AlertServer"
Check 'Setup' ((Install '/ALLUSERS' '3-alt-windows') -eq 0)
$h = Health 8793 $Version
Check 'Server läuft' ($null -ne $h) "Version $($h.version)"
$t = Get-ScheduledTask Alert-Server -ErrorAction SilentlyContinue
$owner = Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object CommandLine -like '*starter.js*' | ForEach-Object { (Invoke-CimMethod $_ -MethodName GetOwnerSid).Sid }
Check 'Aufgabe mit wenig Rechten (Lokaler Dienst)' ($t.Triggers[0].CimClass.CimClassName -eq 'MSFT_TaskBootTrigger' -and "$owner" -eq 'S-1-5-19') "$owner"
Check 'keine Zeitgrenze, auch im Akkubetrieb' ($t.Settings.ExecutionTimeLimit -eq 'PT0S' -and -not $t.Settings.DisallowStartIfOnBatteries)
$acl = (icacls $home3 | Out-String)
Check 'Betriebsordner nicht für alle änderbar' ($acl -notmatch 'Users:\(OI\)\(CI\)\((M|F|W)' -and $acl -match 'Users:\(OI\)\(CI\)\(RX\)')
Check 'Dienst schreibt in die alten Daten' ((Test-Path C:\AlertServer\daten\config) -and (Get-ChildItem C:\AlertServer\daten\config -Recurse -File).Count -gt 0)
Check 'Tray-Symbol läuft' ([bool](Get-Process AlertServerTray -ErrorAction SilentlyContinue))
& "$app3\node\node.exe" "$app3\starter.js" stop
Start-Sleep 2
Check 'stop' (-not (Health 8793 $null 2))
'{"version":"0.8.1"}' | Set-Content "$home3\update-request.json"
& "$app3\node\node.exe" "$app3\starter.js" start
$h = Health 8793 '0.8.1' 90
Check 'Update mit eingeschränktem Konto' ($null -ne $h) "-> $($h.version)"
Uninstall $app3 '3b-entfernen'
Check 'deinstalliert' (-not (Test-Path "$app3\node") -and -not (Get-ScheduledTask Alert-Server -ErrorAction SilentlyContinue) -and -not (Rule) -and -not (Health 8793 $null 2))
Check 'Daten bleiben' (Test-Path C:\AlertServer\daten\media\alt.txt)
Remove-Item $home3, C:\AlertServer -Recurse -Force -ErrorAction SilentlyContinue

# ---------------------------------------------------------------- 4) belegter Port
Write-Host "`n4) Port belegt"
$tcp = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Any, 8794); $tcp.Start()
Check 'Setup bricht mit Hinweis ab' ((Install '/CURRENTUSER /PORT=8794' '4-port') -ne 0 -and (Select-String 'Port 8794' "$Bilder\4-port.log" -Quiet))
$tcp.Stop()
Remove-Item $home1 -Recurse -Force -ErrorAction SilentlyContinue

# ---------------------------------------------------------------- 5) Bilder vom Assistenten (nur zum Ansehen, kein Fehler)
Write-Host "`n5) Bilder"
try {
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  function Shot($Name) {
    $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds
    $bmp = New-Object Drawing.Bitmap $b.Width, $b.Height
    [Drawing.Graphics]::FromImage($bmp).CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size)
    $bmp.Save("$Bilder\$Name.png")
    if ($env:GITHUB_REF_NAME -eq 'windows-test') { # Testlauf: verkleinert auch ins Protokoll
      $ms = New-Object IO.MemoryStream
      $enc = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
      $par = New-Object Drawing.Imaging.EncoderParameters 1
      $par.Param[0] = New-Object Drawing.Imaging.EncoderParameter ([Drawing.Imaging.Encoder]::Quality, [long]55)
      $bmp.Save($ms, $enc, $par)
      Write-Host "BILD $Name $([Convert]::ToBase64String($ms.ToArray()))"
    }
  }
  foreach ($lang in 'de', 'en') {
    Start-Process $Setup -ArgumentList "/LANG=$lang"
    Start-Sleep 5; Shot "$lang-0-start"
    [Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 4; Shot "$lang-1-hinweise"
    [Windows.Forms.SendKeys]::SendWait('%w'); if ($lang -eq 'en') { [Windows.Forms.SendKeys]::SendWait('%n') }; Start-Sleep 2; Shot "$lang-2-port"
    [Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 2; Shot "$lang-3-daten"
    [Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 2; Shot "$lang-4-auswahl"
    [Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 2; Shot "$lang-5-bereit"
    if ($lang -eq 'de') { [Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 25; Shot "$lang-6-fertig" }
    Get-Process AlertServer-Setup* -ErrorAction SilentlyContinue | Stop-Process -Force
  }
} catch { Write-Host "        keine Bilder: $($_.Exception.Message)" }

if ($script:fails) { throw "$($script:fails) Prüfung(en) fehlgeschlagen" }
Write-Host "`nAlles in Ordnung." -ForegroundColor Green
exit 0
