# Alert-Server – Installation unter Windows (ohne Docker)
# Wird von »AlertServer-Installieren.cmd« frisch von GitHub geladen und mit Administratorrechten ausgeführt.
# Erneut ausführen = reparieren/aktualisieren (Daten und Einstellungen bleiben).
#
#   - portables Node.js 22 (nodejs.org) in <Ordner>\node
#   - Alert-Server-Version des gewählten Kanals (latest / beta / dev) in <Ordner>\app\<version>
#   - Windows-Aufgabe »Alert-Server«: startet beim Systemstart (vor der Anmeldung), Neustart bei Absturz
#   - Firewall-Regel für die gewählten Netzwerkprofile (Standard nur »Privat«, »Domäne«/»Öffentlich« nach Rückfrage)
#   Hinweis: In Texten in "…" KEINE Anführungszeichen „ “ ” verwenden – PowerShell liest sie wie " (deshalb »…«).
#   - Verknüpfungen auf dem Desktop und im Startmenü
#Requires -Version 5.1
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$ProgressPreference = 'SilentlyContinue' # Invoke-WebRequest ist mit Fortschrittsbalken sehr langsam

# Bearbeitungsmodus (QuickEdit) nur für dieses Fenster aus: Sonst startet ein Klick ins Fenster eine Textauswahl, das
# Fenster hält an und das erste Enter beendet nur die Auswahl (man müsste zweimal Enter drücken)
try {
  Add-Type -Namespace AlertServer -Name Konsole -MemberDefinition @'
[DllImport("kernel32.dll")] public static extern IntPtr GetStdHandle(int h);
[DllImport("kernel32.dll")] public static extern bool GetConsoleMode(IntPtr h, out uint m);
[DllImport("kernel32.dll")] public static extern bool SetConsoleMode(IntPtr h, uint m);
'@
  $hIn = [AlertServer.Konsole]::GetStdHandle(-10)
  $mode = [uint32]0
  if ([AlertServer.Konsole]::GetConsoleMode($hIn, [ref]$mode)) {
    if ($mode -band 0x40) { $mode = $mode - 0x40 }   # ENABLE_QUICK_EDIT_MODE aus
    [void][AlertServer.Konsole]::SetConsoleMode($hIn, [uint32]($mode -bor 0x80))   # ENABLE_EXTENDED_FLAGS
  }
} catch { }

$Repo = 'RicoAeckerle/streamer.bot-alert-server'
$RawWin = "https://raw.githubusercontent.com/$Repo/main/windows"
$Branch = @{ latest = 'latest'; beta = 'beta'; dev = 'release' }
$MinVersion = [version]'0.7.0'
$TaskName = 'Alert-Server'

function Say($Text, $Color = 'Gray') { Write-Host $Text -ForegroundColor $Color }
# Externe Programme (taskkill …) ohne Abbruch: Mit $ErrorActionPreference = 'Stop' bricht Windows PowerShell 5.1 sonst
# schon ab, wenn das Programm etwas nach stderr schreibt (z. B. »Prozess nicht gefunden«)
function Invoke-Quiet([scriptblock]$Block) {
  $eap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { & $Block 2>&1 | Out-Null } catch { } finally { $ErrorActionPreference = $eap }
}
function Ask($Question, $Default) {
  $a = Read-Host "$Question [$Default]"
  if ([string]::IsNullOrWhiteSpace($a)) { return $Default }
  return $a.Trim()
}
function YesNo($Question, $Default = $true) {
  $d = if ($Default) { 'J/n' } else { 'j/N' }
  $a = Read-Host "$Question ($d)"
  if ([string]::IsNullOrWhiteSpace($a)) { return $Default }
  return $a.Trim().ToLower().StartsWith('j') -or $a.Trim().ToLower().StartsWith('y')
}
function Write-Utf8($Path, $Text) { [IO.File]::WriteAllText($Path, $Text, (New-Object Text.UTF8Encoding $false)) }
function Get-Text($Url) { (Invoke-WebRequest -UseBasicParsing -Uri $Url -Headers @{ 'User-Agent' = 'alert-server-installer' }).Content }
function Get-ChannelVersion($Channel) {
  try {
    $pkg = Get-Text "https://raw.githubusercontent.com/$Repo/$($Branch[$Channel])/package.json" | ConvertFrom-Json
    return [string]$pkg.version
  } catch { return $null }
}

Clear-Host
Say '================================================' Cyan
Say '  Alert-Server für Streamer.bot – Installation' Cyan
Say '================================================' Cyan
Say 'Läuft nur im Heimnetz: Port nicht im Router freigeben und den PC nicht öffentlich erreichbar machen.' Yellow
Say ''

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { throw 'Bitte die Installation als Administrator starten (AlertServer-Installieren.cmd fragt danach).' }

# ---------------------------------------------------------------- Einstellungen
$HomeDir = 'C:\AlertServer'
$existing = $null
if (Test-Path "$HomeDir\alertserver.json") {
  $existing = Get-Content "$HomeDir\alertserver.json" -Raw | ConvertFrom-Json
  Say "Vorhandene Installation gefunden (Version $($existing.active), Kanal $($existing.channel)) – wird repariert/aktualisiert, Daten bleiben." Green
  Say ''
}
$defChannel = if ($existing -and $existing.channel) { $existing.channel } else { 'latest' }
$defPort = if ($existing) { [string]$existing.port } else { '8787' }
$defData = if ($existing) { $existing.dataDir } else { "$HomeDir\daten" }

do {
  $channel = (Ask 'Kanal (latest = stabil, beta, dev = neuester Build zum Testen)' $defChannel).ToLower()
  if (-not $Branch.ContainsKey($channel)) { Say 'Bitte latest, beta oder dev eingeben.' Red; continue }
  $version = Get-ChannelVersion $channel
  # latest gibt es erst nach der ersten Freigabe – bis dahin beta (der Kanal bleibt latest und greift später von selbst)
  if ($channel -eq 'latest' -and (-not $version -or [version]($version -replace '-.*$', '') -lt $MinVersion)) {
    $beta = Get-ChannelVersion 'beta'
    if ($beta) { Say 'Noch keine stabile Version (latest) – verwende beta, bis es eine Freigabe gibt.' Yellow; $version = $beta }
  }
  if (-not $version) { Say "Im Kanal »$channel« gibt es noch keine Version – bitte einen anderen wählen." Red; $channel = $null; continue }
  if ([version]($version -replace '-.*$', '') -lt $MinVersion) {
    Say "Kanal »$channel« hat Version $version – die Windows-Installation braucht mindestens $MinVersion. Bitte »dev« wählen oder später erneut versuchen." Red
    $channel = $null; continue
  }
} while (-not $channel)
Say "→ Version $version" Green

do { $port = Ask 'Port' $defPort } while (-not ($port -match '^\d+$' -and [int]$port -ge 1024 -and [int]$port -le 65535))
$dataDir = Ask 'Datenordner (Videos, Einstellungen …)' $defData

$hasPw = Test-Path (Join-Path $dataDir 'config\admin.json')
$pwPrompt = if ($hasPw) { 'Admin-Passwort (leer = unverändert lassen)' } else { 'Admin-Passwort für die Verwaltung (leer = eines erzeugen)' }
$sec = Read-Host $pwPrompt -AsSecureString
$password = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
$generated = $false
if ([string]::IsNullOrEmpty($password) -and -not $hasPw) {
  $chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'.ToCharArray()
  $password = -join (1..14 | ForEach-Object { $chars | Get-Random })
  $generated = $true
}
if ($password -and $password.Length -lt 6) { throw 'Das Passwort muss mindestens 6 Zeichen haben.' }
# Firewall: unabhängig von den Netzwerkadaptern – Profile einzeln wählen
Say "Windows-Firewall für Port ${port}:"
$fwProfiles = @()
if (YesNo '  Im Netzwerkprofil »Privat« (Heimnetz) öffnen?' $true) { $fwProfiles += 'Private' }
if (YesNo '  Auch im Profil »Domäne« (Firmennetz mit Domäne) öffnen?' $false) { $fwProfiles += 'Domain' }
Say '  »Öffentlich« nur in einem vertrauenswürdigen Netz öffnen – sonst können fremde Geräte im selben Netz zugreifen.' Yellow
if (YesNo '  Auch im Profil »Öffentlich« öffnen?' $false) { $fwProfiles += 'Public' }
Say ''

# ---------------------------------------------------------------- Laufenden Server anhalten (Reparatur/Update)
New-Item -ItemType Directory -Force -Path $HomeDir, "$HomeDir\app", "$HomeDir\logs", $dataDir | Out-Null
if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
  Say 'Halte den laufenden Alert-Server an …'
  Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  if (Test-Path "$HomeDir\server.pid") {
    $oldPid = (Get-Content "$HomeDir\server.pid" -Raw).Trim()
    if ($oldPid -and (Get-Process -Id $oldPid -ErrorAction SilentlyContinue)) { Invoke-Quiet { taskkill /PID $oldPid /T /F } }
  }
  Start-Sleep -Seconds 2
}

# ---------------------------------------------------------------- Node.js (portabel)
$arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
$sums = Get-Text 'https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt'
$line = ($sums -split "`n") | Where-Object { $_ -match "node-v[\d.]+-win-$arch\.zip$" } | Select-Object -First 1
if (-not $line) { throw 'Node.js-Download nicht gefunden.' }
$nodeSha, $nodeZip = ($line.Trim() -split '\s+')
$nodeVer = ($nodeZip -replace '^node-(v[\d.]+)-.*$', '$1')
$haveNode = if (Test-Path "$HomeDir\node\node.exe") { (& "$HomeDir\node\node.exe" -v) } else { '' }
if ($haveNode -ne $nodeVer) {
  Say "Lade Node.js $nodeVer …"
  $tmpZip = Join-Path $env:TEMP $nodeZip
  Invoke-WebRequest -UseBasicParsing -Uri "https://nodejs.org/dist/latest-v22.x/$nodeZip" -OutFile $tmpZip
  if ((Get-FileHash $tmpZip -Algorithm SHA256).Hash.ToLower() -ne $nodeSha.ToLower()) { throw 'Prüfsumme von Node.js stimmt nicht – Download beschädigt.' }
  $tmpDir = Join-Path $env:TEMP 'alertserver-node'
  Remove-Item $tmpDir -Recurse -Force -ErrorAction SilentlyContinue
  Expand-Archive -Path $tmpZip -DestinationPath $tmpDir -Force
  Remove-Item "$HomeDir\node" -Recurse -Force -ErrorAction SilentlyContinue
  Move-Item (Get-ChildItem $tmpDir -Directory | Select-Object -First 1).FullName "$HomeDir\node"
  Remove-Item $tmpZip, $tmpDir -Recurse -Force -ErrorAction SilentlyContinue
} else { Say "Node.js $nodeVer ist aktuell." }
$node = "$HomeDir\node\node.exe"

# ---------------------------------------------------------------- Alert-Server
$appDir = "$HomeDir\app\$version"
if (-not (Test-Path "$appDir\app\server.js")) {
  Say "Lade Alert-Server $version …"
  $tmpZip = Join-Path $env:TEMP "alertserver-$version.zip"
  Invoke-WebRequest -UseBasicParsing -Uri "https://codeload.github.com/$Repo/zip/refs/tags/v$version" -OutFile $tmpZip
  $tmpDir = Join-Path $env:TEMP 'alertserver-app'
  Remove-Item $tmpDir -Recurse -Force -ErrorAction SilentlyContinue
  Expand-Archive -Path $tmpZip -DestinationPath $tmpDir -Force
  Remove-Item $appDir -Recurse -Force -ErrorAction SilentlyContinue
  Move-Item (Get-ChildItem $tmpDir -Directory | Select-Object -First 1).FullName $appDir
  Remove-Item $tmpZip, $tmpDir -Recurse -Force -ErrorAction SilentlyContinue
}
Say 'Lade Starter und Befehle …'
foreach ($f in 'starter.js', 'AlertServer.cmd', 'uninstall.ps1') {
  Invoke-WebRequest -UseBasicParsing -Uri "$RawWin/$f" -OutFile "$HomeDir\$f"
}

$conf = [ordered]@{
  channel  = $channel
  port     = [int]$port
  dataDir  = $dataDir
  active   = $version
  previous = $(if ($existing -and $existing.active -and $existing.active -ne $version) { $existing.active } else { $null })
}
Write-Utf8 "$HomeDir\alertserver.json" ($conf | ConvertTo-Json)

# ---------------------------------------------------------------- Admin-Passwort (Hash in daten\config\admin.json)
if ($password) {
  $env:DATA_DIR = $dataDir
  & $node "$appDir\app\cli.js" passwort $password | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Passwort konnte nicht gespeichert werden.' }
  Remove-Item Env:\DATA_DIR
}

# ---------------------------------------------------------------- Windows-Aufgabe (Start beim Systemstart)
$action = New-ScheduledTaskAction -Execute $node -Argument "`"$HomeDir\starter.js`"" -WorkingDirectory $HomeDir
$trigger = New-ScheduledTaskTrigger -AtStartup
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings `
  -Description 'Alert-Server für Streamer.bot (startet beim Systemstart)' -Force | Out-Null
Start-ScheduledTask -TaskName $TaskName

# ---------------------------------------------------------------- Firewall (gewählte Profile)
Get-NetFirewallRule -DisplayName 'Alert-Server*' -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue
if ($fwProfiles.Count -gt 0) {
  $fwNames = ($fwProfiles | ForEach-Object { @{ Private = 'Privat'; Domain = 'Domäne'; Public = 'Öffentlich' }[$_] }) -join ', '
  New-NetFirewallRule -DisplayName "Alert-Server (TCP $port)" -Description "Alert-Server: eingehender Zugriff (Profile: $fwNames)" `
    -Direction Inbound -Protocol TCP -LocalPort ([int]$port) -Profile ([string[]]$fwProfiles) -Action Allow -Program $node | Out-Null
  Say "Firewall-Regel angelegt (Profile: $fwNames)." Green
} else {
  Say 'Keine Firewall-Regel angelegt – andere Geräte erreichen den Server erst, wenn du den Port selbst freigibst.' Yellow
}

# ---------------------------------------------------------------- Verknüpfungen
$shell = New-Object -ComObject WScript.Shell
$menu = Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs\Alert-Server'
New-Item -ItemType Directory -Force -Path $menu | Out-Null
$adminUrl = "http://localhost:$port/admin"
foreach ($target in @((Join-Path ([Environment]::GetFolderPath('CommonDesktopDirectory')) 'Alert-Server Verwaltung.url'), (Join-Path $menu 'Alert-Server Verwaltung.url'))) {
  Write-Utf8 $target "[InternetShortcut]`r`nURL=$adminUrl`r`n"
}
$links = [ordered]@{
  'Aktualisieren'            = 'update'
  'Starten'                  = 'start'
  'Stoppen'                  = 'stop'
  'Neu starten'              = 'neustart'
  'Status'                   = 'status'
  'Passwort ändern'          = 'passwort'
  'Passwort zurücksetzen'    = 'passwort-zuruecksetzen'
  'Protokolle anzeigen'      = 'log'
  'Deinstallieren'           = 'deinstallieren'
}
foreach ($k in $links.Keys) {
  $lnk = $shell.CreateShortcut((Join-Path $menu "$k.lnk"))
  $lnk.TargetPath = "$HomeDir\AlertServer.cmd"
  $lnk.Arguments = $links[$k]
  $lnk.WorkingDirectory = $HomeDir
  $lnk.Save()
}

# ---------------------------------------------------------------- Warten, bis er läuft
Say 'Starte den Alert-Server …'
$ok = $false
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Seconds 2
  try { $h = Invoke-RestMethod -Uri "http://localhost:$port/health" -TimeoutSec 3; if ($h.ok) { $ok = $true; break } } catch { }
}
Say ''
if ($ok) {
  Say "✔ Alert-Server $($h.version) läuft." Green
  Say "  Verwaltung:  $adminUrl" Green
  $ip = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.PrefixOrigin -in 'Dhcp', 'Manual' -and $_.IPAddress -notlike '169.254*' } | Select-Object -First 1).IPAddress
  if ($ip) { Say "  Im Heimnetz: http://${ip}:$port/admin  ·  OBS-Overlay: http://${ip}:$port/overlay" Green }
  if ($generated) { Say "  Admin-Passwort: $password   (bitte notieren – ändern: Startmenü → Alert-Server → Passwort ändern)" Yellow }
  Start-Process $adminUrl
} else {
  Say "Der Server antwortet noch nicht. Protokolle: $HomeDir\logs (Startmenü → Alert-Server → Protokolle anzeigen)." Red
  if ($generated) { Say "  Admin-Passwort: $password" Yellow }
}
Say ''
Say "Updates: in der Verwaltung unter Einrichtung → Updates (Kanal $channel) oder Startmenü → Alert-Server → Aktualisieren." Gray
